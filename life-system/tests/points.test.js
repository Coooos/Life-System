/* points.test.js — 积分系统纯函数断言
 * 运行：node points.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/engine.js");
require("../js/data/store.js");
require("../js/domain/tasks.js"); // P1② points 依赖 Tasks（earnTaskWeek / rebuild 第 10 步）
require("../js/domain/points.js");

const E = global.Engine, R = global.RULES, P = global.Points;
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
const W = { week: 60, goal: 20, habit: 20 };

/* ---- totals 口径 ---- */
const logs = [
  { kind: "earn", points: 10, date: "2026-09-27" },
  { kind: "earn", points: 30, date: "2026-09-26" },
  { kind: "spend", points: 15, date: "2026-09-27" }
];
const t = P.totals(logs, "2026-09-27");
ok(t.earned === 40 && t.spent === 15 && t.balance === 25 && t.todayEarned === 10, "totals：获得/花费/余额/今日", t);
ok(P.totals(null, "x").balance === 0, "totals 空输入安全");

/* ---- award 幂等 ---- */
const a1 = P.award([], { source: "goal", points: 30, ref: "x@1" });
const a2 = P.award(a1.logs, { source: "goal", points: 30, ref: "x@1" });
ok(a2.added === null, "award 同 source+ref 幂等");
const a3 = P.award(a1.logs, { source: "goal", points: 30, ref: "x@2" });
ok(a3.added && a3.added.points === 30, "award 不同 ref 可加");
ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(a1.added.at), "积分流水自动记录到毫秒时间戳", a1.added.at);

/* ---- 目标完成撤销：回退积分且允许之后重新完成 ---- */
const goalAward = P.award([], { source: "goal", points: R.POINTS.goal, ref: "goal@2026-10@g1", date: "2026-10-07", note: "完成目标" });
const goalUndo = P.revokeGoalAward(goalAward.logs, "2026-10", "g1");
ok(goalUndo.reversed === R.POINTS.goal && P.totals(goalUndo.logs, "2026-10-07").balance === 0, "取消目标完成后撤回对应积分", goalUndo);
const goalUndoAgain = P.revokeGoalAward(goalUndo.logs, "2026-10", "g1");
ok(goalUndoAgain.reversed === 0 && goalUndoAgain.logs.length === goalUndo.logs.length, "重复取消目标不重复回退", goalUndoAgain);
const goalAwardAgain = P.award(goalUndo.logs, { source: "goal", points: R.POINTS.goal, ref: "goal@2026-10@g1", date: "2026-10-08", note: "重新完成目标" });
ok(goalAwardAgain.added && P.totals(goalAwardAgain.logs, "2026-10-08").balance === R.POINTS.goal, "目标重新完成后可再次获得积分", goalAwardAgain);

/* ---- 打卡 ---- */
const e1 = P.earnCheckin([], "h1", "2026-09-27");
ok(e1.added && e1.added.points === 1, "打卡 +1");
const e2 = P.earnCheckin(e1.logs, "h1", "2026-09-27");
ok(e2.added === null, "同习惯同天不重发");
const e3 = P.earnCheckin(e1.logs, "h1", "2026-09-28");
ok(!!e3.added, "次日可再打卡");

/* ---- 连续里程碑 ---- */
const s1 = P.streakAwards([], 7, "D1");
ok(s1.added.length === 1 && s1.added[0].points === 10, "连续 7 天 +10", s1.added.map((x) => x.points));
const s2 = P.streakAwards(s1.logs, 30, "D1");
ok(s2.added.length === 1 && s2.added[0].points === 50, "同 date 进到 30：仅补 50", s2.added.map((x) => x.points));
const s3 = P.streakAwards(s2.logs, 7, "D2");
ok(s3.added.length === 1 && s3.added[0].points === 10, "中断后新 date 重新达成 7 档可再得");
const s4 = P.streakAwards([], 30, "DX");
ok(s4.added.length === 2, "一次跳到 30：7+30 两档同发", s4.added.map((x) => x.points));

/* ---- 月度结算：全勤 ---- */
function fullStore(ym) {
  const p = E.parseMonth(ym), days = E.daysInMonth(p.y, p.m);
  const h = { id: "h1", active: true }, hl = { h1: {} };
  for (let d = 1; d <= days; d++) hl.h1[ym + "-" + String(d).padStart(2, "0")] = true;
  return { habits: [h], habitLogs: hl, goals: {}, weekScores: {}, settings: { weights: W }, pointLogs: [] };
}
const f1 = P.settleMonth(fullStore("2026-02"), "2026-02");
ok(f1.added.some((x) => x.source === "fullMonth" && x.points === 70), "全勤奖 70", f1.added.map((x) => x.source + ":" + x.points));
ok(!f1.added.some((x) => x.source === "monthScore"), "全勤但无周/目标：不触发评分奖");

/* 非全勤（缺一天）不发全勤奖 */
const nf = fullStore("2026-02"); delete nf.habitLogs.h1["2026-02-15"];
const f2 = P.settleMonth(nf, "2026-02");
ok(!f2.added.some((x) => x.source === "fullMonth"), "缺一天不发全勤奖");

/* ---- 月度结算：评分档（stub monthScore，与评分实现解耦） ---- */
const realMS = E.monthScore;
function scoreStore(v) {
  E.monthScore = () => v;
  return { habits: [], habitLogs: {}, goals: {}, weekScores: {}, settings: { weights: W }, pointLogs: [] };
}
const c9 = P.settleMonth(scoreStore(9.2), "2026-08");
ok(c9.added.some((x) => x.source === "monthScore" && x.points === 100), "月评分 ≥9 奖 100", c9.added.map((x) => x.points));
const c8 = P.settleMonth(scoreStore(8.3), "2026-08");
ok(c8.added.some((x) => x.source === "monthScore" && x.points === 60), "月评分 ≥8 奖 60", c8.added.map((x) => x.points));
const c7 = P.settleMonth(scoreStore(7.1), "2026-08");
ok(!c7.added.some((x) => x.source === "monthScore"), "月评分 <8 不发评分奖");
E.monthScore = realMS;

/* ---- 结算幂等 ---- */
const st = fullStore("2026-02");
const r1 = P.settleMonth(st, "2026-02"); st.pointLogs = r1.logs;
const r2 = P.settleMonth(st, "2026-02");
ok(r2.added.length === 0, "整月结算幂等，不重复发");

/* ---- 兑换 ---- */
const earn = P.award([], { source: "test", points: 500, ref: "init", date: "2026-09-27" });
const item = { id: "d-movie", name: "看一场电影", cost: 40 };
const rd1 = P.redeem(earn.logs, [], item, "2026-09-27");
ok(rd1.ok && rd1.redemptions.length === 1 && rd1.redemption.cost === 40, "兑换成功并写记录", rd1.msg);
ok(P.totals(rd1.logs, "2026-09-27").balance === 460, "兑换后余额 460");
const rd2 = P.redeem([], [], { id: "x", name: "大奖", cost: 500 }, "2026-09-27");
ok(!rd2.ok && rd2.msg.indexOf("不足") >= 0 && rd2.logs.length === 0, "余额不足拒绝且不写流水", rd2.msg);
const rd3 = P.redeem([], [], null, "2026-09-27");
ok(!rd3.ok, "商品不存在拒绝");

/* ---- 撤销兑换（回撤） ---- */
const spendLog = rd1.logs.find((l) => l.kind === "spend" && l.source === "redeem");
ok(rd1.redemption.logId === spendLog.id, "兑换记录用 logId 关联流水", rd1.redemption.logId);
const rv1 = P.revokeByLogId(rd1.logs, rd1.redemptions, spendLog.id);
ok(rv1.refunded === 40 && rv1.redemptions.length === 0, "撤销删除兑换记录、refunded=40", rv1.refunded);
ok(!rv1.logs.some((l) => l.id === spendLog.id), "撤销同时删除对应 spend 流水");
ok(P.totals(rv1.logs, "2026-09-27").balance === 500, "撤销后积分退回、余额恢复 500", P.totals(rv1.logs, "2026-09-27").balance);
const rv2 = P.revokeByLogId(rv1.logs, rv1.redemptions, spendLog.id);
ok(rv2.refunded === 0 && rv2.logs.length === rv1.logs.length, "重复撤销幂等、不重复退分");

/* ---- 历史积分补算 rebuild ---- */
function rebuildStore() {
  const hl = { h1: {} };
  // 2026-08 全月全勤（连续 31 天）
  for (let d = 1; d <= 31; d++) hl.h1["2026-08-" + String(d).padStart(2, "0")] = true;
  // 2026-09 已连续打卡 7 天（21~27），与 8 月间断
  for (let d = 21; d <= 27; d++) hl.h1["2026-09-" + String(d).padStart(2, "0")] = true;
  return {
    habits: [{ id: "h1", active: true }],
    habitLogs: hl,
    goals: { "2026-09": [{ id: "g1", text: "拿到offer", status: "done" }] },
    yearGoals: [{ id: "y1", text: "找工作", done: true }, { id: "y2", text: "健身", done: false }],
    weekScores: { "2026-W38": 8 },
    monthSummaries: { "2026-09": { highlights: "进展不错", shortcomings: "", nextPlan: "" }, "2026-08": { highlights: "", shortcomings: "", nextPlan: "" } },
    pointLogs: [],
    settings: { weights: W }
  };
}
const rb = P.rebuild(rebuildStore(), "2026-09-28");
const has = (src, ref) => rb.logs.some((l) => l.source === src && l.ref === ref);
ok(rb.logs.filter((l) => l.source === "checkin").length === 38, "rebuild 补打卡 38 天（8月31+9月7）", rb.logs.filter((l) => l.source === "checkin").length);
ok(has("streak", "streak7@2026-08-07") && has("streak", "streak30@2026-08-30"), "rebuild 8月连续段补 7/30 里程碑");
ok(has("streak", "streak7@2026-09-27"), "rebuild 9月连续 7 天里程碑");
ok(has("goal", "goal@2026-09@g1"), "rebuild 补本月已完成目标 +30");
ok(has("weekReview", "week@2026-W38"), "rebuild 补周复盘 +15");
ok(has("monthSummary", "ms@2026-09") && !has("monthSummary", "ms@2026-08"), "rebuild 仅有内容的月总结 +30，空月不发");
ok(has("yearGoal", "yg@y1") && !has("yearGoal", "yg@y2"), "rebuild 仅补已完成年度目标 +100");
ok(has("fullMonth", "full@2026-08"), "rebuild 历史完整月（8月）补全勤奖 70");
ok(!has("fullMonth", "full@2026-09") && !has("monthScore", "score@2026-09"), "rebuild 本月数据未定型，不结算全勤/评分");
const rb2 = P.rebuild(Object.assign(rebuildStore(), { pointLogs: rb.logs }), "2026-09-28");
ok(rb2.added.length === 0, "rebuild 幂等：第二次不补发", rb2.added.length);
ok(rb.points === rb.added.reduce((a, b) => a + b.points, 0), "rebuild 返回总分与明细一致", rb.points);

/* ---- 财务评价积分：逐笔评价 + 月度复盘均幂等 ---- */
const financeRebuild = P.rebuild({
  habits: [], habitLogs: {}, goals: {}, yearGoals: [], weekScores: {}, monthSummaries: {},
  transactions: [{ id: "tx1", date: "2026-09-08", type: "out", category: "旅行", amount: 500, review_verdict: "worth", review_score: 5 }],
  financeReviews: { "2026-09": { score: 8, highlights: "值得", shortcomings: "", nextPlan: "继续" } }, pointLogs: [], settings: { weights: W }
}, "2026-09-30");
const financeHas = (src, ref) => financeRebuild.logs.some((l) => l.source === src && l.ref === ref);
ok(financeHas("financeExpenseReview", "tx@tx1") && financeHas("financeMonthReview", "finance-review@2026-09"), "rebuild 补算财务评价与月度复盘积分");

/* ---- 默认商品 ---- */
ok(P.DEFAULT_ITEMS.length === 10, "默认商品 10 个", P.DEFAULT_ITEMS.length);
ok(P.DEFAULT_ITEMS.find((i) => i.id === "d-wish").cost === 500, "心愿大奖 500");
ok(P.DEFAULT_ITEMS.find((i) => i.id === "d-milktea").cost === 10, "奶茶/咖啡 10");
ok(P.DEFAULT_ITEMS.filter((i) => i.cat === "放松").length >= 4, "放松类商品保留");
ok(!P.DEFAULT_ITEMS.some((i) => i.id === "d-escape"), "密室/桌游已下架");
ok(!P.DEFAULT_ITEMS.some((i) => i.id === "d-shoes"), "鞋/好衣服已下架");
ok(P.DEFAULT_ITEMS.every((i, n, a) => n === 0 || a[n - 1].cost <= i.cost), "默认商品按积分升序排列");
ok(new Set(P.DEFAULT_ITEMS.map((i) => i.id)).size === P.DEFAULT_ITEMS.length, "商品 id 无重复");

/* ---- 老用户补齐新上架的默认商品 ---- */
const OLD_TEN = P.DEFAULT_ITEMS.slice();
const mg = P.mergeDefaultItems(OLD_TEN);
ok(mg.added.length === 0, "清单无新增时不追加", mg.added);
ok(mg.items.length === 10, "对齐后共 10 个", mg.items.length);
ok(OLD_TEN.length === 10, "入参未被改动（纯函数）");

const mg2 = P.mergeDefaultItems(mg.items);
ok(mg2.added.length === 0 && mg2.items.length === 10, "重复对齐不变化", mg2.added);

/* ---- 下架清理：老用户商城里已补齐的商品要被移除 ---- */
const ESC = { id: "d-escape", emoji: "🎳", name: "密室逃脱 / 桌游一局", cost: 160, cat: "娱乐", desc: "约上朋友，玩到尽兴" };
const SHOES = { id: "d-shoes", emoji: "👟", name: "一双心动的鞋 / 一件好衣服", cost: 200, cat: "实物", desc: "攒够了就去拿下" };
const withRetired = OLD_TEN.concat([Object.assign({}, ESC), Object.assign({}, SHOES)]);
const mr = P.mergeDefaultItems(withRetired);
ok(mr.removed.length === 2, "下架的 2 个商品被清理", mr.removed);
ok(mr.removed.includes("d-escape") && mr.removed.includes("d-shoes"), "清理的是密室/桌游与鞋");
ok(mr.items.length === 10 && !mr.items.some((i) => i.id === "d-escape" || i.id === "d-shoes"), "清理后商城只剩 10 个");
ok(withRetired.length === 12, "入参未被改动（纯函数）");
ok(P.mergeDefaultItems(mr.items).removed.length === 0, "清理后再跑不会重复触发");

/* 用户改过名的下架商品 → 当作自定义商品保留 */
const editedRetired = OLD_TEN.concat([Object.assign({}, ESC, { name: "和朋友打保龄球", cost: 88 })]);
const mr2 = P.mergeDefaultItems(editedRetired);
ok(mr2.removed.length === 0, "改过的下架商品不被移除", mr2.removed);
ok(mr2.items.some((i) => i.id === "d-escape" && i.name === "和朋友打保龄球"), "改过的下架商品原样保留");

/* 用户改过的字段不被覆盖 */
const edited = OLD_TEN.map((i) => (i.id === "d-milktea" ? Object.assign({}, i, { name: "我的奶茶", cost: 66 }) : i));
const mg3 = P.mergeDefaultItems(edited);
ok(mg3.items.find((i) => i.id === "d-milktea").name === "我的奶茶", "用户自定义名称不被覆盖");
ok(mg3.items.find((i) => i.id === "d-milktea").cost === 66, "用户自定义积分不被覆盖");
/* 自定义商品（非默认 id）保留 */
const withCustom = OLD_TEN.concat([{ id: "my-1", name: "自定义奖励", cost: 88, cat: "自定义" }]);
const mg4 = P.mergeDefaultItems(withCustom);
ok(mg4.items.length === 11 && mg4.items.some((i) => i.id === "my-1"), "自定义商品保留", mg4.items.length);

/* ---- 上限（RULES.MAX_SHOP_ITEMS = 15） ---- */
ok(P.maxShopItems() === 15, "上限来自 RULES.MAX_SHOP_ITEMS", P.maxShopItems());
ok(P.canAddShopItem(P.DEFAULT_ITEMS) === true, "10 个时还能加");
ok(P.canAddShopItem(new Array(15).fill(0).map((_, i) => ({ id: "x" + i }))) === false, "15 个时不能再加");

/* 新增：校验 + 成功 */
const bad1 = P.addShopItem(P.DEFAULT_ITEMS, { name: "  ", cost: 10 });
ok(bad1.ok === false && bad1.items.length === 10, "空名称被拦下", bad1.msg);
const bad2 = P.addShopItem(P.DEFAULT_ITEMS, { name: "奖励", cost: 0 });
ok(bad2.ok === false, "积分 0 被拦下", bad2.msg);
const bad3 = P.addShopItem(P.DEFAULT_ITEMS, { name: "奖励", cost: -5 });
ok(bad3.ok === false, "负积分被拦下", bad3.msg);
const full15 = P.DEFAULT_ITEMS.concat(new Array(5).fill(0).map((_, i) => ({ id: "my-" + i, name: "自定义" + i, cost: 10, cat: "自定义", emoji: "", desc: "" })));
ok(full15.length === 15, "构造 15 个");
const bad4 = P.addShopItem(full15, { name: "第 16 个", cost: 10 });
ok(bad4.ok === false && bad4.items.length === 15, "超上限被拦下", bad4.msg);

const add1 = P.addShopItem(P.DEFAULT_ITEMS, { emoji: "☕", name: "手冲咖啡", cost: 25, cat: "餐饮", desc: "周末自己冲" });
ok(add1.ok === true && add1.items.length === 11, "新增成功", add1.msg);
ok(add1.item.id.indexOf("my-") === 0, "自定义商品自动生成 my- 前缀 id", add1.item.id);
ok(add1.item.name === "手冲咖啡" && add1.item.cost === 25, "字段写入正确");
ok(P.DEFAULT_ITEMS.length === 10, "addShopItem 不改入参（纯函数）");

/* ---- 删除：自定义商品直接删 ---- */
const del1 = P.removeShopItem(add1.items, add1.item.id, []);
ok(del1.item && del1.items.length === 10, "自定义商品被删除", del1.items.length);
ok(del1.retired.length === 0, "删自定义商品不记 retired", del1.retired);

/* ---- 关键：删默认商品后不能被自动补回来 ---- */
const del2 = P.removeShopItem(P.DEFAULT_ITEMS, "d-milktea", []);
ok(del2.items.length === 9, "默认商品被删除", del2.items.length);
ok(del2.retired.indexOf("d-milktea") >= 0, "默认商品 id 记入 retired", del2.retired);
const afterDel = P.mergeDefaultItems(del2.items, del2.retired);
ok(afterDel.added.indexOf("d-milktea") < 0, "刷新后不会把删掉的默认商品补回来", afterDel.added);
ok(afterDel.items.length === 9, "补齐后仍是 9 个", afterDel.items.length);
/* 不带 retired 时行为不变（向后兼容：老调用方不传第二个参数） */
ok(P.mergeDefaultItems(del2.items).items.length === 10, "不传 retired 时仍会补齐（向后兼容）");
/* retired 后其它新默认商品照常补 */
const onlyNine = P.DEFAULT_ITEMS.filter((i) => i.id !== "d-milktea" && i.id !== "d-spa");
const mg5 = P.mergeDefaultItems(onlyNine, ["d-milktea"]);
ok(mg5.added.indexOf("d-spa") >= 0, "retired 之外的新默认商品仍会补齐", mg5.added);
ok(mg5.added.indexOf("d-milktea") < 0, "retired 内的不补");
ok(!del2.items.some((i) => i.id === "d-milktea"), "removeShopItem 不改入参");
/* 清空 retired 即可恢复 */
const restored = P.mergeDefaultItems(del2.items, []);
ok(restored.items.length === 10 && restored.added.indexOf("d-milktea") >= 0, "清空 retired 后默认奖励恢复");

/* ---- 上限与合并同时作用：15 个自定义时不会被默认项挤爆 ---- */
const allCustom = new Array(15).fill(0).map((_, i) => ({ id: "c" + i, name: "自定义" + i, cost: 10, cat: "自定义", emoji: "", desc: "" }));
const mg6 = P.mergeDefaultItems(allCustom, []);
ok(mg6.items.length === 15, "已达上限时不再追加默认项", mg6.items.length);
ok(mg6.skipped.length === 10, "被跳过的是 10 个默认项", mg6.skipped.length);
ok(mg6.items.every((i) => i.id.indexOf("c") === 0), "自定义商品一个不丢");

/* ---- 兑换历史不受删除影响（redemptions 存的是 name/cost 快照） ---- */
const red = [{ id: "r1", logId: "p1", date: "2026-09-25", itemId: "d-milktea", name: "一杯奶茶/咖啡", cost: 10 }];
const delHist = P.removeShopItem(P.DEFAULT_ITEMS, "d-milktea", []);
ok(red[0].name === "一杯奶茶/咖啡" && red[0].cost === 10, "删除商品后历史记录的 name/cost 快照仍在");
ok(!delHist.items.some((i) => i.id === "d-milktea") && red.length === 1, "删除商品不影响兑换记录数组");

/* ================= P1② 任务积分：earnTaskDone / earnTaskWeek / rebuild 第 10 步 ================= */
/* ---- earnTaskDone：+1、ref 幂等、跨日可再得、taskSince 不回刷、非法入参不发 ---- */
const ed1 = P.earnTaskDone([], { id: "td1", title: "完成任务" }, "2026-12-21");
ok(!!ed1.added && ed1.added.source === "taskDone" && ed1.added.points === R.POINTS.taskDone &&
  ed1.added.ref === "task@td1@2026-12-21" && ed1.added.date === "2026-12-21" &&
  ed1.added.note.indexOf("完成任务") >= 0, "earnTaskDone +1 / source / ref / date / note", ed1.added);
const ed2 = P.earnTaskDone(ed1.logs, { id: "td1", title: "完成任务" }, "2026-12-21");
ok(ed2.added === null, "同任务同日重复完成幂等（ref 去重）");
const ed3 = P.earnTaskDone(ed1.logs, { id: "td1", title: "完成任务" }, "2026-12-22");
ok(!!ed3.added && ed3.added.ref === "task@td1@2026-12-22", "同一任务换一天可再得一次");
ok(P.earnTaskDone([], { id: "td1" }, "2026-12-20").added === null, "date < taskSince 不发分（不回刷旧账）");
ok(P.earnTaskDone([], null, "2026-12-21").added === null, "task 无效不发分");
ok(P.earnTaskDone([], { id: "td1" }, "bad-date").added === null, "date 非法不发分");

/* ---- earnTaskWeek：仅 weekly 排程、自然周达标 +5、每周一次、未达标/旧周不发 ---- */
const wkTask = { id: "tw1", title: "每周两次", schedType: "weekly", schedN: 2, dueDate: "2026-12-14" };
const wkLogs = { "2026-12-21": true, "2026-12-22": true };
const ew1 = P.earnTaskWeek([], wkTask, wkLogs, "2026-12-22");
ok(!!ew1.added && ew1.added.source === "taskWeek" && ew1.added.points === R.POINTS.taskWeek &&
  ew1.added.ref === "taskWeek@tw1@2026-12-21" && ew1.added.date === "2026-12-22" &&
  ew1.added.note.indexOf("2 次") >= 0, "earnTaskWeek +5 / ref=周一起 / date=metDate / note", ew1.added);
const ew2 = P.earnTaskWeek(ew1.logs, wkTask, wkLogs, "2026-12-22");
ok(ew2.added === null, "同一自然周重复触发幂等（每周最多一次）");
ok(P.earnTaskWeek([], { id: "x", schedType: "weeklyOn", schedN: 3 }, {}, "2026-12-23").added === null, "weeklyOn 不发周目标奖");
ok(P.earnTaskWeek([], wkTask, { "2026-12-21": true }, "2026-12-22").added === null, "周目标未达成不发");
ok(P.earnTaskWeek([], { id: "twold", schedType: "weekly", schedN: 2, dueDate: "2026-12-14" },
  { "2026-12-15": true, "2026-12-16": true }, "2026-12-16").added === null, "metDate 早于 taskSince 的旧周不发");
const ew3 = P.earnTaskWeek([], wkTask, { tw1: wkLogs }, "2026-12-22");
ok(!!ew3.added && ew3.added.ref === "taskWeek@tw1@2026-12-21", "第三参传整个 taskLogs 集合也能取到该任务桶");

/* ---- rebuild 第 10 步：单次 + 周期 done 发分；旧账/skip/moved 不发；weekly 一周一次；幂等；不改 taskLogs ---- */
const taskRebuildStore = {
  tasks: [
    { id: "t-s1", title: "单次今天", status: "done", completedAt: "2026-12-21T09:00:00" },
    { id: "t-sold", title: "单次旧账", status: "done", completedAt: "2026-12-20" },
    { id: "t-w", title: "每周两次", schedType: "weekly", schedN: 2, dueDate: "2026-12-14", status: "todo", active: true },
    { id: "t-wo", title: "每周三", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", status: "todo", active: true }
  ],
  taskLogs: {
    "t-w": { "2026-12-21": true, "2026-12-22": "done", "2026-12-20": true, "2026-12-23": "skip" },
    "t-wo": { "2026-12-16": true, "2026-12-09": "skip" }
  },
  pointLogs: [{ id: "keep1", date: "2026-12-21", kind: "earn", source: "checkin", points: 1, ref: "h1@2026-12-21", note: "旧流水保留" }],
  settings: { weights: W }
};
const taskLogsBefore = JSON.stringify(taskRebuildStore.taskLogs);
const trb = P.rebuild(taskRebuildStore, "2026-12-22");
const tHas = (src, ref) => trb.logs.some((l) => l.source === src && l.ref === ref);
ok(tHas("taskDone", "task@t-s1@2026-12-21"), "rebuild：单次 done（completedAt 日期）发 taskDone");
ok(!tHas("taskDone", "task@t-sold@2026-12-20"), "rebuild：taskSince 前单次不回刷");
ok(tHas("taskDone", "task@t-w@2026-12-21") && tHas("taskDone", "task@t-w@2026-12-22"), "rebuild：周期 done 日志日发 taskDone");
ok(!tHas("taskDone", "task@t-w@2026-12-20"), "rebuild：taskSince 前旧布尔日志不补发");
ok(!tHas("taskDone", "task@t-w@2026-12-23"), "rebuild：skip 日志不发 taskDone");
ok(tHas("taskWeek", "taskWeek@t-w@2026-12-21"), "rebuild：weekly 达标发一次 taskWeek +5");
ok(!trb.logs.some((l) => l.source === "taskWeek" && String(l.ref).indexOf("t-wo") >= 0), "rebuild：weeklyOn 不发周奖");
ok(trb.logs.some((l) => l.id === "keep1"), "rebuild：已有 pointLogs 不删除");
ok(JSON.stringify(taskRebuildStore.taskLogs) === taskLogsBefore, "rebuild：不修改 taskLogs 原对象");
const trb2 = P.rebuild(Object.assign({}, taskRebuildStore, { pointLogs: trb.logs }), "2026-12-22");
ok(trb2.added.filter((a) => String(a.source).indexOf("task") === 0).length === 0, "rebuild 二次执行任务积分幂等（added 无任务来源）");
const trbEmpty = P.rebuild({ tasks: [], taskLogs: {}, pointLogs: [], settings: { weights: W } }, "2026-12-22");
ok(trbEmpty.added.length === 0, "无任务的 store rebuild 不产生任务积分");

/* ================= 回归：streakAwards 里程碑每个连续段每档一次（BUG-2） ================= */
/* 连续打卡 31 天：旧实现每天以新日期 ref 重发 7/30 档（合成复现 27 条/350 分，
 * 真实库曾出现连续 9 天每天 +10、连续 4 天每天 +50）；修复后只在第 7、30 天各发一次。 */
let contLogs = [];
for (let day = 1; day <= 31; day++) {
  const d = "2026-01-" + String(day).padStart(2, "0");
  contLogs = P.streakAwards(contLogs, day, d).logs;
}
const contStreak = contLogs.filter((l) => l.source === "streak");
ok(contStreak.length === 2, "连续 31 天只发 7/30 两个里程碑（不逐日重复）", contStreak.length);
ok(contStreak.reduce((a, l) => a + l.points, 0) === 60, "连续 31 天里程碑总分 60（10+50）", contStreak.reduce((a, l) => a + l.points, 0));
ok(contStreak.some((l) => l.ref === "streak7@2026-01-07") && contStreak.some((l) => l.ref === "streak30@2026-01-30"),
  "里程碑 ref 落在恰好达标当天", contStreak.map((l) => l.ref).join(","));

/* 越过阈值后的日常打卡不再重发该档；同一天重复调用由 award 的 source+ref 幂等兜底 */
const dLogs = P.streakAwards([], 7, "2026-01-07").logs;
ok(P.streakAwards(dLogs, 8, "2026-01-08").added.length === 0, "越过 7 档后的次日不重发");
const d30 = P.streakAwards(dLogs, 30, "2026-01-30");
ok(d30.added.length === 1 && d30.added[0].ref === "streak30@2026-01-30", "到 30 当天补发 30 档（7 档已得不重复）", d30.added.map((a) => a.ref));
ok(P.streakAwards(d30.logs, 31, "2026-01-31").added.length === 0, "越过 30 档后的次日不重发");
ok(P.streakAwards(dLogs, 7, "2026-01-07").added.length === 0, "同一天重复触发幂等（同 ref 去重）");

/* 断档后新连续段重新到达 7 档：允许用新日期再得（保留既有 s3 语义） */
const br = P.streakAwards([], 30, "2026-01-30").logs;
const br2 = P.streakAwards(br, 7, "2026-03-07");
ok(br2.added.length === 1 && br2.added[0].ref === "streak7@2026-03-07", "断档后新段到 7 可再得", br2.added.map((a) => a.ref));

/* 一次跳到 100：7/30/100 三档同发；次日不重发 */
const j100 = P.streakAwards([], 100, "2026-04-10");
ok(j100.added.length === 3 && j100.added.reduce((a, l) => a + l.points, 0) === 210, "跳到 100 一次补 7+30+100=210", j100.added.map((a) => a.points));
ok(P.streakAwards(j100.logs, 101, "2026-04-11").added.length === 0, "100 档次日不重发");

/* ================= 回归：revokeByLogId 只删兑换支出流水（BUG-4） ================= */
{
  const earnLogs = P.award([], { source: "checkin", points: 1, ref: "h1@2026-12-22", date: "2026-12-22" }).logs;
  const earnId = earnLogs[0].id;
  const rvEarn = P.revokeByLogId(earnLogs, [], earnId);
  ok(rvEarn.refunded === 0 && rvEarn.logs.length === 1 && rvEarn.logs[0].id === earnId,
    "误传 earn 流水 id 不删除、不退款（旧实现会无条件 filter 掉）", rvEarn.logs.length);
  /* 正常兑换撤销仍删除 spend 并退分（回归既有行为） */
  const spend = P.redeem(P.award([], { source: "test", points: 100, ref: "init2", date: "2026-12-22" }).logs, [],
    { id: "d-x", name: "X", cost: 30 }, "2026-12-22");
  const spendId = spend.logs.find((l) => l.kind === "spend").id;
  const rvOk = P.revokeByLogId(spend.logs, spend.redemptions, spendId);
  ok(rvOk.refunded === 30 && rvOk.logs.length === 1 && rvOk.redemptions.length === 0, "正常撤销兑换仍删流水+记录并退 30 分");
}

console.log("\n==== points: " + pass + " 通过, " + fail + " 失败 ====");
process.exit(fail ? 1 : 0);

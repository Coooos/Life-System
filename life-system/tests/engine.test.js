/* engine.test.js — node 版 engine 断言（与 test.html 同一套用例）
 * 运行：node engine.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/engine.js");

const E = global.Engine, R = global.RULES;
const SE = require("../js/domain/schedule-engine.js");
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
const near = (a, b) => Math.abs(a - b) < 0.011;

/* ---- 日期 / ISO 周 ---- */
ok(E.isoWeekKey(2026, 1, 1) === "2026-W01", "ISO 周 2026-01-01 -> W01", E.isoWeekKey(2026, 1, 1));
ok(E.isoWeekKey(2026, 1, 5) === "2026-W02", "ISO 周 2026-01-05 -> W02", E.isoWeekKey(2026, 1, 5));
ok(E.isoWeekKey(2025, 12, 31) === "2026-W01", "跨年 ISO 周 2025-12-31 -> 2026-W01", E.isoWeekKey(2025, 12, 31));
ok(E.monthKey(2026, 9) === "2026-09", "monthKey 补零");
ok(E.daysInMonth(2024, 2) === 29 && E.daysInMonth(2026, 2) === 28, "闰年天数");
ok(E.shiftMonth("2026-01", -1) === "2025-12", "跨年上月");
ok(E.shiftWeek("2026-W01", -1) === "2025-W52", "跨年上周", E.shiftWeek("2026-W01", -1));
ok(E.isValidDate("2026-09-31") === false, "非法日期拒绝");
ok(E.weekKeyOf("2026-01-05") === "2026-W02", "weekKeyOf 日期→ISO周", E.weekKeyOf("2026-01-05"));
ok(E.weekKeyOf("2025-12-31") === "2026-W01", "weekKeyOf 跨年归属", E.weekKeyOf("2025-12-31"));
ok(E.weekKeyOf("2026-13-01") === null, "weekKeyOf 非法日期拒绝");
ok(E.shiftMonthDate("2026-11-15", 1) === "2026-12-15", "shiftMonthDate 下月同日", E.shiftMonthDate("2026-11-15", 1));
ok(E.shiftMonthDate("2026-01-31", 1) === "2026-02-28", "shiftMonthDate 月末收拢", E.shiftMonthDate("2026-01-31", 1));
ok(E.shiftMonthDate("2026-01-15", -1) === "2025-12-15", "shiftMonthDate 跨年上月", E.shiftMonthDate("2026-01-15", -1));
ok(E.shiftDateDays("2026-03-01", -1) === "2026-02-28", "shiftDateDays 跨月回退", E.shiftDateDays("2026-03-01", -1));
ok(E.shiftDateDays("2026-12-31", 1) === "2027-01-01", "shiftDateDays 跨年前进", E.shiftDateDays("2026-12-31", 1));

/* ---- 评分 6:2:2 ---- */
const s = { habits: [], habitLogs: {}, goals: {}, weekScores: {}, weekSummaries: {}, transactions: [], budgets: {}, settings: { weights: { week: 60, goal: 20, habit: 20 } } };
s.goals["2026-08"] = [
  { id: "g1", text: "a", status: "done" },
  { id: "g2", text: "b", status: "done" },
  { id: "g3", text: "c", status: "undone" }
];
for (let i = 1; i <= 3; i++) {
  const id = "h" + i;
  s.habits.push({ id, name: "h" + i, active: true });
  s.habitLogs[id] = {};
  for (let d = 1; d <= 31; d++) s.habitLogs[id]["2026-08-" + String(d).padStart(2, "0")] = true;
}
const weeks = {};
for (let d = 1; d <= 31; d++) weeks[E.isoWeekKey(2026, 8, d)] = 1;
Object.keys(weeks).forEach((wk) => {
  s.weekScores[wk] = { 健康: 8, 学习工作: 8, 情绪: 6, 社交: 6, 财务: 7 };
});
ok(near(E.goalScore(s, "2026-08"), 5.3), "目标评分：完成 2（默认良好 80）+ 未完成 0 -> (80+80+0)/3/10=5.3", E.goalScore(s, "2026-08"));
/* 习惯分口径已从「当月完成率」换成「当月强度分」：
 * 8 月全勤 31 天 → 1-(18/19)^31 ≈ 0.81 → 8.1（完成率口径下是 10）。
 * 打卡率仍走 monthHabitRate（完成格 / 应做格），两者不要混用。 */
ok(near(E.habitScore(s, "2026-08"), 8.1), "习惯培养度 = 当月强度分×10（全勤 31 天 -> 8.1）", E.habitScore(s, "2026-08"));
ok(near(E.monthHabitRate(s, "2026-08"), 100), "打卡率仍是完成格/应做格（全勤 -> 100%）", E.monthHabitRate(s, "2026-08"));
ok(near(E.monthWeekAvg(s, "2026-08"), 7.0), "周评分平均 -> 7.0", E.monthWeekAvg(s, "2026-08"));
ok(near(E.monthScore(s, "2026-08"), 6.9), "月评分 7.0*0.6+5.3*0.2+8.1*0.2 -> 6.9", E.monthScore(s, "2026-08"));
ok(E.weekAvgScore(s, Object.keys(weeks)[0]) === 7.0, "单周均值 7.0");
ok(E.weekAvgScore({ weekScores: {} }, "2026-W01") === null, "无数据周 -> null");
const wk0 = Object.keys(weeks)[0];
ok(E.weekTotalScore(s, wk0) === 7.0, "周总结分未覆盖时回退五维均值");
ok(E.weekTotalScore({ weekScores: s.weekScores, weekSummaries: { [wk0]: { override: true, total: 9 } } }, wk0) === 9, "手动覆盖 priority 高于五维均值");
ok(E.weekTotalScore({ weekScores: s.weekScores, weekSummaries: { [wk0]: { override: false, total: 9 } } }, wk0) === 7.0, "取消覆盖后回到五维均值");
ok(E.weekTotalScore({ weekScores: {}, weekSummaries: { [wk0]: { override: true, total: 9 } } }, wk0) === 9, "无五维数据也能单独使用总结分");
ok(E.weekTotalScore({ weekScores: {}, weekSummaries: {} }, "2026-W01") === null, "无任何周评分 -> null");
const customWeek = { [wk0]: { 健康: 8, 情绪: 6, 社交: 4, 专注: 9 } };
ok(E.weekAvgScore({ weekScores: customWeek, settings: { weekDims: ["健康", "情绪", "专注"] } }, wk0) === 7.7, "自定义维度只平均设置里的项（8+6+9)/3", E.weekAvgScore({ weekScores: customWeek, settings: { weekDims: ["健康", "情绪", "专注"] } }, wk0));
ok(E.weekAvgScore({ weekScores: customWeek, settings: { weekDims: ["健康"] } }, wk0) === 8, "删掉的维度不再参与评分");

/* ---- 目标四档评分（打卡制） ---- */
const rs = { goals: { "2026-10": [
  { id: "r1", status: "done", rating: "excellent" },
  { id: "r2", status: "done", rating: "good" },
  { id: "r3", status: "done", rating: "qualified" },
  { id: "r4", status: "done", rating: "fail" },
  { id: "r5", status: "done" }  // 完成未选档 → 默认良好
] } };
ok(E.goalRatingScore({ status: "done", rating: "excellent" }) === 100, "优秀 100 分");
ok(E.goalRatingScore({ status: "done", rating: "good" }) === 80, "良好 80 分");
ok(E.goalRatingScore({ status: "done", rating: "qualified" }) === 60, "合格 60 分");
ok(E.goalRatingScore({ status: "done", rating: "fail" }) === 0, "不合格 0 分");
ok(E.goalRatingScore({ status: "done" }) === 80, "完成未选档默认良好 80");
ok(E.goalRatingScore({ status: "" }) === 0, "未完成 0 分");
ok(near(E.goalScore(rs, "2026-10"), 6.4), "五目标平均 (100+80+60+0+80)/5/10 = 6.4", E.goalScore(rs, "2026-10"));
ok(near(E.goalScore({ goals: {} }, "2026-10"), 0), "无目标 -> 0");

/* ---- 回归：从数据库读回的目标天生带 progress_current=0 / progress_target=1 默认值，
 * 打卡状态（status）必须压过这两个默认值；否则勾选完成永远算 0%、界面不打勾也取消不了 ---- */
ok(E.goalProgress({ status: "done", progress_current: 0, progress_target: 1 }) === 1, "DB 默认进度不覆盖打卡完成", E.goalProgress({ status: "done", progress_current: 0, progress_target: 1 }));
ok(E.goalProgress({ status: "", progress_current: 0, progress_target: 1 }) === 0, "未完成 + 默认进度 = 0%", E.goalProgress({ status: "", progress_current: 0, progress_target: 1 }));
ok(E.goalProgress({ status: "done", progress: { current: 0, target: 5 } }) === 1, "progress 对象不覆盖打卡完成", E.goalProgress({ status: "done", progress: { current: 0, target: 5 } }));
ok(near(E.goalProgress({ status: "", progress_current: 3, progress_target: 5 }), 0.6), "真实进度仍按比例算", E.goalProgress({ status: "", progress_current: 3, progress_target: 5 }));
ok(E.goalProgress({ status: "partial" }) === 0.5, "partial = 50%");
ok(E.goalProgress(null) === 0, "空目标安全");
ok(E.goalRatingScore({ status: "done", rating: "excellent", progress_current: 0, progress_target: 1 }) === 100, "带 DB 默认进度时档位仍计分", E.goalRatingScore({ status: "done", rating: "excellent", progress_current: 0, progress_target: 1 }));

/* ---- 约束 ---- */
const c = { habits: [], goals: {} };
/* 填到上限：写死 3 的话上限一改就红（这次 3→5 正好踩到），一律从 R 取 */
for (let i = 0; i < R.MAX_HABITS; i++) c.habits.push({ id: "h" + i, active: true });
ok(E.activeHabitCount(c) === R.MAX_HABITS && !E.canAddHabit(c),
   "启用满 " + R.MAX_HABITS + " 个后不能再加", { count: E.activeHabitCount(c), max: R.MAX_HABITS });
c.habits[0].active = false;
ok(E.canAddHabit(c), "停用一个后可再添加");
c.goals["2026-09"] = [{ id: "a" }, { id: "b" }, { id: "c" }];
ok(!E.canAddGoal(c, "2026-09"), "第 4 个目标被拦截");
ok(E.canAddGoal(c, "2026-10"), "其他月不受影响");

/* ---- 统计 ---- */
const f = { transactions: [
  { date: "2026-09-01", type: "in", category: "其他", amount: 5000 },
  { date: "2026-09-02", type: "out", category: "餐饮", amount: 45.5 },
  { date: "2026-09-03", type: "out", category: "交通", amount: 10 },
  { date: "2026-08-30", type: "out", category: "其他", amount: 999 }
], budgets: { "2026-09": 2000 } };
const fs = E.financeStats(f, "2026-09");
ok(fs.inc === 5000 && near(fs.out, 55.5), "收支统计（跨月隔离）", fs);
ok(fs.cats["餐饮"] === 45.5, "分类汇总");
ok(E.budgetLeft(f, "2026-09") === 1944.5, "预算剩余", E.budgetLeft(f, "2026-09"));
ok(E.budgetLeft(f, "2026-08") === null, "无预算 -> null");
const ledger = { transactions: f.transactions, financeSummaries: { "2026-09": { totalIncome: 10000, totalExpense: 6200, note: "含日常小额抵消" } }, budgets: { "2026-09": 7000 } };
const ledgerStats = E.financeStats(ledger, "2026-09");
ok(ledgerStats.hasSummary && ledgerStats.inc === 10000 && ledgerStats.out === 6200 && ledgerStats.bal === 3800, "总账优先于大额明细计算结余", ledgerStats);
ok(E.budgetLeft(ledger, "2026-09") === 800, "预算按总账支出计算", E.budgetLeft(ledger, "2026-09"));

/* ---- 热力图 ---- */
ok(E.monthHeatmap({ habits: s.habits, habitLogs: s.habitLogs }, "2026-08").length === 31, "热力图 31 天");

/* ---- 年度热力图 ---- */
const yh = E.yearHeatmap({ habits: s.habits, habitLogs: s.habitLogs }, 2026);
ok(Array.isArray(yh.cols) && yh.cols.length >= 52 && yh.cols.length <= 54, "年度热力图列数(52-54)", yh.cols.length);
ok(yh.cols[0].length === 7, "每列 7 格");
ok(yh.stats.totalDone === 93, "年度完成次数汇总(8月31天×3)", yh.stats.totalDone);
ok(yh.stats.doneDays === 31, "年度打卡天数", yh.stats.doneDays);
const todayCell = yh.cols.flat().find((c) => c && c.isToday);
ok(todayCell && todayCell.isFuture === false, "今日格标记");
ok(yh.monthPos.length === 12, "12 个月份标签");

/* ---- 分类占比排序：按金额降序，最大的一类排最前 ---- */
const sorted = Engine.sortCatEntries({ 餐饮: 320, 旅行: 1200, 购物: 899, 人情社交: 480 });
ok(sorted[0].k === "旅行" && sorted[0].v === 1200, "占比排序：最大的一类排最前", sorted[0]);
ok(sorted.map((r) => r.k).join(",") === "旅行,购物,人情社交,餐饮", "占比排序：完整降序", sorted.map((r) => r.k));
ok(Engine.sortCatEntries({}).length === 0, "占比排序：空对象返回空数组");
ok(Engine.sortCatEntries(null).length === 0, "占比排序：null 安全");
const tie = Engine.sortCatEntries({ B类: 100, A类: 100 });
ok(tie[0].k === "A类", "占比排序：金额相同时按名称稳定排序", tie.map((r) => r.k));

/* ---- 习惯生命周期（对齐滴答清单）：进行中 / 已归档 两态 ---- */
const HAB = {
  habits: [
    { id: "a", name: "进行中", group: "健康", active: true, archived: false },
    { id: "b", name: "旧停用", group: "健康", active: false, archived: false },
    { id: "c", name: "已归档", group: "学习", active: false, archived: true }
  ],
  habitLogs: {}, weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const bk = Engine.habitBuckets(HAB);
ok(bk.active.length === 1 && bk.active[0].id === "a", "两态：进行中 1 个", bk.active.map((h) => h.id));
ok(bk.archived.length === 2 && bk.archived.map((h) => h.id).join() === "b,c", "两态：旧停用与归档都进「已归档」", bk.archived.map((h) => h.id));
ok(!bk.idle, "不再单独区分「停用」桶");
ok(Engine.habitBuckets(null).active.length === 0, "两态：null 安全");
ok(Engine.habitBuckets({}).archived.length === 0, "两态：空 store 安全");

/* 归档不再剔除统计候选池（历史不能因归档消失）；具体某天算不算看存在期 */
ok(Engine.statHabits(HAB).length === 3, "统计候选池 = 全部习惯（含已归档）", Engine.statHabits(HAB).map((h) => h.id));
ok(Engine.activeHabitCount(HAB) === 1, "占名额的仍只有进行中");

/* 名额：归档与停用都不占，也不释放启用名额。
 * 上限一律从 R.MAX_HABITS 动态取——写死数字的话，改一次规则就要改一次断言（这次 3→5 正好踩到）。 */
const MAXH = R.MAX_HABITS;
const mkActive = (n) => ({ habits: Array.from({ length: n }, (_, i) => ({ id: "x" + i, active: true, archived: false })) });
ok(Engine.canAddHabit(HAB) === true, "启用 1 个时还能加（上限 " + MAXH + "）", MAXH);
ok(Engine.canAddHabit(mkActive(MAXH - 1)) === true, "启用 " + (MAXH - 1) + " 个时还能加最后一个", MAXH);
ok(Engine.canAddHabit(mkActive(MAXH)) === false, "启用满 " + MAXH + " 个时不能再加", MAXH);
const withArchived = { habits: mkActive(MAXH).habits.concat([{ id: "z", active: false, archived: true }]) };
ok(Engine.canAddHabit(withArchived) === false, "归档在旁也不会多出名额", MAXH);
const twoArchived = { habits: [{ id: "x1", active: true, archived: false }, { id: "x2", active: true, archived: true }, { id: "x3", active: true, archived: true }] };
ok(Engine.activeHabitCount(twoArchived) === 1, "归档两个后占名额回到 1");

/* setHabitArchived：纯函数 + 归档置 archived=true/active=false + 恢复回到进行中 */
const before = JSON.stringify(HAB.habits);
const arc = Engine.setHabitArchived(HAB, "a", true);
ok(arc.find((h) => h.id === "a").archived === true, "归档标记写入");
ok(arc.find((h) => h.id === "a").active === false, "归档顺手取消进行中");
const back = Engine.setHabitArchived(arc, "a", false);
ok(back.find((h) => h.id === "a").archived === false, "恢复清除归档标记");
ok(back.find((h) => h.id === "a").active === true, "恢复后直接回到进行中（滴答清单式一键恢复）");
ok(JSON.stringify(HAB.habits) === before, "多轮转换后原数组未被改动（纯函数）");

/* 归档后历史仍在：打卡记录、热力图、月评分都保留；归档只在存在期内参与，之后不再产生应做日 */
const storeWithLogs = {
  habits: [
    { id: "k1", name: "打卡习惯", group: "健康", active: true, archived: false },
    { id: "k2", name: "归档习惯", group: "健康", active: false, archived: true }
  ],
  habitLogs: {
    k1: { "2026-09-01": true, "2026-09-02": true },
    k2: { "2026-09-01": true, "2026-09-02": true }
  },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const hm = Engine.monthHeatmap(storeWithLogs, "2026-09");
const sep01 = hm.find((c) => c.date === "2026-09-01");
ok(sep01 && sep01.done === 2, "归档习惯的历史打卡仍计入热力图（9-01 完成数=2）", sep01 && sep01.done);
const sep03 = hm.find((c) => c.date === "2026-09-03");
ok(sep03 && sep03.marks.length === 1 && sep03.marks[0].id === "k1", "归档习惯末次打卡之后不再在场（9-03 只剩进行中）", sep03 && sep03.marks.map((m) => m.id));
ok(Engine.habitScore(storeWithLogs, "2026-09") > 0, "习惯分仍包含归档习惯的历史");
const idleStore = {
  habits: [{ id: "k1", name: "旧停用习惯", active: false, archived: false }],
  habitLogs: { k1: { "2026-09-01": true, "2026-09-02": true } },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const hm2 = Engine.monthHeatmap(idleStore, "2026-09");
ok(hm2.find((c) => c.date === "2026-09-01").done === 1, "旧数据的停用习惯同样按已归档保留历史热力图");

/* 累计完成天数（停用区 / 归档区展示用） */
ok(Engine.habitDoneDays(storeWithLogs, "k2") === 2, "归档习惯的打卡记录仍在库里（2 天）", Engine.habitDoneDays(storeWithLogs, "k2"));
ok(Engine.habitDoneDays(storeWithLogs, "不存在") === 0, "未知习惯返回 0");
ok(Engine.habitDoneDays({ habitLogs: { x: { a: "miss", b: true, c: "done" } } }, "x") === 2, "miss 不计入完成天数");

/* ============ 习惯「存在期」口径（导入历史数据 & 归档历史用） ============
 * 进行中的习惯始终在场（漏打卡 = miss）；
 * 已归档（含旧数据的停用）只在「首次打卡 ~ 末次打卡」区间内参与统计，
 * 免得 2023 年导入的历史习惯把 2026 年每个月的分母撑大；归档后不产生新的应做日。 */
const RANGED = {
  habits: [
    { id: "cur", name: "在做的", active: true, archived: false },
    { id: "old", name: "历史习惯", active: false, archived: false },
    { id: "arc", name: "已归档", active: false, archived: true }
  ],
  habitLogs: {
    cur: { "2026-10-01": true, "2026-10-02": true },
    old: { "2024-04-01": true, "2024-04-02": true, "2024-04-03": "miss" },
    arc: { "2024-05-01": true }
  },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const rg = Engine.habitRanges(RANGED);
ok(rg.old.from === "2024-04-01" && rg.old.to === "2024-04-03", "存在期 = 首次 ~ 末次打卡", rg.old);
ok(rg.cur.from === "2026-10-01" && rg.cur.to === "2026-10-02", "启用习惯的存在期同样可推导", rg.cur);

ok(Engine.habitsOn(RANGED, "2024-04-02").length === 1, "2024-04-02：只有历史习惯在场（当前习惯那时还没开始）",
  Engine.habitsOn(RANGED, "2024-04-02").map((h) => h.id));
ok(Engine.habitsOn(RANGED, "2024-04-10").length === 0, "历史习惯超出存在期后不再占名额");
ok(Engine.habitsOn(RANGED, "2026-10-01").length === 1, "2026-10-01：只有进行中的习惯在场（历史习惯已退出）",
  Engine.habitsOn(RANGED, "2026-10-01").map((h) => h.id));
ok(Engine.habitsOn(RANGED, "2024-05-01").map((h) => h.id).join() === "arc",
  "归档习惯在自身存在期内（2024-05-01）仍计入历史",
  Engine.habitsOn(RANGED, "2024-05-01").map((h) => h.id));
ok(Engine.habitsOn(RANGED, "2024-05-02").length === 0, "归档习惯超出存在期后不再占名额（不产生新的应做日）");

/* 关键回归：历史习惯不能拖累它「存在期之外」的月份。
 * 用固定月份断言，避免依赖「今天是几号」。 */
const scoreApr = Engine.habitScore(RANGED, "2024-04");
const scoreIfAllCounted = Engine.r1((2 / (30 * 3)) * 10);  /* 若 3 个习惯都占满 30 天 */
ok(scoreApr > scoreIfAllCounted, "历史习惯不拖累其存在期之外的月份", { 实际: scoreApr, 若全计入: scoreIfAllCounted });
ok(scoreApr === 1.0, "存在期内 3 个应做日（2 完成 + 1 漏）→ 强度分×10 = 1.0", scoreApr);
ok(near(Engine.monthHabitRate(RANGED, "2024-04"), 66.7), "同一个月打卡率仍是 2/3 = 66.7%", Engine.monthHabitRate(RANGED, "2024-04"));
/* 进行中的习惯不会往前无限延伸：2024-04 只有历史习惯在场 */
ok(Engine.habitsOn(RANGED, "2024-04-01").map((h) => h.id).join() === "old",
  "进行中的习惯不从过去算起（否则历史热力图会全是红叉）",
  Engine.habitsOn(RANGED, "2024-04-01").map((h) => h.id));

/* 滴答清单式归档（2026-12-19 起）：归档不抹历史 —— 历史月热力图/评分照常，
 * 只是不再有新的应做日、不占名额、归档前已发生月份的评分不受归档动作影响 */
const mhMay = Engine.monthHeatmap(RANGED, "2024-05");
const d0501 = mhMay.find((c) => c.date === "2024-05-01");
ok(d0501.done === 1 && d0501.marks.length === 1 && d0501.marks[0].historical === true,
  "已归档习惯在存在期内的打卡仍在月热力图里", d0501.marks);
const archKeep = {
  habits: [{ id: "keep", name: "运动 20 分钟", active: false, archived: true }],
  habitLogs: { keep: { "2026-11-06": true, "2026-11-07": true } },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
};
ok(Engine.habitScore(archKeep, "2026-11") === 1.0, "归档习惯的历史月评分保留（全勤 2 天 → 1.0）", Engine.habitScore(archKeep, "2026-11"));
ok(Engine.monthHabitRate(archKeep, "2026-11") === 100, "归档习惯的历史打卡率保留", Engine.monthHabitRate(archKeep, "2026-11"));
ok(Engine.habitsOn(archKeep, "2026-11-08").length === 0 && Engine.habitsOn(archKeep, "2026-12-10").length === 0, "归档后不再产生新的应做日");
ok(Engine.activeHabitCount(archKeep) === 0, "归档不占名额");
const fullMonthLogs = {};
for (let d = 1; d <= 30; d++) fullMonthLogs["2026-09-" + String(d).padStart(2, "0")] = true;
const beforeArcStore = { habits: [{ id: "f", name: "全勤", active: true, archived: false }], habitLogs: { f: fullMonthLogs }, weekScores: {}, goals: {}, budgets: {}, transactions: [] };
const afterArcStore = { habits: [{ id: "f", name: "全勤", active: false, archived: true }], habitLogs: { f: fullMonthLogs }, weekScores: {}, goals: {}, budgets: {}, transactions: [] };
ok(Engine.habitScore(beforeArcStore, "2026-09") === Engine.habitScore(afterArcStore, "2026-09"),
  "归档不改变已发生月份的习惯评分", [Engine.habitScore(beforeArcStore, "2026-09"), Engine.habitScore(afterArcStore, "2026-09")]);
ok(Engine.monthHabitRate(beforeArcStore, "2026-09") === Engine.monthHabitRate(afterArcStore, "2026-09"),
  "归档不改变已发生月份的打卡率");

/* 热力图：按天取在场习惯；历史习惯编号为 0（界面画圆点，不占 1/2/3） */
const mhNew = Engine.monthHeatmap(RANGED, "2026-10");
const d1001 = mhNew.find((c) => c.date === "2026-10-01");
ok(d1001.total === 1 && d1001.done === 1, "热力图当天只算在场的 1 个习惯", { total: d1001.total, done: d1001.done });
ok(d1001.marks[0].idx === 1, "启用中的习惯有编号 1", d1001.marks[0].idx);
const mhOld = Engine.monthHeatmap(RANGED, "2024-04");
const d0401 = mhOld.find((c) => c.date === "2024-04-01");
ok(d0401.marks.length === 1 && d0401.marks[0].idx === 0, "历史习惯在热力图里没有编号（idx=0）", d0401.marks.map((m) => m.idx));
ok(d0401.marks[0].historical === true, "历史习惯标记 historical=true");
const d0403 = mhOld.find((c) => c.date === "2024-04-03");
ok(d0403.marks[0].miss === true && d0403.marks[0].auto === false, "主动记录的 miss 与「过期自动 ×」可区分");

/* 自动 × 只催办启用中的习惯：
 * 历史习惯没记录的日子往往只是那天没有这个任务（外部导出的重复任务只在被排期时生成实例），
 * 自动标红叉等于凭空造漏打卡。 */
const d0401b = mhOld.find((c) => c.date === "2024-04-01");
ok(d0401b.marks[0].miss === false && d0401b.marks[0].auto === false,
  "停用/历史习惯在没记录的日子不自动标 ×（只有主动记录才算 miss）");
const pastNoLog = Engine.monthHeatmap({
  habits: [{ id: "a1", name: "启用中的", active: true, archived: false }],
  habitLogs: { a1: { "2024-04-05": true } },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
}, "2024-04").find((c) => c.date === "2024-04-10");
ok(pastNoLog.marks[0].auto === true, "启用中的习惯过期没打卡 → 自动 ×（这是催办）");

/* 年度热力图：分母是逐日名额之和，不是 天数 × 习惯数 */
const yh2024 = Engine.yearHeatmap(RANGED, 2024);
ok(yh2024.stats.habits === 2, "2024 年出现过的习惯数（含已归档的历史习惯）", yh2024.stats.habits);
ok(yh2024.stats.totalDone === 3, "2024 年总完成数（含归档历史，miss 不算）", yh2024.stats.totalDone);

const futureHeatmap = Engine.yearHeatmap({
  habits: [{ id: "f1", name: "未来习惯", active: true, archived: false }],
  habitLogs: { f1: { "2026-10-22": true, "2026-12-31": true } }
}, 2026);
ok(futureHeatmap.stats.effectiveSlots < 365, "当前年份有效名额不包含未来日期", futureHeatmap.stats);
ok(futureHeatmap.stats.totalDone <= futureHeatmap.stats.effectiveSlots, "未来完成记录不进入年度完成次数", futureHeatmap.stats);

const explicitRangeStore = {
  habits: [{ id: "range1", name: "有明确区间", active: false, archived: false, validFrom: "2026-01-01", validTo: "2026-01-31" }],
  habitLogs: { range1: { "2026-01-03": true } }
};
const explicitCtx = Engine.habitCtx(explicitRangeStore);
ok(Engine.habitsOn(explicitRangeStore, "2026-01-20", explicitCtx).length === 1, "习惯明确生效日期后按区间统计");
ok(Engine.habitsOn(explicitRangeStore, "2026-02-01", explicitCtx).length === 0, "习惯明确停用日期后停止统计");

/* 月度热力图色阶必须按「完成比例」分档，不能按绝对个数。
 * 原来用 Math.min(done,3) 取档：习惯多起来以后「9 个里做了 3 个」也显示成满色（全完成）。 */
const lvStore = (total, doneN) => ({
  habits: Array.from({ length: total }, (_, i) => ({ id: "L" + i, name: "H" + i, active: true, archived: false })),
  habitLogs: Object.fromEntries(Array.from({ length: total }, (_, i) => ["L" + i, { "2025-06-10": i < doneN ? true : "miss" }])),
  weekScores: {}, goals: {}, budgets: {}, transactions: []
});
const lvOf = (total, doneN) => Engine.monthHeatmap(lvStore(total, doneN), "2025-06").find((c) => c.date === "2025-06-10").level;
ok(lvOf(3, 0) === 0, "色阶：0/3 → 无", lvOf(3, 0));
ok(lvOf(3, 1) === 1, "色阶：1/3 → 部分", lvOf(3, 1));
ok(lvOf(3, 2) === 2, "色阶：2/3 → 过半", lvOf(3, 2));
ok(lvOf(3, 3) === 3, "色阶：3/3 → 全完成", lvOf(3, 3));
ok(lvOf(9, 3) === 1, "色阶：9 个里做 3 个 → 部分（不是全完成）", lvOf(9, 3));
ok(lvOf(9, 9) === 3, "色阶：9 个全做 → 全完成", lvOf(9, 9));

/* ============ 弹性排程（每天 / 每 N 天一次 / 每周 N 次） ============ */
ok(JSON.stringify(E.habitSchedule({})) === '{"type":"daily","n":1}', "旧数据没有排程字段 → 每天", E.habitSchedule({}));
ok(E.habitSchedule({ schedType: "everyN", schedN: 2 }).n === 2, "隔天 = everyN 2");
ok(E.habitSchedule({ schedType: "weekly", schedN: 3 }).n === 3, "每周 3 次");
ok(E.habitSchedule({ schedType: "weekly", schedN: 99 }).n === 7, "每周次数封顶 7", E.habitSchedule({ schedType: "weekly", schedN: 99 }));
ok(E.habitSchedule({ schedType: "everyN", schedN: 1 }).n === 2, "每 N 天最小 2（1 等于每天，没意义）");
ok(E.habitSchedule({ schedType: "everyN", schedN: "abc" }).n === 2, "排程参数非法 → 用默认值");
ok(E.habitSchedule({ schedType: "weird" }).type === "daily", "未知排程类型回退每天");
ok(E.scheduleLabel({}) === "每天" && E.scheduleLabel({ schedType: "everyN", schedN: 2 }) === "隔天"
   && E.scheduleLabel({ schedType: "everyN", schedN: 3 }) === "每 3 天" && E.scheduleLabel({ schedType: "weekly", schedN: 3 }) === "每周 3 次",
   "排程标签文案");

ok(E.isHabitDue({}, "2026-12-14", {}, "2026-12-01") === true, "每天：任何一天都应做");
ok(E.isHabitDue({ schedType: "everyN", schedN: 2 }, "2026-12-01", {}, "2026-12-01") === true, "隔天：起点当天应做");
ok(E.isHabitDue({ schedType: "everyN", schedN: 2 }, "2026-12-02", {}, "2026-12-01") === false, "隔天：次日不应做");
ok(E.isHabitDue({ schedType: "everyN", schedN: 2 }, "2026-12-03", {}, "2026-12-01") === true, "隔天：第 3 天应做");
ok(E.isHabitDue({ schedType: "everyN", schedN: 3 }, "2026-12-04", {}, "2026-12-01") === true, "每 3 天：第 4 天应做");
ok(E.isHabitDue({ schedType: "everyN", schedN: 3 }, "2026-12-03", {}, "2026-12-01") === false, "每 3 天：第 3 天不应做");
ok(E.isHabitDue({ schedType: "weekly", schedN: 3 }, "2026-11-30", {}, "2026-12-01") === false, "起点之前不应做");
ok(E.weekStartOf("2026-12-14") === "2026-12-14", "周一当天 weekStartOf = 自己", E.weekStartOf("2026-12-14"));
ok(E.weekStartOf("2026-12-13") === "2026-12-07", "周日归上一周（周一起算）", E.weekStartOf("2026-12-13"));
/* 每周 N 次：本周名额没打满前每天都应做；打满后剩下的日子不再应做（也就不扣强度分） */
const wk2 = { schedType: "weekly", schedN: 2 };
ok(E.isHabitDue(wk2, "2026-12-09", { "2026-12-07": true }, "2026-12-07") === true, "每周 2 次：只打了 1 次 → 仍应做");
ok(E.isHabitDue(wk2, "2026-12-09", { "2026-12-07": true, "2026-12-08": true }, "2026-12-07") === false, "每周 2 次：打满 2 次 → 不应做");
ok(E.isHabitDue({ schedType: "weekly", schedN: 1 }, "2026-12-14", { "2026-12-07": true }, "2026-12-07") === true, "下周重新计名额");

/* ============ 强度分（Loop 口径） ============ */
const mkRun = (days, miss) => {
  const logs = {};
  for (let i = 0; i < days; i++) {
    if (miss && miss.indexOf(i) >= 0) continue;
    logs[E.shiftDateDays("2026-01-01", i)] = true;
  }
  return { habits: [{ id: "s1", name: "s", active: true, validFrom: "2026-01-01" }], habitLogs: { s1: logs } };
};
const run30 = E.habitStrengthRun(mkRun(30), "s1", "2026-01-30");
ok(run30.due === 30 && run30.done === 30, "全勤 30 天：30 个应做日全完成", run30);
ok(Math.abs(run30.value - (1 - Math.pow(18 / 19, 30))) < 1e-9, "全勤 30 天强度 = 1-(18/19)^30 ≈ 80%（Loop 口径）", run30.value);
const runMiss1 = E.habitStrengthRun(mkRun(30, [29]), "s1", "2026-01-30");
ok(runMiss1.value > 0.7 && runMiss1.value < run30.value, "漏一天只小幅下滑、绝不清零", runMiss1.value);
const runMiss3 = E.habitStrengthRun(mkRun(30, [27, 28, 29]), "s1", "2026-01-30");
ok(runMiss3.value > 0.6, "连漏 3 天仍保留大部分强度", runMiss3.value);

/* 隔天：非应做日既不加分也不扣分 —— 30 天只有 15 个应做日 */
const altStore = {
  habits: [{ id: "a1", name: "隔天", active: true, validFrom: "2026-01-01", schedType: "everyN", schedN: 2 }],
  habitLogs: { a1: {} }
};
for (let i = 0; i < 30; i += 2) altStore.habitLogs.a1[E.shiftDateDays("2026-01-01", i)] = true;
const runAlt = E.habitStrengthRun(altStore, "a1", "2026-01-30");
ok(runAlt.due === 15 && runAlt.done === 15, "隔天习惯 30 天只有 15 个应做日", runAlt);
ok(Math.abs(runAlt.value - (1 - Math.pow(18 / 19, 15))) < 1e-9, "隔天全勤：非应做日不参与强度计算", runAlt.value);

/* 每周 3 次：4 周打满 12 次，打满之后的日子不扣分 */
const wkStore = {
  habits: [{ id: "w1", name: "每周3次", active: true, validFrom: "2026-01-05", schedType: "weekly", schedN: 3 }],
  habitLogs: { w1: {} }
};
ok(E.weekStartOf("2026-01-05") === "2026-01-05", "2026-01-05 是周一（每周排程的起点对齐）", E.weekStartOf("2026-01-05"));
for (let wk = 0; wk < 4; wk++) for (let d = 0; d < 3; d++) wkStore.habitLogs.w1[E.shiftDateDays("2026-01-05", wk * 7 + d)] = true;
const runWk = E.habitStrengthRun(wkStore, "w1", E.shiftDateDays("2026-01-05", 27));
ok(runWk.due === 12 && runWk.done === 12, "每周 3 次 × 4 周 = 12 个应做日（打满后不再应做）", runWk);

/* 打卡率与热力图：分母只算应做格；非应做日不标 × */
ok(near(E.monthHabitRate(altStore, "2026-01"), 93.8), "隔天习惯 1 月：16 个应做格完成 15 个 → 93.8%", E.monthHabitRate(altStore, "2026-01"));
const hmAlt = E.monthHeatmap(altStore, "2026-01");
const offDay = hmAlt.find((c) => c.date === "2026-01-02");
ok(offDay.total === 0 && offDay.marks[0].off === true && offDay.marks[0].miss === false, "非应做日：不进分母、不标 ×、标 off", offDay.marks[0]);
const onDay = hmAlt.find((c) => c.date === "2026-01-03");
ok(onDay.total === 1 && onDay.marks[0].due === true, "应做日：进分母", onDay.marks[0]);

/* 月评分里的习惯分用强度分：1 月全勤 30 天 + 第 31 天漏做 → 强度 0.76 → 7.6 */
ok(near(E.habitScore(mkRun(30), "2026-01"), 7.6), "月评分习惯分量 = 当月强度分×10", E.habitScore(mkRun(30), "2026-01"));
ok(E.habitStrengthMonth(mkRun(30), "2026-01").habits.length === 1, "habitStrengthMonth 给出每个习惯的强度明细");

/* 今天还没过完：没打卡不算漏做（否则每天早上一睁眼强度分就掉） */
{
  const today = E.today();
  const from = E.shiftDateDays(today, -3);
  const pending = { habits: [{ id: "p1", name: "今天还没打", active: true, validFrom: from }], habitLogs: { p1: {} } };
  const run = E.habitStrengthRun(pending, "p1", today);
  ok(run.due === 3 && run.done === 0, "今天未打卡不算漏做：只算前 3 天（昨天及更早的漏做照算）", run);
  pending.habitLogs.p1[today] = true;
  const run2 = E.habitStrengthRun(pending, "p1", today);
  ok(run2.due === 4 && run2.done === 1 && run2.value > 0, "今天打卡后立即加分", run2);
}

/* ============ P2-D 共享排程引擎 domain.schedule（engine 委托层对照） ============ */
ok(!!SE && typeof SE.normalizeBaseSchedule === "function" && typeof SE.isBaseDue === "function" && typeof SE.baseScheduleLabel === "function",
  "ScheduleEngine 共享模块已挂载，核心函数齐全");

/* 日期基础工具：闰年 / 跨周跨年 / 周一起算 / 星期约定 */
ok(SE.isValidYmd("2024-02-29") === true && SE.isValidYmd("2026-02-29") === false && SE.isValidYmd("2026-13-01") === false, "共享 isValidYmd 闰年与非法月日");
ok(SE.daysBetween("2026-12-21", "2026-12-28") === 7 && SE.daysBetween("2026-12-31", "2027-01-01") === 1, "共享 daysBetween 跨周/跨年");
ok(SE.shiftDateDays("2026-12-31", 1) === "2027-01-01" && SE.shiftDateDays("2026-03-01", -1) === "2026-02-28", "共享 shiftDateDays 跨年/跨月");
ok(SE.weekStartOf("2026-12-21") === "2026-12-21" && SE.weekStartOf("2026-12-20") === "2026-12-14", "共享 weekStartOf 周一为一周起点（周日归上一周）");
ok(SE.weekdayMon1("2026-12-21") === 1 && SE.weekdayMon1("2026-12-20") === 7, "共享 weekdayMon1 周一=1…周日=7");
ok(SE.weekdayMon0("2026-12-21") === 0 && SE.weekdayMon0("2026-12-20") === 6, "共享 weekdayMon0 周一=0…周日=6");
ok(SE.weekdayName(3) === "周三" && SE.weekdayName(7) === "周日" && SE.weekdayName(0) === "", "共享 weekdayName 1..7 与越界空串");
ok(SE.daysInMonth(2024, 2) === 29 && SE.daysInMonth(2026, 2) === 28 && SE.isLeapYear(2000) === true && SE.isLeapYear(1900) === false, "共享 daysInMonth/isLeapYear");
ok(SE.weekdayLabel("2026-12-21") === "周一" && SE.weekdayLabel("bad") === "", "共享 weekdayLabel 中文星期与非法空串");
/* 非法输入语义差异：共享原语统一返回 ""；Engine 对外包装层保留旧行为（原样返回入参） */
ok(SE.shiftDateDays("bad", 1) === "" && SE.weekStartOf("bad") === "", "共享日期原语非法输入返回空串");
ok(E.shiftDateDays("bad", 1) === "bad" && E.weekStartOf("bad") === "bad", "Engine 日期包装层非法输入原样返回（旧行为不变）");
ok(E.daysBetween("2026-12-21", "2026-12-28") === 7 && E.weekdayLabel("2026-12-21") === "周一", "Engine 日期工具委托后结果不变");

/* 归一：Engine.habitSchedule 与共享 normalizeBaseSchedule 同输入同输出（limits 以 RULES 为准） */
const habitParity = [
  { schedType: "daily" },
  { schedType: "everyN", schedN: 2 },
  { schedType: "everyN", schedN: 3 },
  { schedType: "everyN", schedN: 1 },     // 习惯 everyN min=2
  { schedType: "everyN", schedN: 99 },    // 习惯 everyN max=30（与任务 365 不同，参数化保留）
  { schedType: "weekly", schedN: 3 },
  { schedType: "weekly", schedN: 9 },      // weekly max=7
  { schedType: "weekly", schedN: 0 },      // weekly min=1
  { schedType: "everyN" },                 // 缺省 → def=2
  { schedType: "weekly" },                 // 缺省 → 习惯 def=3（与任务 def=1 不同）
  { schedType: "unknown" },                // 未知类型回退默认 daily
  { schedule: { type: "everyN", n: 4 } }   // 旧字段 schedule.n 兜底
];
habitParity.forEach((h0, i) => {
  const h = Object.assign({ id: "hp" + i, name: "对照", active: true }, h0);
  const sc = E.habitSchedule(h);
  const types = R.HABIT_SCHEDULES || ["daily", "everyN", "weekly"];
  const def = R.HABIT_SCHEDULE_DEFAULT || { type: "daily", n: 1 };
  const raw = h.schedType || (h.schedule && h.schedule.type);
  const type = types.indexOf(raw) >= 0 ? raw : def.type;
  const rawN = h.schedN !== undefined ? h.schedN : (h.schedule && h.schedule.n);
  const shared = SE.normalizeBaseSchedule(type, rawN, R.HABIT_SCHEDULE_LIMITS || {}, def.type);
  ok(JSON.stringify(sc) === JSON.stringify(shared), "习惯归一与共享层一致 #" + i, { engine: sc, shared: shared });
  ok(E.scheduleLabel(h) === SE.baseScheduleLabel(sc), "习惯标签与共享层一致 #" + i, { engine: E.scheduleLabel(h), shared: SE.baseScheduleLabel(sc) });
});
/* 习惯与任务的 limits / 缺省差异被参数化保留（不得悄悄统一） */
ok(E.habitSchedule({ schedType: "everyN", schedN: 99 }).n === 30, "习惯 everyN 上限 30");
ok(E.habitSchedule({ schedType: "weekly" }).n === 3, "习惯 weekly 缺省 3");

/* 应做判定：Engine.isHabitDue 与共享 isBaseDue 同输入同输出（engine 包装层保留 from 闸门） */
const habitDueParity = [
  { h: { schedType: "daily" }, ymd: "2026-12-21", from: "2026-12-01", logs: {} },
  { h: { schedType: "everyN", schedN: 2 }, ymd: "2026-12-21", from: "2026-12-19", logs: {} },  // diff=2 应做
  { h: { schedType: "everyN", schedN: 2 }, ymd: "2026-12-20", from: "2026-12-19", logs: {} },  // diff=1 不应做
  { h: { schedType: "everyN", schedN: 3 }, ymd: "2026-12-24", from: "2026-12-21", logs: {} },  // diff=3 应做
  { h: { schedType: "everyN", schedN: 3 }, ymd: "2026-12-23", from: "2026-12-21", logs: {} },  // diff=2 不应做
  { h: { schedType: "weekly", schedN: 2 }, ymd: "2026-12-21", from: "2026-12-14", logs: {} }, // 周一 0 次 <2 应做
  { h: { schedType: "weekly", schedN: 2 }, ymd: "2026-12-23", from: "2026-12-14", logs: { "2026-12-21": true } }, // 1 次 <2 应做
  { h: { schedType: "weekly", schedN: 2 }, ymd: "2026-12-23", from: "2026-12-14", logs: { "2026-12-21": true, "2026-12-22": true } }, // 打满 2 不应做
  { h: { schedType: "weekly", schedN: 2 }, ymd: "2026-12-20", from: "2026-12-21", logs: {} }    // 起点之前不应做
];
habitDueParity.forEach((c, i) => {
  const sc = E.habitSchedule(c.h);
  const eDue = E.isHabitDue(c.h, c.ymd, c.logs, c.from);
  /* 复刻 engine.isHabitDue 的包装顺序：daily 直通；非 daily 先过 from 闸门，再委托共享判定 */
  let sDue;
  if (sc.type === "daily") sDue = SE.isBaseDue(sc, c.ymd, { logs: c.logs, isDoneVal: E.isDoneVal });
  else if (!c.from || c.ymd < c.from) sDue = false;
  else sDue = SE.isBaseDue(sc, c.ymd, { from: c.from, logs: c.logs, isDoneVal: E.isDoneVal });
  ok(eDue === sDue, "习惯应做判定与共享层一致 #" + i, { engine: eDue, shared: sDue });
});
/* 共享标签文案逐字对齐 */
ok(SE.baseScheduleLabel({ type: "daily", n: 1 }) === "每天", "共享标签 daily=每天");
ok(SE.baseScheduleLabel({ type: "everyN", n: 2 }) === "隔天", "共享标签 everyN2=隔天");
ok(SE.baseScheduleLabel({ type: "everyN", n: 3 }) === "每 3 天", "共享标签 everyN3=每 3 天");
ok(SE.baseScheduleLabel({ type: "weekly", n: 3 }) === "每周 3 次", "共享标签 weekly3=每周 3 次");

/* ================= BUG-5：settings.weights 部分键时月评分不得 NaN（逐键回退默认） ================= */
ok(JSON.stringify(E.weightsOf({})) === JSON.stringify({ week: 60, goal: 20, habit: 20 }), "无 settings → 默认 60/20/20");
ok(JSON.stringify(E.weightsOf({ settings: { weights: { week: 50 } } })) === JSON.stringify({ week: 50, goal: 20, habit: 20 }), "只存 week → goal/habit 回退 20");
ok(JSON.stringify(E.weightsOf({ settings: { weights: { week: 50, goal: 30, habit: 20 } } })) === JSON.stringify({ week: 50, goal: 30, habit: 20 }), "完整自定义权重原样保留");
ok(E.weightsOf({ settings: { weights: { week: "bad", goal: 30, habit: 20 } } }).week === 60, "非有限 week 回退默认 60");
/* 部分权重 + 当月有周评分：修前 w.goal=undefined → 加权和 NaN；修后按 50/20/20 算得 4.0 */
const partialWStore = {
  habits: [], habitLogs: {}, goals: {},
  weekScores: { "2026-W50": { 健康: 8, 学习工作: 8, 情绪: 8, 社交: 8, 财务: 8 } },
  weekSummaries: {}, transactions: [], budgets: {},
  settings: { weights: { week: 50 } }
};
const partialScore = E.monthScore(partialWStore, "2026-12");
ok(Number.isFinite(partialScore), "部分权重月评分仍为有限数（修前 NaN）", partialScore);
ok(partialScore === 4.0, "部分权重按 50/20/20 加权 = 4.0", partialScore);

/* ================= 决策1：monthDueParts 整月口径 vs habitRateParts 按今天截断 ================= */
{
  /* 固定「今天」为 2026-02-15：每日习惯只在 1~15 号打卡。
   * 整月（truncateToday=false）扫满 28 天：16~28 号是未来日但结算口径不截断，故 due=28、done=15、full=false；
   * 打卡率（truncateToday=true）只到今天：due=15、done=15、full=true。 */
  const realToday = E.today;
  E.today = () => "2026-02-15";
  const store = { habits: [{ id: "hc", name: "每日", active: true }], habitLogs: { hc: {} } };
  for (let d = 1; d <= 15; d++) store.habitLogs.hc["2026-02-" + String(d).padStart(2, "0")] = true;
  const whole = E.monthDueParts(store, "2026-02", false);
  const truncated = E.monthDueParts(store, "2026-02", true);
  ok(whole.due === 28 && whole.done === 15 && whole.full === false,
    "monthDueParts 整月不截断：28 应做 / 15 完成 / 不全勤", whole);
  ok(truncated.due === 15 && truncated.done === 15 && truncated.full === true,
    "monthDueParts 按今天截断：15 应做全完成 → full", truncated);
  /* habitRateParts 仍保留「按今天截断」行为（进行中的当月打卡率），返回 {done,total,rate} */
  const rateParts = E.habitRateParts(store, "2026-02");
  ok(rateParts.total === 15 && rateParts.done === 15 && rateParts.rate === 100,
    "habitRateParts 委托截断口径：15/15=100%", rateParts);
  E.today = realToday;

  /* 非法月份 / 无习惯：零值且 full=false（不得抛错） */
  ok(E.monthDueParts({ habits: [], habitLogs: {} }, "bad", false).due === 0, "monthDueParts 非法 ym 返回零值");
  ok(E.monthDueParts({ habits: [], habitLogs: {} }, "2026-02", false).full === false, "monthDueParts 无习惯 full=false");

  /* everyN 非应做日不计入：把所有应做日（隔天）打卡后 full=true，02-02 这类非应做日缺卡不影响 */
  const enStore = { habits: [{ id: "he", name: "隔天", active: true, schedType: "everyN", schedN: 2, validFrom: "2026-02-01" }], habitLogs: { he: {} } };
  const enH = enStore.habits[0];
  const enCtx = E.habitCtx(enStore);
  const enFrom = E.habitFrom(enH, enCtx);
  for (let d = 1; d <= 28; d++) {
    const ds = "2026-02-" + String(d).padStart(2, "0");
    if (E.isHabitDue(enH, ds, enStore.habitLogs.he, enFrom)) enStore.habitLogs.he[ds] = true;
  }
  const enParts = E.monthDueParts(enStore, "2026-02", false);
  ok(enParts.full === true && enParts.due === Object.keys(enStore.habitLogs.he).length && !("2026-02-02" in enStore.habitLogs.he),
    "monthDueParts everyN：非应做日（02-02）缺卡仍全勤", enParts);
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

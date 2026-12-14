/* engine.test.js — node 版 engine 断言（与 test.html 同一套用例）
 * 运行：node engine.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/engine.js");

const E = global.Engine, R = global.RULES;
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
ok(near(E.habitScore(s, "2026-08"), 10.0), "习惯培养度 全打 -> 10", E.habitScore(s, "2026-08"));
ok(near(E.monthWeekAvg(s, "2026-08"), 7.0), "周评分平均 -> 7.0", E.monthWeekAvg(s, "2026-08"));
ok(near(E.monthScore(s, "2026-08"), 7.3), "月评分 7.0*0.6+5.3*0.2+10*0.2 -> 7.3", E.monthScore(s, "2026-08"));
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

/* ---- 习惯三态：启用 / 停用 / 归档 ---- */
const HAB = {
  habits: [
    { id: "a", name: "启用中", group: "健康", active: true, archived: false },
    { id: "b", name: "已停用", group: "健康", active: false, archived: false },
    { id: "c", name: "已归档", group: "学习", active: false, archived: true }
  ],
  habitLogs: {}, weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const bk = Engine.habitBuckets(HAB);
ok(bk.active.length === 1 && bk.active[0].id === "a", "三分：启用 1 个", bk.active.map((h) => h.id));
ok(bk.idle.length === 1 && bk.idle[0].id === "b", "三分：停用 1 个", bk.idle.map((h) => h.id));
ok(bk.archived.length === 1 && bk.archived[0].id === "c", "三分：归档 1 个", bk.archived.map((h) => h.id));
ok(Engine.habitBuckets(null).active.length === 0, "三分：null 安全");
ok(Engine.habitBuckets({}).archived.length === 0, "三分：空 store 安全");

/* 归档不进统计，停用仍进统计（否则上月热力图会空白） */
ok(Engine.statHabits(HAB).length === 2, "参与统计 = 非归档（启用 + 停用）", Engine.statHabits(HAB).map((h) => h.id));
ok(Engine.activeHabitCount(HAB) === 1, "占名额的仍只有启用态");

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

/* setHabitArchived：纯函数 + 归档顺手置 active=false + 恢复成停用态 */
const before = JSON.stringify(HAB.habits);
const arc = Engine.setHabitArchived(HAB, "a", true);
ok(arc.find((h) => h.id === "a").archived === true, "归档标记写入");
ok(arc.find((h) => h.id === "a").active === false, "归档顺手取消启用");
const back = Engine.setHabitArchived(arc, "a", false);
ok(back.find((h) => h.id === "a").archived === false, "恢复清除归档标记");
ok(back.find((h) => h.id === "a").active === false, "恢复后是停用态（需手动启用）");
ok(JSON.stringify(HAB.habits) === before, "多轮转换后原数组未被改动（纯函数）");

/* 归档后不进热力图，停用仍进 */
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
ok(sep01 && sep01.done === 1, "热力图只统计非归档习惯（9-01 完成数=1）", sep01 && sep01.done);
ok(Engine.habitScore(storeWithLogs, "2026-09") > 0, "习惯分仍按非归档习惯计算");
const idleStore = {
  habits: [{ id: "k1", name: "停用习惯", active: false, archived: false }],
  habitLogs: { k1: { "2026-09-01": true, "2026-09-02": true } },
  weekScores: {}, goals: {}, budgets: {}, transactions: []
};
const hm2 = Engine.monthHeatmap(idleStore, "2026-09");
ok(hm2.find((c) => c.date === "2026-09-01").done === 1, "停用的习惯仍计入历史热力图（不因停用而空白）");

/* 累计完成天数（停用区 / 归档区展示用） */
ok(Engine.habitDoneDays(storeWithLogs, "k2") === 2, "归档习惯的打卡记录仍在库里（2 天）", Engine.habitDoneDays(storeWithLogs, "k2"));
ok(Engine.habitDoneDays(storeWithLogs, "不存在") === 0, "未知习惯返回 0");
ok(Engine.habitDoneDays({ habitLogs: { x: { a: "miss", b: true, c: "done" } } }, "x") === 2, "miss 不计入完成天数");

/* ============ 习惯「存在期」口径（导入历史数据用） ============
 * 启用中的习惯始终在场（漏打卡 = miss）；
 * 停用/归档的习惯只在「首次打卡 ~ 末次打卡」区间内参与统计，
 * 免得 2023 年导入的历史习惯把 2026 年每个月的分母撑大。 */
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
ok(Engine.habitsOn(RANGED, "2026-10-01").length === 1, "2026-10-01：只有启用中的习惯在场（历史习惯已退出）",
  Engine.habitsOn(RANGED, "2026-10-01").map((h) => h.id));
ok(Engine.habitsOn(RANGED, "2024-05-01").every((h) => h.id !== "arc"), "归档习惯任何一天都不在场");

/* 关键回归：历史习惯不能拖累它「存在期之外」的月份。
 * 用固定月份断言，避免依赖「今天是几号」。 */
const scoreApr = Engine.habitScore(RANGED, "2024-04");
const scoreIfAllCounted = Engine.r1((2 / (30 * 3)) * 10);  /* 若历史+归档也占满 30 天 × 3 个名额 */
ok(scoreApr > scoreIfAllCounted, "历史习惯不拖累其存在期之外的月份", { 实际: scoreApr, 若全计入: scoreIfAllCounted });
ok(scoreApr === 6.7, "存在期内的完成率 = 2 完成 / 3 个名额", scoreApr);
/* 启用中的习惯不会往前无限延伸：2024-04 只有历史习惯在场 */
ok(Engine.habitsOn(RANGED, "2024-04-01").map((h) => h.id).join() === "old",
  "启用中的习惯不从过去算起（否则历史热力图会全是红叉）",
  Engine.habitsOn(RANGED, "2024-04-01").map((h) => h.id));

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
ok(yh2024.stats.habits === 1, "2024 年出现过的习惯数（归档不计）", yh2024.stats.habits);
ok(yh2024.stats.totalDone === 2, "2024 年总完成数（miss 不算）", yh2024.stats.totalDone);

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

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

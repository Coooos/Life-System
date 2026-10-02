/* engine.test.js — node 版 engine 断言（与 test.html 同一套用例）
 * 运行：node engine.test.js
 */
"use strict";
global.window = global;
require("../js/rules-config.js");
require("../js/engine.js");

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
ok(near(E.goalScore(s, "2026-08"), 6.7), "目标完成度 2/3 -> 6.7", E.goalScore(s, "2026-08"));
ok(near(E.habitScore(s, "2026-08"), 10.0), "习惯培养度 全打 -> 10", E.habitScore(s, "2026-08"));
ok(near(E.monthWeekAvg(s, "2026-08"), 7.0), "周评分平均 -> 7.0", E.monthWeekAvg(s, "2026-08"));
ok(near(E.monthScore(s, "2026-08"), 7.5), "月评分 7.0*0.6+6.7*0.2+10*0.2 -> 7.5", E.monthScore(s, "2026-08"));
ok(E.weekAvgScore(s, Object.keys(weeks)[0]) === 7.0, "单周均值 7.0");
ok(E.weekAvgScore({ weekScores: {} }, "2026-W01") === null, "无数据周 -> null");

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

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

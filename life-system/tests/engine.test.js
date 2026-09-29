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
for (let i = 0; i < 3; i++) c.habits.push({ id: "h" + i, active: true });
ok(E.activeHabitCount(c) === 3 && !E.canAddHabit(c), "第 4 个习惯被拦截");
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

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

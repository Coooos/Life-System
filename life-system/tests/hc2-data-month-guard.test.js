/* hc2-data-month-guard.test.js — 体检第二轮线索1：非法月份串安全守卫
 * 修前：E.parseMonth('2026-13') 真值（m=13 溢出），Dash.month 产出 weekday=NaN、
 *       days=31、isFuture=true；'2026-00' 在 Dash.weekdayStats 因 NaN 索引抛 TypeError。
 * 修后：parseMonth 根因拦截 1–12；Dash.month 入口返回与正常月同形的空结构。
 * 运行：node tests/hc2-data-month-guard.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
const E = require("../js/domain/engine.js");
require("../js/domain/tasks.js");
const D = require("../js/domain/dashboard.js");
const R = require("../js/domain/report.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 深度扫描 NaN / Infinity（对象/数组），返回路径列表 */
function badNums(v, p, out) {
  if (v === null || v === undefined) return;
  if (typeof v === "number") { if (!Number.isFinite(v)) out.push(p + "=" + v); return; }
  if (typeof v === "string" || typeof v === "function" || typeof v === "boolean") return;
  if (Array.isArray(v)) { v.forEach((x, i) => badNums(x, p + "[" + i + "]", out)); return; }
  if (typeof v === "object") Object.keys(v).forEach((k) => badNums(v[k], p + "." + k, out));
}
function noBadNum(v) { const out = []; badNums(v, "$", out); return out; }

const store = {
  habits: [{ id: "h1", name: "每日阅读", active: true, schedType: "daily", validFrom: "2026-01-01" }],
  habitLogs: { h1: { "2026-12-22": true } },
  goals: { "2026-12": [{ id: "g1", text: "目标", status: "done" }] },
  pointLogs: [{ id: "p1", date: "2026-12-22", kind: "earn", source: "checkin", points: 1, ref: "h1@2026-12-22" }],
  settings: { weights: { week: 50, goal: 20, habit: 30 } },
  weekScores: {}, tasks: [], taskLogs: {}
};
const TODAY = "2026-12-22";
const BAD_YMS = ["2026-13", "2026-00", "2026-1", "2026-123", "bad", "", null, undefined];

/* ---------- 1. parseMonth 根因校验 ---------- */
ok(E.parseMonth("2026-12") && E.parseMonth("2026-12").m === 12, "合法月份 2026-12 正常解析");
ok(E.parseMonth("2026-01") && E.parseMonth("2026-01").m === 1, "合法月份 2026-01 正常解析");
ok(E.parseMonth("2026-13") === null, "2026-13（13 月）→ null");
ok(E.parseMonth("2026-00") === null, "2026-00（0 月）→ null");
ok(E.parseMonth("2026-1") === null, "单位数月 2026-1（正则要求两位）→ null");
ok(E.parseMonth("bad") === null && E.parseMonth("") === null && E.parseMonth(null) === null && E.parseMonth(undefined) === null,
  "乱码 / 空 / null / undefined → null");

/* ---------- 2. 非法月份 Dash.month 不抛、无 NaN、同形空结构 ---------- */
const validMonth = D.month(store, "2026-12", TODAY);
const topKeys = Object.keys(validMonth).sort();
const goalKeys = Object.keys(validMonth.goals).sort();
const habitKeys = Object.keys(validMonth.habits).sort();
const scoreKeys = Object.keys(validMonth.score).sort();
const taskKeys = Object.keys(validMonth.tasks).sort();

for (const ym of BAD_YMS) {
  let m, threw = null;
  try { m = D.month(store, ym, TODAY); } catch (e) { threw = e.message; }
  ok(!threw, "Dash.month(" + JSON.stringify(ym) + ") 不抛异常", threw);
  if (!m) continue;
  const bad = noBadNum(m);
  ok(bad.length === 0, "Dash.month(" + JSON.stringify(ym) + ") 无 NaN/Infinity", bad.slice(0, 5));
  ok(Object.keys(m).sort().join(",") === topKeys.join(","), "Dash.month(" + JSON.stringify(ym) + ") 顶层键与正常月一致");
  ok(Object.keys(m.goals).sort().join(",") === goalKeys.join(","), "goals 子键一致");
  ok(Object.keys(m.habits).sort().join(",") === habitKeys.join(","), "habits 子键一致");
  ok(Object.keys(m.score).sort().join(",") === scoreKeys.join(","), "score 子键一致");
  ok(Object.keys(m.tasks).sort().join(",") === taskKeys.join(","), "tasks 子键一致");
  ok(m.days === 0 && m.elapsed === 0 && m.isCurrent === false && m.isFuture === false,
    "非法月 days/elapsed=0 且不误判 current/future", { days: m.days, isCurrent: m.isCurrent, isFuture: m.isFuture });
  ok(Array.isArray(m.habits.daily) && m.habits.daily.length === 0, "habits.daily 为空数组");
  ok(Array.isArray(m.weekday) && m.weekday.length === 7 && m.weekday.every((w) => Number.isFinite(w.pct)),
    "weekday 仍为 7 行且 pct 有限");
  ok(Array.isArray(m.pointsTrend) && m.pointsTrend.length === 0, "pointsTrend 为空数组（不产生假月份柱）");
  ok(m.tasks.counts.done === 0 && m.tasks.counts.skipped === 0 && m.tasks.counts.moved === 0 && m.tasks.counts.missed === 0,
    "tasks.counts 四项归零");
  ok(m.score.total === 0 && m.score.manual === null && m.score.week === null &&
    m.score.goal === 0 && m.score.habit === 0, "score 空值类型正确（total/goal/habit=0，manual/week=null）");
  ok(m.score.weights && [m.score.weights.week, m.score.weights.goal, m.score.weights.habit].every(Number.isFinite),
    "score.weights 仍按 store 实算（UI 权重行不缺）");
  ok(typeof m.streak.current === "number", "streak.current 仍为数字（与月份无关）");
  ok(m.goals.rate === null && Array.isArray(m.goals.rows) && m.goals.rows.length === 0, "goals 空结构");
  ok(m.habits.rate === null && m.habits.strength === 0 && Array.isArray(m.habits.strengthRows), "habits 空结构");
}

/* ---------- 3. Dash.habitDaily 非法月早退 ---------- */
ok(Array.isArray(D.habitDaily(store, "2026-13", TODAY)) && D.habitDaily(store, "2026-13", TODAY).length === 0,
  "habitDaily('2026-13') = []");
ok(D.habitDaily(store, "2026-12", TODAY).length === 31, "habitDaily('2026-12') 仍为 31 天（合法月零影响）");

/* ---------- 4. Engine 各月份入口对非法串安全 ---------- */
for (const ym of ["2026-13", "2026-00", "bad", ""]) {
  const cases = [
    ["monthScore", E.monthScore(store, ym)],
    ["monthHabitRate", E.monthHabitRate(store, ym)],
    ["monthHabitRateRaw", E.monthHabitRateRaw(store, ym)],
    ["monthWeekAvg", E.monthWeekAvg(store, ym)],
    ["financeStats", E.financeStats(store, ym)],
    ["habitStrengthMonth", E.habitStrengthMonth(store, ym, TODAY)],
    ["monthHeatmap", E.monthHeatmap(store, ym)]
  ];
  for (const [fn, r] of cases) {
    const bad = noBadNum(r);
    ok(bad.length === 0, "E." + fn + "(" + JSON.stringify(ym) + ") 无 NaN/Infinity", bad.slice(0, 3));
  }
  ok(E.shiftMonth(ym, 1) === ym, "shiftMonth(" + JSON.stringify(ym) + ",1) 原样返回（不滚动到相邻月）", E.shiftMonth(ym, 1));
}
ok(E.monthHabitRate(store, "2026-13") === 0, "非法月打卡率 = 0（非 NaN）");
ok(E.financeStats(store, "2026-13").bal === 0, "非法月财务统计归零");

/* ---------- 5. 合法月零影响（防过度守卫） ---------- */
const dec = D.month(store, "2026-12", TODAY);
ok(dec.days === 31 && dec.elapsed === 22 && dec.isCurrent === true && dec.isFuture === false,
  "当前月 2026-12：days=31/elapsed=22/isCurrent", { days: dec.days, elapsed: dec.elapsed });
ok(dec.habits.daily.length === 31, "合法月 daily 31 行");
ok(dec.score.weights.week === 50 && dec.score.weights.goal === 20 && dec.score.weights.habit === 30,
  "合法月权重逐键读取正常");
const future = D.month(store, "2027-01", TODAY);
ok(future.days === 31 && future.isFuture === true && future.isCurrent === false, "未来月 2027-01 仍正常识别 isFuture");
ok(typeof R.build(store, "2026-12") === "string" && R.build(store, "2026-12").length > 50, "Report.build 合法月正常出报告");
ok(R.build(store, "2026-13") === null && R.build(store, "2026-00") === null, "Report.build 非法月仍返回 null");

/* ---------- 6. emptyMonth 可独立调用且与 month 非法路径一致 ---------- */
const em = D.emptyMonth(store, "2026-13", TODAY);
ok(em.ym === "2026-13" && em.days === 0 && em.pointsTrend.length === 0, "Dash.emptyMonth 可独立调用");
/* 空 store 的非法月结构应被判空；有活跃习惯时 activeCount 如实保留（与正常月一致），不强行归零 */
ok(D.isEmpty(D.emptyMonth({}, "2026-13", TODAY)) === true, "空 store 非法月被 Dash.isEmpty 判为空态");
ok(em.habits.activeCount === 1, "非法月 activeCount 仍按 store 实算（不丢字段语义）", em.habits.activeCount);

/* 线索7：Dash.weekdayStats 对脏 weekday（NaN/越界/字符串）不抛、不产 NaN，合法行照常归桶 */
let wsThrew = false, ws;
try {
  ws = D.weekdayStats([
    { weekday: NaN, done: 1, total: 1, isFuture: false },
    { weekday: "x", done: 1, total: 1, isFuture: false },
    { weekday: null, done: 1, total: 1, isFuture: false },
    { weekday: 2, done: 2, total: 3, isFuture: false }, // JS getDay 周二=2 → 桶下标 1
    { weekday: 2, done: 0, total: 1, isFuture: true },  // 未来行跳过
    { weekday: 0, done: 1, total: 1, isFuture: false } // 周日=0 → 桶下标 6
  ]);
} catch (e) { wsThrew = true; }
ok(wsThrew === false, "weekdayStats 脏 weekday 不抛 TypeError");
ok(Array.isArray(ws) && ws.length === 7, "weekdayStats 仍返回 7 个桶");
const tue = ws[1]; // 周一=0，周二=1
ok(tue.done === 2 && tue.total === 3 && tue.days === 1, "合法周二行归桶且未来行跳过", tue);
ok(ws[6].done === 1 && ws[6].days === 1, "周日行归入桶 6", ws[6]);
ok(ws.every((a) => Number.isFinite(a.done) && Number.isFinite(a.total) && (a.rate === null || Number.isFinite(a.rate))), "weekdayStats 无 NaN");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

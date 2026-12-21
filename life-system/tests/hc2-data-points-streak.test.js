/* hc2-data-points-streak.test.js — 体检第二轮线索5c/7：streakAwards 边界 + live×rebuild 自洽
 * 1) NaN/Infinity/负数 streak 不得穿透 `streak < k` 误发三档；
 * 2) 单习惯连续段：live streakAwards 发过的里程碑，rebuild 第2段按同 ref 幂等补算，不重复；
 * 3) 断档后两个连续段：live 两段各发，rebuild 不新增 streak 流水。
 * 注：「全局连续(calcStreak) vs rebuild 按习惯扫段」在多习惯时间重叠时口径不同
 *     （rebuild 会对重叠的两个习惯各发一次 streak7），属产品口径待确认，不在此断言。
 * 运行：node tests/hc2-data-points-streak.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/schedule-engine.js");
require("../js/domain/engine.js");
require("../js/domain/tasks.js");
require("../js/domain/points.js");
const P = global.Points, E = global.Engine;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 1. 非法 streak 入参守卫 */
for (const bad of [NaN, Infinity, -Infinity, -1, -100]) {
  const r = P.streakAwards([], bad, "2026-01-01");
  ok(r.added.length === 0 && r.logs.length === 0, "streak=" + String(bad) + " 不发奖且不改 logs", { added: r.added.length });
}
/* 正常入参不受影响 */
const ok7 = P.streakAwards([], 7, "2026-01-07");
ok(ok7.added.length === 1 && ok7.added[0].ref === "streak7@2026-01-07", "合法 streak=7 正常发 7 档");

/* 构造 rebuild 所需最小 store */
function mkStore(habits, habitLogs, pointLogs) {
  return {
    habits, habitLogs, pointLogs: pointLogs || [],
    settings: { weights: { week: 50, goal: 30, habit: 20 } },
    goals: {}, weekScores: {}, monthSummaries: {}, transactions: [], financeReviews: {},
    yearGoals: [], workouts: [], bodyMetrics: [], bodyChecks: [], tasks: [], taskLogs: {}
  };
}
function days(start, n) {
  const out = [];
  let d = start;
  for (let i = 0; i < n; i++) { out.push(d); d = E.shiftDateDays(d, 1); }
  return out;
}
const streakRefs = (logs) => logs.filter((l) => l.source === "streak").map((l) => l.ref).sort();

/* 2. S1 单习惯连续 31 天：live 发 7/30，rebuild 幂等不新增 */
{
  const h = [{ id: "h1", name: "A", active: true, schedType: "daily", validFrom: "2026-01-01" }];
  const ds = days("2026-01-01", 31);
  const hl = { h1: {} };
  ds.forEach((d) => (hl.h1[d] = true));
  let logs = [];
  ds.forEach((d, i) => { logs = P.streakAwards(logs, i + 1, d).logs; });
  const liveRefs = streakRefs(logs);
  ok(liveRefs.join(",") === "streak30@2026-01-30,streak7@2026-01-07", "S1 live 发 7/30 两档", liveRefs);

  const store = mkStore(h, hl, logs);
  const rb = P.rebuild(store, "2026-02-01");
  const rbStreakAdded = rb.added.filter((a) => a.source === "streak");
  ok(rbStreakAdded.length === 0, "S1 rebuild 不新增 streak 流水（同 ref 幂等）", rbStreakAdded.map((a) => a.ref));
  ok(streakRefs(rb.logs).join(",") === liveRefs.join(","), "S1 rebuild 后 streak refs 与 live 一致", streakRefs(rb.logs));

  /* rebuild 二次执行仍幂等 */
  const rb2 = P.rebuild(mkStore(h, hl, rb.logs), "2026-02-01");
  ok(rb2.added.filter((a) => a.source === "streak").length === 0, "S1 rebuild 二次执行仍无新增 streak");
}

/* 3. S2 断档后新连续段：1/1-1/10，gap，3/1-3/8；live 两段各发 streak7，rebuild 不重复 */
{
  const h = [{ id: "h1", name: "A", active: true, schedType: "daily", validFrom: "2026-01-01" }];
  const d1 = days("2026-01-01", 10);
  const d2 = days("2026-03-01", 8);
  const hl = { h1: {} };
  [...d1, ...d2].forEach((d) => (hl.h1[d] = true));
  let logs = [];
  let streak = 0, prev = null;
  [...d1, ...d2].forEach((d) => {
    streak = prev && E.daysBetween(prev, d) === 1 ? streak + 1 : 1;
    logs = P.streakAwards(logs, streak, d).logs;
    prev = d;
  });
  const liveRefs = streakRefs(logs);
  ok(liveRefs.length === 2 && liveRefs.includes("streak7@2026-01-07") && liveRefs.includes("streak7@2026-03-07"),
    "S2 断档两段各发一次 streak7", liveRefs);

  const rb = P.rebuild(mkStore(h, hl, logs), "2026-04-01");
  const rbStreakAdded = rb.added.filter((a) => a.source === "streak");
  ok(rbStreakAdded.length === 0, "S2 rebuild 对断档两段均不重复发", rbStreakAdded.map((a) => a.ref));
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

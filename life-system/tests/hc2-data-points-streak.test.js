/* hc2-data-points-streak.test.js — 体检第二轮线索5c/7：streakAwards 边界 + live×rebuild 自洽
 * 1) NaN/Infinity/负数 streak 不得穿透 `streak < k` 误发三档；
 * 2) 单习惯连续段：live streakAwards 发过的里程碑，rebuild 按同 ref 幂等补算，不重复；
 * 3) 断档后两个连续段：live 两段各发，rebuild 不新增 streak 流水。
 * 4) 决策4（已拍板）：连续统一为「全局连续」——任一在场习惯当天完成即算该天连续，
 *    rebuild 第2步改用 Points.streakPlan（不再按习惯分段扫段）。重叠双习惯只发 1 条 streak7；
 *    live（E.calcStreak + streakAwards）与 rebuild（streakPlan）在第 7 天产出同一组 ref。
 *    下面 S1/S2 是单习惯场景，旧「按习惯分段」与新「全局连续」结果一致，断言保持不变；
 *    多习惯重叠的差异由 §4~§6 专门覆盖。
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

/* ================= 4. 决策4：重叠双习惯 → 全局只发 1 条 streak7（旧按习惯分段会发两条） ================= */
{
  /* A 连续 7 天，B 只在中间 1 天打卡：全局打卡日仍是连续 7 天，只产 1 条 streak7@第7天 */
  const hA = { id: "hA", name: "A", active: true, schedType: "daily", validFrom: "2026-01-01" };
  const hB = { id: "hB", name: "B", active: true, schedType: "daily", validFrom: "2026-01-01" };
  const ds = days("2026-01-01", 7);
  const hl = { hA: {}, hB: {} };
  ds.forEach((d) => { hl.hA[d] = true; });
  hl.hB["2026-01-04"] = true;

  const plan = P.streakPlan({ habits: [hA, hB], habitLogs: hl }, "2026-01-07");
  const p7 = plan.filter((p) => p.k === 7);
  ok(p7.length === 1 && p7[0].ref === "streak7@2026-01-07",
    "重叠双习惯（B 仅中间一天）streakPlan 只产 1 条 streak7@2026-01-07", plan.map((p) => p.ref));

  const store = mkStore([hA, hB], hl, []);
  const rb = P.rebuild(store, "2026-01-08");
  const s7 = rb.logs.filter((l) => l.source === "streak" && l.ref === "streak7@2026-01-07");
  ok(s7.length === 1, "重叠双习惯 rebuild 只发 1 条 streak7（不按习惯重复）", s7.length);

  const rb2 = P.rebuild(mkStore([hA, hB], hl, rb.logs), "2026-01-08");
  ok(rb2.added.filter((a) => a.source === "streak").length === 0, "重叠双习惯 rebuild 二次执行无新增 streak");

  /* 强回归：A、B 完全重叠各 7 天，旧实现会对两个习惯各发一条，全局口径仍只一条 */
  const hlBoth = { hA: {}, hB: {} };
  ds.forEach((d) => { hlBoth.hA[d] = true; hlBoth.hB[d] = true; });
  const planBoth = P.streakPlan({ habits: [hA, hB], habitLogs: hlBoth }, "2026-01-07");
  ok(planBoth.filter((p) => p.k === 7).length === 1,
    "双习惯完全重叠 7 天：streakPlan 仍只 1 条 streak7", planBoth.map((p) => p.ref));
  const rbBoth = P.rebuild(mkStore([hA, hB], hlBoth, []), "2026-01-08");
  ok(rbBoth.logs.filter((l) => l.source === "streak" && l.ref === "streak7@2026-01-07").length === 1,
    "双习惯完全重叠 7 天：rebuild 仍只 1 条 streak7");
}

/* ================= 5. 决策4：live（calcStreak + streakAwards）× rebuild（streakPlan）第 7 天对照 ================= */
{
  const today = E.today();
  const start = E.shiftDateDays(today, -6); // 含今天共 7 天
  const h = [{ id: "hL", name: "L", active: true, schedType: "daily", validFrom: start }];
  const ds = days(start, 7);
  const hl = { hL: {} };
  ds.forEach((d) => { hl.hL[d] = true; });
  const store = mkStore(h, hl, []);

  const liveStreak = E.calcStreak(store);
  ok(liveStreak === 7, "对照：今天打卡，E.calcStreak=7", liveStreak);

  const live = P.streakAwards([], liveStreak, today);
  const liveRefs = live.logs.filter((l) => l.source === "streak").map((l) => l.ref).sort();
  const plan = P.streakPlan(store, today);
  const planRefs = plan.map((p) => p.ref).sort();
  ok(JSON.stringify(liveRefs) === JSON.stringify(planRefs),
    "第7天 live streakAwards 与 streakPlan 的 ref 集合一致", { liveRefs, planRefs });
  ok(liveRefs.length === 1 && liveRefs[0] === "streak7@" + today,
    "对照：两边都是 streak7@今天", liveRefs);

  /* rebuild 与 live 同 ref：rebuild 产出的 streak 流水 ref 也落在同一组 */
  const rb = P.rebuild(store, today);
  const rbRefs = rb.logs.filter((l) => l.source === "streak").map((l) => l.ref).sort();
  ok(JSON.stringify(rbRefs) === JSON.stringify(planRefs),
    "第7天 rebuild 与 streakPlan 的 ref 集合一致", { rbRefs, planRefs });
}

/* ================= 6. 决策4：断档两段各到 7 天 → 两个不同日期 ref；rebuild 二次幂等 ================= */
{
  const h = [{ id: "hD", name: "D", active: true, schedType: "daily", validFrom: "2026-01-01" }];
  const d1 = days("2026-01-01", 7);
  const d2 = days("2026-03-01", 7);
  const hl = { hD: {} };
  d1.concat(d2).forEach((d) => { hl.hD[d] = true; });

  const plan = P.streakPlan({ habits: h, habitLogs: hl }, "2026-03-07");
  const refs = plan.map((p) => p.ref).sort();
  ok(refs.length === 2 && refs.indexOf("streak7@2026-01-07") >= 0 && refs.indexOf("streak7@2026-03-07") >= 0,
    "断档两段各产 streak7（新段用达标当天日期 ref）", refs);

  const store = mkStore(h, hl, []);
  const rb = P.rebuild(store, "2026-03-08");
  const rbRefs = streakRefs(rb.logs);
  ok(rbRefs.indexOf("streak7@2026-01-07") >= 0 && rbRefs.indexOf("streak7@2026-03-07") >= 0,
    "rebuild 产出两段 streak7", rbRefs);

  const rb2 = P.rebuild(mkStore(h, hl, rb.logs), "2026-03-08");
  ok(rb2.added.filter((a) => a.source === "streak").length === 0, "断档两段 rebuild 二次执行无新增 streak");
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

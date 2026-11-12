/* dashboard.test.js — 月度仪表盘纯函数测试
 * 运行：node tests/dashboard.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
const E = require("../js/domain/engine.js");
const D = require("../js/domain/dashboard.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function approx(a, b) { return Math.abs(a - b) < 1e-6; }

/* ---- 构造工具 ---- */
function mkLogs(ymdList) { const o = {}; ymdList.forEach((d) => (o[d] = true)); return o; }
function pt(id, date, kind, points) { return { id, date, kind, points, source: "x", ref: id, note: "" }; }

/* ============ 1. 历史月整月聚合（口径可精确预测） ============ */
{
  const today = "2026-09-05";
  const store = {
    habits: [{ id: "h1", name: "阅读", active: true }, { id: "h2", name: "跑步", active: true }],
    habitLogs: {
      h1: mkLogs(["2026-08-01", "2026-08-02", "2026-08-03"]),
      h2: mkLogs(["2026-08-02", "2026-08-03"])
    },
    goals: {
      "2026-08": [
        { id: "g1", text: "目标1", prio: "高", status: "done" },
        { id: "g2", text: "目标2", prio: "中", status: "done" },
        { id: "g3", text: "目标3", prio: "低", status: "partial" }
      ]
    },
    pointLogs: [
      pt("p1", "2026-08-02", "earn", 20),
      pt("p2", "2026-08-20", "earn", 10),
      pt("p3", "2026-08-21", "spend", 10),
      pt("p4", "2026-07-15", "earn", 50)
    ],
    settings: {}, weekScores: {}
  };
  const m = D.month(store, "2026-08", today);

  ok(m.elapsed === 31 && m.isCurrent === false && m.isFuture === false, "历史月 elapsed=整月 31 天", m.elapsed);

  /* 目标 */
  ok(m.goals.total === 3 && m.goals.done === 2 && m.goals.partial === 1 && m.goals.pending === 0,
    "目标：2 完成 / 1 进行中 / 0 未开始", m.goals);
  ok(approx(m.goals.rate, 5 / 6) && approx(m.goals.score, 5.3), "目标完成率 5/6、完成度 5.3", m.goals);
  ok(m.goals.rows[0].id === "g3" && m.goals.rows[2].id === "g2", "目标行未完成在前、完成沉底");

  /* 习惯：2 习惯 × 31 天 = 62 格；完成 3+2=5 格 */
  ok(m.habits.doneSlots === 5 && m.habits.totalSlots === 62, "打卡格 5/62", { d: m.habits.doneSlots, t: m.habits.totalSlots });
  ok(approx(m.habits.rate, 5 / 62) && approx(m.habits.score, 0.8), "习惯打卡率与 0-10 分", m.habits);
  ok(m.habits.checkinDays === 3, "有打卡天数 = 3（8/1、8/2、8/3）", m.habits.checkinDays);
  ok(m.habits.fullDays === 2, "全勤天数 = 2（8/2、8/3 两个习惯都打）", m.habits.fullDays);
  ok(m.habits.bestStreak === 3, "本月最长连续 = 3", m.habits.bestStreak);

  /* 积分 */
  ok(m.points.earned === 30 && m.points.spent === 10 && m.points.net === 20,
    "当月获得 30 / 兑换 10 / 净得 20", m.points);
  ok(m.points.balance === 70, "全时余额 = 70（含 7 月 50）", m.points.balance);
  ok(m.points.earnN === 2 && m.points.spendN === 1, "积分笔数 2 获得 / 1 兑换", m.points);

  /* 月评分构成（无周评分 → week=null；total = 目标*.2 + 习惯*.2） */
  ok(m.score.week === null, "无周评分时 week 为 null", m.score.week);
  ok(approx(m.score.goal, 5.3) && approx(m.score.habit, 0.8), "构成：目标 5.3 / 习惯 0.8", m.score);
  ok(approx(m.score.total, E.r1(5.3 * 0.2 + 0.8 * 0.2)), "月评分总分 = 1.2", m.score.total);

  /* 趋势：6 个月升序，末月 2026-08 */
  const tr = m.pointsTrend;
  ok(tr.length === 6 && tr[0].ym === "2026-03" && tr[5].ym === "2026-08", "近 6 月趋势升序、末月为本月", tr.map((x) => x.ym));
  ok(tr[4].earned === 50 && tr[5].earned === 30 && tr[5].spent === 10, "趋势各月积分不串月", tr.map((x) => x.ym + ":" + x.earned));
}

/* ============ 2. 当前月只统计到今天，未来天不计分母 ============ */
{
  const today = E.today();
  const ym = today.slice(0, 7);
  const day = +today.slice(8, 10);
  const store = {
    habits: [{ id: "h1", name: "阅读", active: true }],
    habitLogs: { h1: { [today]: true } },
    goals: {}, pointLogs: [], settings: {}, weekScores: {}
  };
  const m = D.month(store, ym, today);
  ok(m.isCurrent && m.elapsed === day, "当前月 elapsed=今天号", { elapsed: m.elapsed, day });
  ok(m.habits.totalSlots === day && m.habits.doneSlots === 1, "当前月应打卡格=习惯数×今天号，完成 1", m.habits);
  const futureDays = m.habits.daily.filter((d) => d.isFuture).length;
  ok(futureDays === m.days - day, "未来天被标记 isFuture 且不计入", { futureDays, left: m.days - day });
  ok(!!m.habits.daily.find((d) => d.isToday), "今天那格标 isToday");
}

/* ============ 3. 未来月：elapsed 0、无打卡率 ============ */
{
  const today = E.today();
  const future = E.shiftMonth(today, 1);
  const store = { habits: [{ id: "h1", active: true }], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {} };
  const m = D.month(store, future, today);
  ok(m.isFuture && m.elapsed === 0, "未来月 elapsed=0", m.elapsed);
  ok(m.habits.rate === null && m.habits.totalSlots === 0, "未来月打卡率为 null（不显示 0%）", m.habits.rate);
}

/* ============ 4. 无目标 / 无习惯 → null，不误显 0 ============ */
{
  const m = D.month({ habits: [], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {} }, "2026-08", "2026-09-05");
  ok(m.goals.rate === null, "无目标时完成率 null", m.goals.rate);
  ok(m.habits.rate === null && m.habits.count === 0, "无习惯时打卡率 null", m.habits.rate);
  ok(D.isEmpty(m) === true, "空月 isEmpty=true", D.isEmpty(m));
}

/* ============ 5. 归档不参与统计，停用仍算历史 ============ */
{
  const today = "2026-09-05";
  const store = {
    habits: [
      { id: "h1", name: "启用", active: true },
      { id: "h2", name: "停用", active: false },
      { id: "h3", name: "归档", active: true, archived: true }
    ],
    habitLogs: {
      h1: mkLogs(["2026-08-01"]),
      h2: mkLogs(["2026-08-01"]),
      h3: mkLogs(["2026-08-01", "2026-08-02"])
    },
    goals: {}, pointLogs: [], settings: {}, weekScores: {}
  };
  const m = D.month(store, "2026-08", today);
  ok(m.habits.count === 2, "参与统计=非归档 2 个（启用+停用，归档剔除）", m.habits.count);
  ok(m.habits.activeCount === 1, "启用习惯数=1（停用、归档不计）", m.habits.activeCount);
  ok(m.habits.totalSlots === 62, "应打卡格按非归档 2 个×31 天=62（归档 h3 不计）", m.habits.totalSlots);
  ok(m.habits.doneSlots === 2, "完成格=h1+h2 各 1=2（归档 h3 的打卡不计）", m.habits.doneSlots);
}

/* ============ 6. 全勤连续：跨整月不间断 best=31，断一天重新计 ============ */
{
  const today = "2026-09-05";
  const all = []; for (let d = 1; d <= 31; d++) all.push("2026-08-" + String(d).padStart(2, "0"));
  const store1 = { habits: [{ id: "h1", active: true }], habitLogs: { h1: mkLogs(all) }, goals: {}, pointLogs: [], settings: {}, weekScores: {} };
  const m1 = D.month(store1, "2026-08", today);
  ok(m1.habits.bestStreak === 31 && m1.habits.fullDays === 31 && approx(m1.habits.rate, 1), "整月全勤：连续 31、全勤 31、率 100%", m1.habits);

  const broken = all.filter((d) => d !== "2026-08-15");
  const store2 = { habits: [{ id: "h1", active: true }], habitLogs: { h1: mkLogs(broken) }, goals: {}, pointLogs: [], settings: {}, weekScores: {} };
  const m2 = D.month(store2, "2026-08", today);
  ok(m2.habits.bestStreak === 16, "断在 8/15：前段 14 天后段 16 天，最长 16", m2.habits.bestStreak);
  ok(m2.habits.fullDays === 30, "缺一天全勤天数 30", m2.habits.fullDays);
}

/* ============ 7. pointsByMonth / monthPoints 边界 ============ */
{
  const logs = [pt("a", "2026-08-31", "earn", 5), pt("b", "2026-09-01", "earn", 7)];
  ok(D.monthPoints(logs, "2026-08").earned === 5, "月末/月初不串月（8 月只算 5）", D.monthPoints(logs, "2026-08").earned);
  ok(D.monthPoints(null, "2026-08").earned === 0, "空 logs 不崩、返回 0");
  const t3 = D.pointsByMonth(logs, "2026-08", 3);
  ok(t3.length === 3 && t3[0].ym === "2026-06" && t3[2].ym === "2026-08", "pointsByMonth 跨月顺序正确", t3.map((x) => x.ym));
}

/* ============ 8. 当前连续是数字（全局口径，不随所选月变） ============ */
{
  const store = { habits: [{ id: "h1", active: true }], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {} };
  const a = D.month(store, "2026-08", "2026-09-05");
  const b = D.month(store, "2026-07", "2026-09-05");
  ok(typeof a.streak.current === "number" && a.streak.current === b.streak.current, "当前连续为数字且不随查看月份变化", a.streak.current);
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

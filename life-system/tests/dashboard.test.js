/* dashboard.test.js — 月度仪表盘纯函数测试
 * 运行：node tests/dashboard.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
const E = require("../js/domain/engine.js");
require("../js/domain/tasks.js"); // P1② dashboard 消费 Tasks.taskCompletionSummary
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

  /* 习惯：h1 8/1 起 31 格，h2 8/2 首次打卡起 30 格 = 61 GRID；完成 3+2=5 格
   * （「启用」习惯从首次打卡日起算，见 Engine.habitRanges） */
  ok(m.habits.doneSlots === 5 && m.habits.totalSlots === 61, "打卡格 5/61", { d: m.habits.doneSlots, t: m.habits.totalSlots });
  ok(approx(m.habits.rate, 5 / 61) && approx(m.habits.score, 0.8), "习惯打卡率与 0-10 分", m.habits);
  ok(m.habits.checkinDays === 3, "有打卡天数 = 3（8/1、8/2、8/3）", m.habits.checkinDays);
  ok(m.habits.fullDays === 3, "全勤天数 = 3（8/1 只有 h1 在场，1/1 也算全勤）", m.habits.fullDays);
  ok(m.habits.bestStreak === 3, "本月最长连续 = 3", m.habits.bestStreak);

  /* 积分 */
  ok(m.points.earned === 30 && m.points.spent === 10 && m.points.net === 20,
    "当月获得 30 / 兑换 10 / 净得 20", m.points);
  ok(m.points.balance === 70, "全时余额 = 70（含 7 月 50）", m.points.balance);
  ok(m.points.earnN === 2 && m.points.spendN === 1, "积分笔数 2 获得 / 1 兑换", m.points);

  /* 月评分构成（无周评分 → week=null；total = 目标*.2 + 习惯*.2） */
  ok(m.score.week === null, "无周评分时 week 为 null", m.score.week);
  ok(approx(m.score.goal, 5.3) && approx(m.score.habit, 0.3), "构成：目标 5.3 / 习惯 0.3（强度分）", m.score);
  ok(approx(m.score.total, E.r1(5.3 * 0.2 + 0.3 * 0.2)), "月评分总分 = 1.1", m.score.total);
  ok(m.habits.strength > 0 && m.habits.strength < 0.1 && m.habits.strengthRows.length === 2,
    "强度分单独给出（0~1）并带每个习惯的明细", m.habits.strength);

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
    /* validFrom = 月初：模拟「这个习惯本月一直存在」，避免被首次打卡日/今天截断分母 */
    habits: [{ id: "h1", name: "阅读", active: true, validFrom: ym + "-01" }],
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
  /* shiftMonth 只认 YYYY-MM 月份键（体检第二轮前这里误传完整日期，靠字符串比较侥幸通过） */
  const future = E.shiftMonth(today.slice(0, 7), 1);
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
      { id: "h1", name: "进行中", active: true },
      /* 旧停用（active:false, archived:false）按「存在期」收窄，显式给出整月区间，仍参与历史统计 */
      { id: "h2", name: "旧停用", active: false, validFrom: "2026-08-01", validTo: "2026-08-31" },
      /* 已归档（甚至带脏数据 active:true 也会被 archived 兜住）：只在 08-01~08-02 存在期内参与 */
      { id: "h3", name: "已归档", active: true, archived: true }
    ],
    habitLogs: {
      h1: mkLogs(["2026-08-01"]),
      h2: mkLogs(["2026-08-01"]),
      h3: mkLogs(["2026-08-01", "2026-08-02"])
    },
    goals: {}, pointLogs: [], settings: {}, weekScores: {}
  };
  const m = D.month(store, "2026-08", today);
  ok(m.habits.count === 3, "参与统计=当月在场过的 3 个（含已归档，按存在期）", m.habits.count);
  ok(m.habits.activeCount === 1, "进行中习惯数=1（归档不计入 active）", m.habits.activeCount);
  ok(m.habits.totalSlots === 64, "应打卡格=31+31+2=64（归档 h3 只在 08-01~02 存在期内计入）", m.habits.totalSlots);
  ok(m.habits.doneSlots === 4, "完成格=h1+h2 各 1 + 归档 h3 的 2 天=4（归档历史保留）", m.habits.doneSlots);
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

/* ============ 9. 五维周评分：只取有记录的周，缺维是 null 不是 0 ============ */
{
  const k1 = E.isoWeekKey(2026, 8, 10);
  const k2 = E.isoWeekKey(2026, 8, 17); // 故意不填 → 应被跳过
  const k3 = E.isoWeekKey(2026, 8, 24);
  const weekScores = {};
  weekScores[k1] = { 健康: 6, 学习工作: 8, 情绪: 5, 社交: 7, 财务: 4 };
  weekScores[k3] = { 健康: 8, 学习工作: 8, 情绪: 3 };
  const d = D.weekDims({ weekScores }, "2026-08", 4);

  ok(d.has === true && d.weeks.length === 2, "只保留有记录的 2 周（中间空周跳过）", d.weeks.map((x) => x.label));
  ok(d.rows.length === 5 && d.rows[0].name === "健康", "五行固定按 WEEK_DIMS 顺序", d.rows.map((r) => r.name));
  const heal = d.rows.find((r) => r.name === "健康");
  ok(heal.vals.length === 2 && heal.avg === 7, "健康 6/8 → 平均 7", heal);
  const fin = d.rows.find((r) => r.name === "财务");
  ok(fin.vals[1] === null && fin.avg === 4 && fin.filled === 1, "缺的维度是 null 不是 0，平均只按填过的算", fin);
  ok(D.weekDims({ weekScores: {} }, "2026-08", 4).has === false, "全空 has=false 不画空图");
  ok(D.weekDims({ weekScores: {} }, "bad", 4).has === false, "月份非法不崩，返回空矩阵");
  const custom = D.weekDims({ weekScores, settings: { weekDims: ["健康", "专注"] } }, "2026-08", 4);
  ok(custom.rows.length === 2 && custom.rows[0].name === "健康" && custom.rows[1].name === "专注", "雷达行按 settings.weekDims 排列", custom.rows.map((r) => r.name));
  ok(custom.rows[1].avg === null && custom.rows[1].filled === 0, "新维度无数据时留空，不画成 0", custom.rows[1]);
}

/* ============ 10. 星期节律：周一起始、未来天不计、并列不标峰谷 ============ */
{
  const daily = [
    { weekday: 1, done: 1, total: 1, isFuture: false }, // 周一
    { weekday: 1, done: 0, total: 1, isFuture: false }, // 周一
    { weekday: 6, done: 1, total: 2, isFuture: false }, // 周六
    { weekday: 0, done: 0, total: 1, isFuture: true }   // 周日（未来，不计）
  ];
  const w = D.weekdayStats(daily);
  ok(w.length === 7 && w[0].label === "周一" && w[6].label === "周日", "7 格且从周一开始", w.map((x) => x.label));
  ok(w[0].done === 1 && w[0].total === 2 && w[0].pct === 50, "周一 1/2 → 50%", w[0]);
  ok(w[5].pct === 50 && w[6].total === 0 && w[6].rate === null, "周六 50%；未来周日 total=0、率 null", { sat: w[5], sun: w[6] });
  ok(w[0].peak !== true && w[0].low !== true, "最高最低并列时不标峰谷", w[0]);

  const peakW = D.weekdayStats([
    { weekday: 2, done: 1, total: 1, isFuture: false }, // 周二 100%
    { weekday: 3, done: 0, total: 2, isFuture: false }  // 周三 0%
  ]);
  ok(peakW[1].peak === true && peakW[2].low === true, "有差距时标出最高（周二）与最低（周三）", { tue: peakW[1], wed: peakW[2] });
}

/* ============ 11. P1② 本月任务汇总与空态判定 ============ */
{
  const today = "2026-12-21";
  const store = {
    habits: [], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {},
    tasks: [
      { id: "d-s1", title: "单次完成", status: "done", completedAt: "2026-12-10T08:00:00" },
      { id: "d-s2", title: "单次未完成", status: "todo" },
      { id: "d-r", title: "周期任务", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true }
    ],
    taskLogs: { "d-r": { "2026-12-16": true, "2026-12-09": "skip" } }
  };
  const m = D.month(store, "2026-12", today);
  ok(!!m.tasks && m.tasks.from === "2026-12-01" && m.tasks.to === "2026-12-31" && m.tasks.asOf === today,
    "Dash.month 带 tasks 区间（月初~月末）与 asOf", m.tasks && { from: m.tasks.from, to: m.tasks.to, asOf: m.tasks.asOf });
  ok(m.tasks.counts.done === 2 && m.tasks.counts.skipped === 1 && m.tasks.counts.moved === 0 && m.tasks.counts.missed === 0,
    "任务计数：单次+周期 done=2、skip=1、moved/missed=0", m.tasks.counts);
  ok(m.tasks.done.some((x) => x.taskId === "d-s1" && x.recurring === false) &&
     m.tasks.done.some((x) => x.taskId === "d-r" && x.recurring === true),
    "done 含单次（recurring=false）与周期（recurring=true）");
  ok(!m.tasks.done.some((x) => x.taskId === "d-r" && x.date === "2026-12-09"), "skip 日不计入 done");
  ok(D.isEmpty(m) === false, "有任务统计时 isEmpty=false（即使习惯/目标/评分全 0）", D.isEmpty(m));

  const emptyStore = { habits: [], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {}, tasks: [], taskLogs: {} };
  const mEmpty = D.month(emptyStore, "2026-12", today);
  ok(D.isEmpty(mEmpty) === true, "无任务且无习惯/目标/评分 → 仍为空态", D.isEmpty(mEmpty));

  const skipStore = {
    habits: [], habitLogs: {}, goals: {}, pointLogs: [], settings: {}, weekScores: {},
    tasks: [{ id: "d-skip", title: "只跳过", status: "todo", schedType: "daily", dueDate: "2026-12-19", active: true }],
    taskLogs: { "d-skip": { "2026-12-20": "skip" } }
  };
  const mSkip = D.month(skipStore, "2026-12", today);
  ok(D.isEmpty(mSkip) === false, "仅有 skip 计数（done=0）时也非空态", mSkip.tasks.counts);
}

/* ============ 12. 习惯打卡率口径：非应做日补卡不得进分子（与 Engine.monthHabitRate 一致） ============ */
{
  /* everyN 每 2 天一次，锚点 2026-11-01：应做日为 11-01、03、…、29（共 15 格）。
   * 11-02 是非应做日，用户补卡 true（额外完成）；11-01、11-03 应做日完成。
   * 修前 Dash 把 11-02 的补卡也算进 doneSlots（3/15=20%），且周日节律可 >100%；
   * 修后分子只含应做格完成 = 2，与 Engine.monthHabitRate 同口径。 */
  const store = {
    habits: [{ id: "h1", name: "隔天练", active: true, schedType: "everyN", schedN: 2, validFrom: "2026-11-01" }],
    habitLogs: { h1: { "2026-11-01": true, "2026-11-02": true, "2026-11-03": true } },
    goals: {}, pointLogs: [], settings: {}, weekScores: {}
  };
  const ym = "2026-11";
  const m = D.month(store, ym, "2026-12-22");
  const engPct = E.monthHabitRate(store, ym);

  ok(m.habits.totalSlots === 15, "everyN 11 月应做格=15（奇数日）", m.habits.totalSlots);
  ok(m.habits.doneSlots === 2, "非应做日补卡不计入完成格：doneSlots=2（修前为 3）", m.habits.doneSlots);
  ok(approx(m.habits.rate, 2 / 15), "Dash 打卡率=2/15", m.habits.rate);
  ok(Math.abs(m.habits.rate * 100 - engPct) < 0.05, "Dash 率与 Engine.monthHabitRate 同口径（" + engPct + "%）", { dash: m.habits.rate * 100, eng: engPct });

  /* 非应做日当天：Dash 明细 done=0/total=0；但底层热力图仍保留原始补卡（c.done=1） */
  const nov02 = m.habits.daily.find((d) => d.date === "2026-11-02");
  ok(nov02 && nov02.done === 0 && nov02.total === 0 && nov02.pct === 0, "休息日补卡在 Dash 明细里不进率（done=0/total=0）", nov02);
  const heat = E.monthHeatmap(store, ym).find((c) => c.date === "2026-11-02");
  ok(heat && heat.done === 1 && heat.total === 0, "底层热力图仍保留休息日补卡原始记录（heat.done=1）", heat && { done: heat.done, total: heat.total });

  /* 星期节律任何一天都不得 >100%，且累计 done ≤ total */
  const sumDone = m.weekday.reduce((s, w) => s + w.done, 0);
  const sumTotal = m.weekday.reduce((s, w) => s + w.total, 0);
  ok(m.weekday.every((w) => w.pct === null || w.pct <= 100), "星期节律 pct 全部 ≤100%", m.weekday.map((w) => w.pct));
  ok(sumDone <= sumTotal, "星期节律累计完成 ≤ 应做格", { sumDone, sumTotal });
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

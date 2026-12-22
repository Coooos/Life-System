/* dashboard.js — 月度仪表盘纯函数（不碰 DOM / localStorage，可单测）
 * 依赖：engine.js（window.Engine）。积分流水按月聚合在本文件内完成。
 * 口径：
 *  - 目标完成率 = done / total（partial 不计入完成，单列「进行中」）；无目标为 null。
 *  - 习惯打卡率 = 已完成打卡格 / **应打卡格**（应打卡格按排程算：隔天、每周 N 次的习惯在不该做的日子不进分母）；
 *    当前月只统计到今天（未来天不计分母），历史月算整月。
 *    与 Engine.monthHabitRate 同口径（归档/停用的历史习惯按存在期仍参与，记录不会因归档消失）。
 *  - 习惯强度分 = Engine.habitStrengthMonth（Loop 口径指数平滑，漏一天不清零）；
 *    月评分构成里的习惯分量用它，不用打卡率。
 *  - 连续天数：current 为「此刻」全局连续（任一习惯打卡即连续，Engine.calcStreak）；
 *    bestStreak 为所选月内最长「有打卡」连续段。界面已不再展示，只留给积分里程碑。
 *  - 积分：当月 earn / spend 由 pointLogs 按 date 前缀聚合；balance 为全时余额。
 *  - 月评分总分沿用 Engine.monthScore（与今日页一致）；构成里的习惯分量用强度分×10。
 *  - 任务（P1②）：m.tasks 来自 Tasks.taskCompletionSummary（单次按完成态、周期按 taskLogs）；
 *    skip / moved 源日绝不计入完成；Dash.isEmpty 在任务四项计数任一非 0 时不再判空。
 */
(function (global) {
  "use strict";
  const E = global.Engine;
  const R = global.RULES;
  /* 任务月度汇总依赖 Tasks（浏览器 tasks.js 先加载；node 测试 require 兜底） */
  const Tasks = global.Tasks || (typeof require === "function" ? require("./tasks.js") : null);
  const Dash = {};

  const r1 = (x) => (typeof E.r1 === "function" ? E.r1(x) : Math.round(x * 10) / 10);

  /* 任务月度汇总的空结构（非法月份 / 无任务时与 Tasks.taskCompletionSummary 同形） */
  function emptyTaskSummary(todayStr) {
    return {
      from: "", to: "", asOf: todayStr,
      counts: { done: 0, skipped: 0, moved: 0, missed: 0 },
      done: [], skipped: [], moved: [], missed: []
    };
  }

  /* 当月积分聚合：earned 获得 / spent 兑换 / net 净得 / 笔数 */
  Dash.monthPoints = function (logs, ym) {
    let earned = 0, spent = 0, earnN = 0, spendN = 0;
    (logs || []).forEach((l) => {
      if (!l || !l.date || l.date.slice(0, 7) !== ym) return;
      const v = +l.points || 0;
      if (l.kind === "spend") { spent += v; spendN++; }
      else { earned += v; earnN++; }
    });
    return { earned, spent, net: earned - spent, earnN, spendN };
  };

  /* 全时余额（获得 - 兑换） */
  Dash.balance = function (logs) {
    let bal = 0;
    (logs || []).forEach((l) => {
      bal += (l.kind === "spend" ? -1 : 1) * (+l.points || 0);
    });
    return bal;
  };

  /* 以 endYM 为最后一个月，向前取 n 个月的积分（升序） */
  Dash.pointsByMonth = function (logs, endYM, n) {
    const count = Math.max(1, n || 6);
    let cur = E.shiftMonth(endYM, -(count - 1));
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(Object.assign({ ym: cur }, Dash.monthPoints(logs, cur)));
      cur = E.shiftMonth(cur, 1);
    }
    return out;
  };

  /* 所选月每日打卡明细（截至 today，未来天标 isFuture）
   * weekday: 0=周日…6=周六（周一是 1）；week: 该日在当月内的周序号（以周一为一周开始）
   * done 只统计「应做格」里的完成（marks 中 due && done）：隔天/每周 N 次的休息日补卡
   * 不计入打卡率分子，与 Engine.monthHabitRate 严格同口径；monthHeatmap 的 c.done 含
   * 非应做日补卡（热力图色阶刻意保留并封顶），不能直接拿来当率的分子，否则率会 >100%。 */
  Dash.habitDaily = function (store, ym, today) {
    const todayStr = today || E.today();
    /* 非法月份（2026-13 / 2026-00 / 乱码）直接空数组：否则 monthHeatmap 会按溢出日期
     * 产出 31 行假日期，new Date(ym+"-01") 为 Invalid Date，weekday/week 全是 NaN。 */
    if (!E.parseMonth(ym)) return [];
    const heat = E.monthHeatmap(store, ym) || [];
    const firstDay = new Date(ym + "-01T00:00:00").getDay(); // 本月 1 号是周几
    const firstMonday = firstDay === 1 ? 1 : 1 + ((8 - firstDay) % 7); // 本月第一个周一的日号
    return heat.map((c) => {
      const weekday = new Date(c.date + "T00:00:00").getDay();
      const week = c.day < firstMonday ? 1 : Math.ceil((c.day - firstMonday + 1) / 7);
      const total = c.total || 0;
      const done = (c.marks || []).filter((m) => m && m.due && m.done).length;
      return {
        day: c.day, date: c.date, weekday, week,
        done, total,
        pct: total ? done / total : 0,
        isToday: c.date === todayStr,
        isFuture: c.date > todayStr
      };
    });
  };

  /* 近 n 周 × 五维评分矩阵（数据源 weekScores，维度顺序读 settings.weekDims，缺省回退 R.WEEK_DIMS）
   * - weeks 只保留「该周有记录」的周（升序、最多 n 个），与周趋势「空白周跳过」同口径
   * - rows 按 settings.weekDims（缺省 R.WEEK_DIMS）顺序；avg 只对填过的维度求平均，全空为 null
   * - 值域 1-10；0 / 非数字视作未填（与 Engine.weekAvgScore 的过滤口径一致）
   */
  Dash.weekDims = function (store, ym, n) {
    const count = Math.max(1, n || 4);
    const custom = store && store.settings && Array.isArray(store.settings.weekDims) ? store.settings.weekDims : null;
    const names = custom && custom.length ? custom : ((R && R.WEEK_DIMS) || []);
    const ws = (store && store.weekScores) || {};
    const p = E.parseMonth(ym);
    const blank = { has: false, weeks: [], rows: names.map((name) => ({ name, avg: null, vals: [], filled: 0 })) };
    if (!p) return blank;

    /* 从该月最后一天所在周往前找，最多回看 26 周，防死循环（shiftWeek 对坏 key 返回原值） */
    let wk = E.isoWeekKey(p.y, p.m, E.daysInMonth(p.y, p.m));
    const picked = [];
    for (let i = 0; i < 26 && picked.length < count; i++) {
      if (ws[wk]) picked.unshift(wk);
      const prev = E.shiftWeek(wk, -1);
      if (prev === wk) break;
      wk = prev;
    }
    if (!picked.length) return blank;

    const cell = (k, name) => {
      const v = (ws[k] || {})[name];
      return typeof v === "number" && v > 0 ? v : null;
    };
    const rows = names.map((name) => {
      const vals = picked.map((k) => cell(k, name));
      const got = vals.filter((v) => v !== null);
      return {
        name,
        vals,
        filled: got.length,
        avg: got.length ? r1(got.reduce((a, b) => a + b, 0) / got.length) : null
      };
    });
    return { has: true, weeks: picked.map((k) => ({ wk: k, label: k.slice(5) })), rows };
  };

  /* 星期节律：把每日明细按「星期几」累计，得出周几最容易漏（只算已过日期） */
  Dash.weekdayStats = function (daily) {
    const LAB = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    const acc = LAB.map((label, i) => ({ w: i, label, done: 0, total: 0, days: 0 }));
    (daily || []).forEach((d) => {
      if (!d || d.isFuture) return;
      /* weekday 约定为 JS getDay（0=周日…6=周六）；非法值（NaN/null/字符串/越界）无法归桶，
         跳过该行而不是 acc[NaN] 抛 TypeError，也避免 null 被算术强转成 0 混入周日桶 */
      const wd = d.weekday;
      if (typeof wd !== "number" || !Number.isInteger(wd) || wd < 0 || wd > 6) return;
      const idx = (wd + 6) % 7; // 0=周一
      acc[idx].done += Number.isFinite(+d.done) ? +d.done : 0;
      acc[idx].total += Number.isFinite(+d.total) ? +d.total : 0;
      acc[idx].days++;
    });
    acc.forEach((a) => {
      a.rate = a.total ? a.done / a.total : null;
      a.pct = a.total ? Math.round((a.done / a.total) * 100) : 0;
    });
    /* 只在有数据的星期里标最高 / 最低（全相等不标） */
    const rated = acc.filter((a) => a.rate !== null);
    if (rated.length > 1) {
      const max = Math.max(...rated.map((a) => a.rate));
      const min = Math.min(...rated.map((a) => a.rate));
      if (max > min) rated.forEach((a) => { a.peak = a.rate === max; a.low = a.rate === min; });
    }
    return acc;
  };

  /* 非法月份（2026-13 / 2026-00 / 乱码 / null）的安全空结构：
   * 键与正常 Dash.month 返回完全一致（UI 直接取字段，不能缺键或改类型），
   * 数值归零、数组为空、可空字段为 null；合法月份不走这里，零影响。
   * streak.current / score.weights 与月份无关，仍按 store 实算，避免 UI 环与权重显示 undefined。 */
  Dash.emptyMonth = function (store, ym, today) {
    const s = store || {};
    const todayStr = today || E.today();
    const logs = s.pointLogs || [];
    return {
      ym, days: 0, elapsed: 0, isCurrent: false, isFuture: false,
      tasks: emptyTaskSummary(todayStr),
      goals: { total: 0, done: 0, partial: 0, pending: 0, rate: null, score: 0, rows: [] },
      habits: {
        count: 0, activeCount: E.activeHabitCount(s), rate: null, score: 0,
        strength: 0, strengthRows: [], doneSlots: 0, totalSlots: 0,
        checkinDays: 0, fullDays: 0, bestStreak: 0, daily: []
      },
      streak: { current: E.calcStreak(s) },
      weekday: Dash.weekdayStats([]),
      dims: Dash.weekDims(s, ym, 4),
      points: Object.assign({ balance: Dash.balance(logs) }, Dash.monthPoints(logs, ym)),
      pointsTrend: [],
      score: { total: 0, manual: null, week: null, goal: 0, habit: 0, weights: E.weightsOf(s) }
    };
  };

  /* 主聚合：某月仪表盘数据 */
  Dash.month = function (store, ym, today) {
    const s = store || {};
    const todayStr = today || E.today();
    const curYM = todayStr.slice(0, 7);
    const p = E.parseMonth(ym);
    /* 非法月份直接返回同形空结构：否则 '2026-13' 会被当成 2027-01 溢出计算、
     * '2026-00' 会在 weekdayStats 里因 NaN 索引抛 TypeError（体检第二轮线索1）。 */
    if (!p) return Dash.emptyMonth(s, ym, todayStr);
    const days = E.daysInMonth(p.y, p.m);
    const isCurrent = ym === curYM;
    const isFuture = ym > curYM;

    /* 已流逝天数：过去月=整月；当前月=今天号；未来月=0 */
    let elapsed = 0;
    if (p) {
      if (isFuture) elapsed = 0;
      else if (isCurrent) elapsed = +todayStr.slice(8, 10);
      else elapsed = days;
    }

    /* ---- 目标 ---- */
    const gs = (s.goals && s.goals[ym]) || [];
    const gDone = gs.filter((g) => E.goalProgress(g) >= 1).length;
    const gPartial = gs.filter((g) => { const p = E.goalProgress(g); return p > 0 && p < 1; }).length;
    const gProgress = gs.reduce((sum, g) => sum + E.goalProgress(g), 0);
    const gRows = [
      ...gs.filter((g) => E.goalProgress(g) < 1),
      ...gs.filter((g) => E.goalProgress(g) >= 1)
    ].map((g) => ({ id: g.id, text: g.text, prio: g.prio || "中", status: g.status || "", progress: E.goalProgress(g) }));

    /* ---- 习惯（截至今天 / 整月） ---- */
    /* 当月在场过的习惯数（含已归档；按存在期 —— 已归档/停用只在自身存在期内计入，
     * 不是 statHabits 的总行数，否则 2024 年归档的老习惯会撑大 2026 年的计数） */
    const monthHctx = E.habitCtx(s);
    const monthHabitIds = new Set();
    for (let d = 1; d <= days; d++) {
      E.habitsOn(s, ym + "-" + String(d).padStart(2, "0"), monthHctx).forEach((h) => monthHabitIds.add(h.id));
    }
    const habitCount = monthHabitIds.size;
    const activeCount = E.activeHabitCount({ habits: s.habits || [] }); // 进行中（启用且未归档）
    const daily = Dash.habitDaily(s, ym, todayStr);
    let doneSlots = 0, totalSlots = 0, checkinDays = 0, fullDays = 0, run = 0, best = 0;
    daily.forEach((d) => {
      if (d.isFuture) return;
      totalSlots += d.total;
      doneSlots += d.done;
      if (d.total > 0) {
        if (d.done > 0) { checkinDays++; run++; best = Math.max(best, run); }
        else run = 0;
        if (d.done === d.total) fullDays++;
      }
    });
    const habitRate = totalSlots > 0 ? doneSlots / totalSlots : null;
    const habitScore10 = habitRate === null ? 0 : r1(habitRate * 10);
    /* 强度分（Loop 口径指数平滑）：坚持情况卡与月评分构成里的习惯分量都用它，
     * 与打卡率分开——打卡率是「这个月做了几格」，强度分是「习惯养成了多稳」。 */
    const strength = E.habitStrengthMonth(s, ym, todayStr);
    const strength10 = r1(strength.value * 10);

    /* ---- 连续（current 始终是「此刻」全局连续） ---- */
    const currentStreak = E.calcStreak(s);

    /* ---- 积分 ---- */
    const logs = s.pointLogs || [];
    const points = Object.assign({ balance: Dash.balance(logs) }, Dash.monthPoints(logs, ym));
    const pointsTrend = Dash.pointsByMonth(logs, ym, 6);

    /* ---- 月评分构成（逐键回退默认，避免部分权重对象导致展示 undefined / 月评分 NaN） ---- */
    const weights = E.weightsOf(s);
    const weekAvg = E.monthWeekAvg(s, ym);
    const goalScore10 = E.goalScore(s, ym);
    /* 手写月总结评分（monthSummaries[ym].score，/10）：有则作为月评分主体，无则回退自动加权分 */
    const manualScore = (s.monthSummaries && s.monthSummaries[ym] && s.monthSummaries[ym].score !== null && s.monthSummaries[ym].score !== undefined)
      ? Number(s.monthSummaries[ym].score)
      : null;
    const autoTotal = E.monthScore(s, ym);

    /* ---- 任务（P1②）：统一口径 taskCompletionSummary；skip/moved 不计完成 ----
     * 区间为本月 1 号到月末（闭区间），asOf=todayStr；非法月份已在函数入口早退。 */
    const taskSummary = Tasks.taskCompletionSummary(s.tasks, s.taskLogs, ym + "-01", ym + "-" + String(days).padStart(2, "0"), todayStr);

    return {
      ym, days, elapsed, isCurrent, isFuture,
      tasks: taskSummary,
      goals: {
        total: gs.length, done: gDone, partial: gPartial,
        pending: gs.length - gDone - gPartial,
        rate: gs.length ? gProgress / gs.length : null,
        score: goalScore10,
        rows: gRows
      },
      habits: {
        count: habitCount, activeCount,
        rate: habitRate, score: habitScore10,
        strength: strength.value, strengthRows: strength.habits,
        doneSlots, totalSlots,
        checkinDays, fullDays, bestStreak: best,
        daily
      },
      streak: { current: currentStreak },
      weekday: Dash.weekdayStats(daily),
      dims: Dash.weekDims(s, ym, 4),
      points,
      pointsTrend,
      score: {
        total: manualScore !== null ? manualScore : autoTotal,
        manual: manualScore,
        week: weekAvg, goal: goalScore10, habit: strength10,
        weights
      }
    };
  };

  /* 空月判定：无启用习惯、无目标、月评分为 0、且任务四项计数全为 0 → 走空态。
   * 有任务统计（完成/跳过/改期/错过任一非 0）时不再判空，避免有任务的月份误显空态。 */
  Dash.isEmpty = function (m) {
    const tc = m && m.tasks && m.tasks.counts;
    const noTasks = !tc || (tc.done === 0 && tc.skipped === 0 && tc.moved === 0 && tc.missed === 0);
    return m && m.habits.activeCount === 0 && m.goals.total === 0 && m.score.total === 0 && noTasks;
  };

  global.Dash = Dash;
  if (typeof module !== "undefined" && module.exports) module.exports = Dash;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.dashboard", ["domain.engine", "domain.tasks"], Dash);
})(typeof window !== "undefined" ? window : global);

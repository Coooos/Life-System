/* engine.js — 生活系统纯函数层（评分 / 统计 / 约束 / 日期）
 * 依赖：rules-config.js 的 RULES；不依赖 DOM / Vue，可被 test.html 与 node 测试
 */
(function (global) {
  "use strict";
  const R = global.RULES;
  /* 共享排程引擎（浏览器 index.html 先加载；node 测试 / MCP 经 require 兜底） */
  let ScheduleEngine = global.ScheduleEngine;
  if (!ScheduleEngine && typeof require === "function") {
    try { ScheduleEngine = require("./schedule-engine.js"); } catch (e) { /* ignore */ }
  }

  const Engine = {
    /* ============ 日期 / ISO 周（与 C++ 版口径一致） ============ */
    today() { return ScheduleEngine.todayYmd(); },
    ymd(d) { return ScheduleEngine.ymdOfDate(d); },
    monthKey(y, m) { return y + "-" + String(m).padStart(2, "0"); },
    currentMonthKey() { const d = new Date(); return Engine.monthKey(d.getFullYear(), d.getMonth() + 1); },
    parseMonth(ym) {
      const m = /^(\d{4})-(\d{2})$/.exec(ym || "");
      if (!m) return null;
      const mo = +m[2];
      /* 月份必须 1–12：'2026-13'/'2026-00' 正则能过但日期溢出，
       * daysInMonth 会滚到相邻月（2026-13→2027-01），Dash.habitDaily 还会产出 weekday=NaN。
       * Report.build 原本单独补了 m 范围判断，这里在根因层统一拦截（体检第二轮线索1）。 */
      if (mo < 1 || mo > 12) return null;
      return { y: +m[1], m: mo };
    },
    shiftMonth(ym, delta) {
      const p = Engine.parseMonth(ym); if (!p) return ym;
      const dt = new Date(p.y, p.m - 1 + delta, 1);
      return Engine.monthKey(dt.getFullYear(), dt.getMonth() + 1);
    },
    daysInMonth(y, m) { return ScheduleEngine.daysInMonth(y, m); },
    isValidDate(s) { return ScheduleEngine.isValidYmd(s); },
    isoWeekKey(y, m, d) {
      // 标准 ISO-8601：周四所在周；UTC 计算避免时区/夏令时干扰
      const dt = new Date(Date.UTC(y, m - 1, d));
      const dayNum = dt.getUTCDay() || 7;      // 周一=1 ... 周日=7
      dt.setUTCDate(dt.getUTCDate() + 4 - dayNum); // 移到本周周四
      const ty = dt.getUTCFullYear();
      const yearStart = new Date(Date.UTC(ty, 0, 1));
      const week = Math.ceil((((dt - yearStart) / 864e5) + 1) / 7);
      return ty + "-W" + String(week).padStart(2, "0");
    },
    currentWeekKey() { const d = new Date(); return Engine.isoWeekKey(d.getFullYear(), d.getMonth() + 1, d.getDate()); },
    mondayOfWeek(y, week) {
      const jan4 = new Date(y, 0, 4);
      const day = (jan4.getDay() + 6) % 7;
      const monday = new Date(jan4);
      monday.setDate(jan4.getDate() - day + (week - 1) * 7 - 3 + 3); // 周一 = 周四 - 3
      return Engine.ymd(monday);
    },
    shiftWeek(wk, delta) {
      const m = /^(\d{4})-W(\d{2})$/.exec(wk || ""); if (!m) return wk;
      const mon = new Date(Engine.mondayOfWeek(+m[1], +m[2]));
      mon.setDate(mon.getDate() + delta * 7);
      return Engine.isoWeekKey(mon.getFullYear(), mon.getMonth() + 1, mon.getDate());
    },
    /* 日期字符串 → 所在 ISO 周键（如 2026-11-03 → 2026-W45） */
    weekKeyOf(date) {
      if (!Engine.isValidDate(date)) return null;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      return m ? Engine.isoWeekKey(+m[1], +m[2], +m[3]) : null;
    },
    /* 日期字符串 → 中文星期（如 2026-12-08 → 周二）；非法日期返回空串 */
    weekdayLabel(date) { return ScheduleEngine.weekdayLabel(date); },
    /* 日期字符串平移月：保持日号不变（超限取月末），跨年自动处理 */
    shiftMonthDate(date, delta) {
      if (!Engine.isValidDate(date)) return date;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      const y = +m[1], mo = +m[2], d = +m[3];
      const dt = new Date(y, mo - 1 + delta, 1);
      const dim = Engine.daysInMonth(dt.getFullYear(), dt.getMonth() + 1);
      dt.setDate(Math.min(d, dim));
      return Engine.ymd(dt);
    },
    /* 日期字符串平移 N 天（共享原语非法输入返回 ""；Engine 旧行为原样返回入参，兜底保持） */
    shiftDateDays(date, n) {
      const r = ScheduleEngine.shiftDateDays(date, n);
      return r === "" ? date : r;
    },
    /* 两个日期字符串相差多少天（b - a，按 UTC 算，避免时区/夏令时干扰） */
    daysBetween(a, b) { return ScheduleEngine.daysBetween(a, b); },
    /* 某天所在 ISO 周的周一（排程「每周 N 次」按周一起算；非法输入旧行为原样返回入参） */
    weekStartOf(date) {
      const r = ScheduleEngine.weekStartOf(date);
      return r === "" ? date : r;
    },

    /* ============ 打卡状态（三态） ============
     * 存储值：true/"done"=✓完成，"miss"=×未完成，不存在=空（未到/未记）
     */
    isDoneVal(v) { return v === true || v === "done"; },
    isMissVal(v) { return v === "miss"; },

    /* ============ 约束 ============ */
    /* 进行中 = 启用且未归档（归档时已顺手置 active=false，这里再兜一层，防脏数据） */
    isActiveHabit(h) { return !!(h && h.active && !h.archived); },
    /* 占名额 = 进行中的习惯 */
    activeHabitCount(store) { return ((store && store.habits) || []).filter((h) => Engine.isActiveHabit(h)).length; },
    canAddHabit(store) { return Engine.activeHabitCount(store) < R.MAX_HABITS; },
    canAddGoal(store, ym) { return ((store.goals || {})[ym] || []).length < R.MAX_GOALS; },

    /* ============ 习惯生命周期（对齐滴答清单：进行中 / 已归档） ============
     * 语义：
     *   进行中 active:true && !archived → 出现在今日打卡列表，占名额，参与统计
     *   已归档 其余（archived:true 或 active:false）→ 不在今日列表、不占名额；
     *          **打卡记录与历史统计完整保留**：按「存在期」参与统计
     *          （首次打卡/validFrom ~ 末次打卡/validTo），归档后不再产生新的应做日，
     *          所以历史热力图/评分照常，之后的日子也不会被算漏打；
     *          可在「已归档」里恢复为进行中；彻底删除才清空记录。
     * 归档时统一写 archived=true, active=false；旧数据里「停用」(active=false,
     * archived=false) 与已归档等价，统一进「已归档」区，不再单独区分「停用」态。
     * 纯函数，只读，可单测。 */
    habitBuckets(store) {
      const all = (store && store.habits) || [];
      return {
        active: all.filter((h) => Engine.isActiveHabit(h)),
        archived: all.filter((h) => !Engine.isActiveHabit(h))
      };
    },
    /* 参与统计的候选池 = 全部习惯（归档不再剔除，否则一归档历史热力图与评分就整片空白）。
     * 具体某一天算不算还要看 habitInScope / habitsOn —— 归档/停用的只在自身存在期内参与。 */
    statHabits(store) { return ((store && store.habits) || []).slice(); },
    /* 习惯的「存在期」= 首次打卡日 ~ 末次打卡日。从记录推导，不额外存字段，
     * 所以导入历史数据时不用手工填区间。返回 {habitId: {from, to}}。 */
    habitRanges(store) {
      const logs = (store && store.habitLogs) || {};
      const today = Engine.today();
      const out = {};
      for (const id of Object.keys(logs)) {
        const ks = Object.keys(logs[id] || {}).sort();
        if (!ks.length) continue;
        const last = ks[ks.length - 1];
        /* 末次记录若是「未来排期」（滴答清单之类的导出会带上还没到期的重复任务），
         * 不能拿来当存续终点，否则历史习惯会一路「活」到当前月份去占分母。 */
        out[id] = { from: ks[0], to: last < today ? last : today };
      }
      for (const h of (store && store.habits) || []) {
        const explicitFrom = /^\d{4}-\d{2}-\d{2}$/.test(String(h.validFrom || "")) ? h.validFrom : null;
        const explicitTo = /^\d{4}-\d{2}-\d{2}$/.test(String(h.validTo || "")) ? h.validTo : null;
        if (!explicitFrom && !explicitTo) continue;
        const current = out[h.id] || {};
        out[h.id] = {
          from: explicitFrom || current.from || (Engine.isActiveHabit(h) ? today : null),
          to: explicitTo || current.to || today
        };
      }
      return out;
    },
    /* 逐日循环用的预计算结果，避免每天重排一遍日志键。
     * habits —— 全部习惯（含已归档，归档只在自身存在期内参与）；
     * ranges —— 各习惯存在期；aim —— 进行中习惯的编号表 */
    habitCtx(store) {
      const habits = Engine.statHabits(store);
      const aim = {};
      habits.filter((h) => Engine.isActiveHabit(h)).forEach((h, i) => { aim[h.id] = i + 1; });
      return { habits, ranges: Engine.habitRanges(store), aim };
    },
    /* 某一天参与统计的习惯，两类区别对待：
     *   进行中 —— 从起点起始终在场（这是你当前的承诺，没打卡就该算 miss）
     *   已归档 —— 只在自身存在期内参与（首次/validFrom ~ 末次/validTo），
     *             与滴答清单一致：归档后记录和统计都还在，但不再有新的应做日。
     *             否则导入 3 年前的历史习惯，会把之后每个月的分母全部撑大、习惯分集体塌方。 */
    habitsOn(store, ymd, ctx) {
      const c = ctx || Engine.habitCtx(store);
      return c.habits.filter((h) => Engine.habitInScope(h, ymd, c));
    },
    /* 统计起点：有打卡记录就从首次打卡日算起；还没打过卡的进行中习惯从今天算起；
     * 已归档且没有任何记录 → 不在场（null）。不能往前无限延伸，否则新加的习惯会把过去所有月份都画成 miss。 */
    habitFrom(h, ctx) {
      const r = ctx.ranges[h.id];
      return r ? r.from : (Engine.isActiveHabit(h) ? Engine.today() : null);
    },
    /* 某天这个习惯是否在场（参与统计）。与 habitsOn 同一口径，只是写成单个习惯的判定，
     * 强度分逐日推进时要用它决定「哪天开始、哪天结束」。 */
    habitInScope(h, ymd, ctx) {
      const from = Engine.habitFrom(h, ctx);
      if (!from || ymd < from) return false;
      /* 进行中的持续在场；有明确 validTo 时也必须遵守（此时走存在期末次） */
      if (Engine.isActiveHabit(h) && !h.validTo) return true;
      const r = ctx.ranges[h.id];
      return !!(r && r.to && ymd <= r.to);
    },
    /* 习惯在「当前启用列表」里的编号（今日页的 1..N）。
     * 不在启用列表里返回 0，热力图据此显示圆点而不是数字。 */
    activeIndex(store, habitId, ctx) {
      const c = ctx || Engine.habitCtx(store);
      return c.aim[habitId] || 0;
    },
    /* 某个习惯的累计完成天数（跨所有月份）。停用区 / 归档区用它显示「历史完成 N 天」，
     * 让人敢归档——数据看得见，不是黑洞。纯函数，可单测。 */
    habitDoneDays(store, habitId) {
      const logs = (store && store.habitLogs && store.habitLogs[habitId]) || {};
      let n = 0;
      for (const k of Object.keys(logs)) if (Engine.isDoneVal(logs[k])) n++;
      return n;
    },
    /* 设置归档标记（纯函数，返回新数组，不改入参）：归档 → active=false；
     * 恢复 → 回到进行中 active=true（名额由调用方在 UI 层校验）。 */
    setHabitArchived(storeOrList, id, archived) {
      const on = !!archived;
      const list = Array.isArray(storeOrList) ? storeOrList : ((storeOrList && storeOrList.habits) || []);
      return list.map((h) =>
        h.id === id ? Object.assign({}, h, { archived: on, active: !on }) : h
      );
    },

    /* ============ 排程（每天 / 每 N 天一次 / 每周 N 次） ============
     * 习惯上存两个字段：schedType ∈ daily | everyN | weekly，schedN 是 N。
     * 旧数据没有这两个字段 → 一律「每天」，不需要迁移历史打卡。 */
    habitSchedule(h) {
      const types = R.HABIT_SCHEDULES || ["daily", "everyN", "weekly"];
      const def = R.HABIT_SCHEDULE_DEFAULT || { type: "daily", n: 1 };
      const raw = h && (h.schedType || (h.schedule && h.schedule.type));
      const type = types.indexOf(raw) >= 0 ? raw : def.type;
      if (type === "daily") return { type: "daily", n: 1 };
      const rawN = h && h.schedN !== undefined ? h.schedN : (h && h.schedule && h.schedule.n);
      /* clamp / 取整 / 默认值走共享归一，limits 仍以 RULES 为唯一来源 */
      return ScheduleEngine.normalizeBaseSchedule(type, rawN, R.HABIT_SCHEDULE_LIMITS || {}, def.type);
    },
    /* 排程的中文标签，界面直接用（公共类型文案与任务共用共享层） */
    scheduleLabel(h) {
      return ScheduleEngine.baseScheduleLabel(Engine.habitSchedule(h));
    },
    /* 某天这个习惯「应不应该做」。
     *  daily  —— 每天都算
     *  everyN —— 从起点起每 N 天一次（隔天 = 2）
     *  weekly —— 本周（周一起）已完成的次数还没到 N 之前，每天都算应做；
     *            名额打满之后剩下的日子不再算应做，也就不扣强度分（Loop 的做法）
     * logs 是这个习惯自己的打卡表，from 是它的统计起点。 */
    isHabitDue(h, ymd, logs, from) {
      const sc = Engine.habitSchedule(h);
      if (sc.type === "daily") return true;
      if (!from || ymd < from) return false;
      /* everyN 从 from 起算；weekly 统计本周一到 ymd 前的完成数，均走共享判定 */
      return ScheduleEngine.isBaseDue(sc, ymd, { from: from, logs: logs, isDoneVal: Engine.isDoneVal });
    },
    /* 某天「应做」的习惯（在场的习惯里再按排程筛一层）。 */
    dueHabitsOn(store, ymd, ctx) {
      const c = ctx || Engine.habitCtx(store);
      const logs = store.habitLogs || {};
      return Engine.habitsOn(store, ymd, c).filter((h) =>
        Engine.isHabitDue(h, ymd, logs[h.id], Engine.habitFrom(h, c))
      );
    },

    /* ============ 强度分（Loop 口径的指数平滑） ============
     * 从习惯起点逐日推到 upto：
     *   应做日 + 完成 → s += (1 - s) * w
     *   应做日 + 漏做 → s -= s * w
     *   非应做日     → 不变（既不加分也不扣分）
     * w 来自 RULES.STRENGTH.weight（1/19）：全勤的每日习惯约 1 个月到 80%，
     * 漏一天只相对掉约 5% —— 断一天不会清零，这是换掉「连续天数」的理由。
     * 不算未来：upto 超过今天就截到今天。返回 { from, upto, value, due, done }。 */
    habitStrengthRun(store, habitId, upto, ctx, todayStr) {
      const c = ctx || Engine.habitCtx(store);
      const today = todayStr || Engine.today();
      const end = upto && upto < today ? upto : today;
      const blank = { from: null, upto: end, value: 0, due: 0, done: 0 };
      const h = c.habits.find((x) => x.id === habitId);
      if (!h) return blank;
      const from = Engine.habitFrom(h, c);
      if (!from || end < from) return blank;
      const logs = (store.habitLogs || {})[habitId] || {};
      const S = R.STRENGTH || { weight: 1 / 19, init: 0 };
      let s = S.init, due = 0, done = 0, last = from;
      for (let d = from; d <= end; d = Engine.shiftDateDays(d, 1)) {
        if (!Engine.habitInScope(h, d, c)) break; // 存在期结束就停
        last = d;
        if (!Engine.isHabitDue(h, d, logs, from)) continue;
        const isDone = Engine.isDoneVal(logs[d]);
        /* 今天还没过完：没打卡不算漏做。否则每天早上一睁眼强度分就掉一截，
         * 打卡之后才回升——那是催办，不是习惯强度。 */
        if (!isDone && d === today) continue;
        due++;
        if (isDone) { done++; s += (1 - s) * S.weight; }
        else s -= s * S.weight;
      }
      return { from, upto: last, value: s, due, done };
    },
    /* 单个习惯此刻（或指定日）的强度分，0~1 */
    habitStrength(store, habitId, upto, todayStr) {
      return Engine.habitStrengthRun(store, habitId, upto, null, todayStr).value;
    },
    /* 某月的习惯强度：对当月在场过的每个习惯，取「当月最后一个在场日」的强度分求平均。
     * 只统计到今天（未来月为空）。返回 { value: 0~1, habits: [{id,name,value,due,done,asOf}] }。 */
    habitStrengthMonth(store, ym, todayStr) {
      const p = Engine.parseMonth(ym);
      if (!p) return { value: 0, habits: [] };
      const ctx = Engine.habitCtx(store);
      const today = todayStr || Engine.today();
      const days = Engine.daysInMonth(p.y, p.m);
      const prefix = Engine.monthKey(p.y, p.m) + "-";
      const lastDay = prefix + String(days).padStart(2, "0");
      const end = lastDay < today ? lastDay : today;
      if (end < prefix + "01") return { value: 0, habits: [] };
      /* 先扫一遍当月每天的在场清单，记住每个习惯最后一个在场日 */
      const lastOf = {};
      for (let d = 1; d <= days; d++) {
        const ds = prefix + String(d).padStart(2, "0");
        if (ds > end) break;
        Engine.habitsOn(store, ds, ctx).forEach((h) => { lastOf[h.id] = ds; });
      }
      const rows = [];
      Object.keys(lastOf).forEach((id) => {
        const h = ctx.habits.find((x) => x.id === id);
        if (!h) return;
        const run = Engine.habitStrengthRun(store, id, lastOf[id], ctx, today);
        rows.push({ id, name: h.name, value: run.value, due: run.due, done: run.done, asOf: run.upto });
      });
      const value = rows.length ? rows.reduce((a, b) => a + b.value, 0) / rows.length : 0;
      return { value, habits: rows };
    },

    /* ============ 评分（口径：周均值 / 6:2:2） ============ */
    r1(x) { return Math.round(x * 10) / 10; },
    weekAvgScore(store, wk) {
      const ws = (store.weekScores || {})[wk]; if (!ws) return null;
      const custom = store.settings && Array.isArray(store.settings.weekDims) ? store.settings.weekDims : null;
      const names = custom && custom.length ? custom : R.WEEK_DIMS;
      const dims = names.map((d) => ws[d]).filter((v) => typeof v === "number" && v > 0);
      if (!dims.length) return null;
      return Engine.r1(dims.reduce((a, b) => a + b, 0) / dims.length);
    },
    /* 周总结评分（0-10）：手动覆盖优先；没覆盖时回退五维均值。
     * 只在「本周评分」展示用，不参与月评分（月评分口径是五维均值）。 */
    weekTotalScore(store, wk) {
      const sm = (store.weekSummaries || {})[wk];
      if (sm && sm.override) {
        const v = Number(sm.total);
        return Number.isFinite(v) ? v : null;
      }
      return Engine.weekAvgScore(store, wk);
    },
    // 当月所有周（按 ISO 周去重）的综合分均值；无评分返回 null
    monthWeekAvg(store, ym) {
      const p = Engine.parseMonth(ym); if (!p) return null;
      const days = Engine.daysInMonth(p.y, p.m);
      const seen = {}, sum = [];
      for (let d = 1; d <= days; d++) {
        const wk = Engine.isoWeekKey(p.y, p.m, d);
        if (seen[wk]) continue;
        seen[wk] = 1;
        const v = Engine.weekAvgScore(store, wk);
        if (v !== null) sum.push(v);
      }
      if (!sum.length) return null;
      return Engine.r1(sum.reduce((a, b) => a + b, 0) / sum.length);
    },
    /* 目标打卡档位评分（百分制；完成才计分，未完成 0 分） */
    goalRatingScore(g) {
      if (!g || Engine.goalProgress(g) < 1) return 0;
      const v = (R.GOAL_RATINGS || {})[g.rating];
      return v !== undefined ? v : 80; // 完成但未选档 → 默认「良好」
    },
    // 目标完成度 0-10 = 各目标档位平均分 / 10（未完成 0 分；完成按 不合格0/合格60/良好80/优秀100）
    goalScore(store, ym) {
      const gs = (store.goals || {})[ym] || [];
      if (!gs.length) return 0;
      const sum = gs.reduce((total, g) => total + Engine.goalRatingScore(g), 0);
      return Engine.r1((sum / gs.length) / 10);
    },
    goalProgress(g) {
      if (!g) return 0;
      /* 打卡制优先：status 是用户显式勾选的结果，必须压过进度字段。
       * goals 表建表就带 progress_current/progress_target 的默认值（0/1），
       * 若先算进度，勾选完成的目标永远算 0%——界面不打勾、评分不给分、也取消不了勾选。 */
      if (g.status === "done") return 1;
      if (g.status === "partial") return 0.5;
      if (g.progress && typeof g.progress === "object") {
        const current = Number(g.progress.current);
        const target = Number(g.progress.target);
        if (Number.isFinite(current) && Number.isFinite(target) && target > 0) {
          return Math.max(0, Math.min(1, current / target));
        }
      }
      /* 数据库默认值 0/1 只代表「没有真实进度」，不能当成 0% 的进度条 */
      const hasRealProgress = Number(g.progress_current) > 0 && Number(g.progress_target) > 0;
      if (hasRealProgress) {
        return Math.max(0, Math.min(1, Number(g.progress_current) / Number(g.progress_target)));
      }
      return 0;
    },
    /* 习惯培养度 0-10 = 当月各习惯强度分均值 ×10（当月只统计到今天）。
     * 口径从「当月完成率」换成强度分：完成率每漏一天就按 1/当月天数掉，强度分只相对掉约 5%，
     * 一次漏打不会让月评分里的习惯分量跳变。打卡率另有 monthHabitRate，两者不要混用。 */
    habitScore(store, ym, todayStr) {
      return Engine.r1(Engine.habitStrengthMonth(store, ym, todayStr).value * 10);
    },
    /* 月评分权重：settings.weights 逐键回退默认（缺键 / 非有限值用 R.WEIGHTS）。
     * 只存了部分键（旧数据 / 导入 / 手工改库）时，直接取 w.goal/w.habit 会得到 undefined，
     * 月评分加权和变成 NaN 并扩散到今日页 / 仪表盘 / 月报。 */
    weightsOf(store) {
      const saved = (store && store.settings && store.settings.weights) || {};
      const def = R.WEIGHTS || { week: 60, goal: 20, habit: 20 };
      const pick = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
      return { week: pick(saved.week, def.week), goal: pick(saved.goal, def.goal), habit: pick(saved.habit, def.habit) };
    },
    // 月评分 = 周均*60% + 目标*20% + 习惯*20%（权重读 settings，缺键逐键回退默认）
    monthScore(store, ym) {
      const w = Engine.weightsOf(store);
      const a = Engine.monthWeekAvg(store, ym) || 0;
      const g = Engine.goalScore(store, ym);
      const h = Engine.habitScore(store, ym);
      return Engine.r1((a * w.week + g * w.goal + h * w.habit) / 100);
    },

    /* ============ 统计 ============ */
    /* 当月「应做格」统计的共享实现（决策1：全勤判定与打卡率共用同一套逐日口径）。
     * truncateToday=true：只统计到今天（进行中的当月打卡率 habitRateParts 用，未来日不计）；
     * truncateToday=false：扫完整自然月（已完月结算 settleMonth 用，统计不用「今天」截断）。
     * 逐日对「当天在场 + isHabitDue 应做」的 习惯×日 格子计数：due=应做格总数，done=完成数。
     * full = 至少 1 个应做格（due>0）且全部完成（done===due）：
     *   非每日排程只看排程日（everyN/weekly 非应做日不计入）；月中新建/首次打卡前的日子
     *   因习惯不在存在期而不计；已归档习惯只在自身存在期内参与。 */
    monthDueParts(store, ym, truncateToday) {
      const p = Engine.parseMonth(ym);
      if (!p) return { due: 0, done: 0, full: false };
      const ctx = Engine.habitCtx(store);
      const today = Engine.today();
      const days = Engine.daysInMonth(p.y, p.m);
      const prefix = Engine.monthKey(p.y, p.m) + "-";
      const logs = store.habitLogs || {};
      let due = 0, done = 0;
      for (let d = 1; d <= days; d++) {
        const ds = prefix + String(d).padStart(2, "0");
        if (truncateToday && ds > today) break;
        for (const h of Engine.habitsOn(store, ds, ctx)) {
          if (!Engine.isHabitDue(h, ds, logs[h.id], Engine.habitFrom(h, ctx))) continue;
          due++;
          if (Engine.isDoneVal(logs[h.id] && logs[h.id][ds])) done++;
        }
      }
      return { due, done, full: due > 0 && done === due };
    },
    /* 当月打卡率原始分子/分母（0-100 未舍入）：分母只算「应做日」——隔天、每周 3 次的习惯
     * 在不该做的日子既不进分母也不算漏打。界面上的「习惯打卡率」卡用 monthHabitRate（r1）；
     * 月报等需要整数百分比的场景用 monthHabitRateRaw 一次性舍入，避免 r1 后再 toFixed(0) 二次进位。
     * 进行中的当月按今天截断（truncateToday=true）；已完月整月口径请直接用 monthDueParts(store, ym)。 */
    habitRateParts(store, ym) {
      const parts = Engine.monthDueParts(store, ym, true);
      return { done: parts.done, total: parts.due, rate: parts.due ? (parts.done / parts.due) * 100 : 0 };
    },
    /* 当月打卡率（0-100，保留 1 位小数）：已完成格 / 应做格。
     * 分母只算「应做日」——隔天、每周 3 次的习惯在不该做的日子既不进分母也不算漏打。
     * 界面上的「习惯打卡率」卡用它；月评分里的习惯分量用 habitScore（强度分），两者口径不同。 */
    monthHabitRate(store, ym) {
      return Engine.r1(Engine.habitRateParts(store, ym).rate);
    },
    /* 当月打卡率原始值（0-100，未四舍五入），供月报整数百分比单次舍入 */
    monthHabitRateRaw(store, ym) {
      return Engine.habitRateParts(store, ym).rate;
    },
    /* 全局连续天数：任一习惯当天有打卡就算连续。
     * 界面已经换成强度分，这个函数只留给积分里程碑（7/30/100 天）用，口径不动，
     * 免得历史积分流水对不上。 */
    calcStreak(store) {
      const logs = store.habitLogs || {};
      const ctx = Engine.habitCtx(store);
      if (!ctx.habits.length) return 0;
      let streak = 0;
      const d = new Date();
      const anyDone = (dt) => {
        const ds = Engine.ymd(dt);
        return Engine.habitsOn(store, ds, ctx)
          .some((h) => Engine.isDoneVal(logs[h.id] && logs[h.id][ds]));
      };
      if (!anyDone(d)) d.setDate(d.getDate() - 1);
      while (anyDone(d)) { streak++; d.setDate(d.getDate() - 1); }
      return streak;
    },
    financeStats(store, ym) {
      const p = Engine.parseMonth(ym); if (!p) return { inc: 0, out: 0, bal: 0, cats: {}, incCats: {}, detailInc: 0, detailOut: 0, hasSummary: false };
      const st = { inc: 0, out: 0, bal: 0, cats: {}, incCats: {}, detailInc: 0, detailOut: 0, hasSummary: false };
      for (const t of store.transactions || []) {
        if (!t.date || t.date.slice(0, 7) !== ym) continue;
        if (t.type === "in") {
          st.detailInc += +t.amount || 0;
          // 老数据收入分类写死为「收入」，统一归入「其他」
          const c = t.category && t.category !== "收入" ? t.category : "其他";
          st.incCats[c] = (st.incCats[c] || 0) + (+t.amount || 0);
        } else {
          st.detailOut += +t.amount || 0;
          st.cats[t.category || "其他"] = (st.cats[t.category || "其他"] || 0) + (+t.amount || 0);
        }
      }
      const summary = (store.financeSummaries || {})[ym];
      if (summary && (summary.totalIncome !== undefined || summary.totalExpense !== undefined)) {
        st.inc = Math.max(0, Number(summary.totalIncome) || 0);
        st.out = Math.max(0, Number(summary.totalExpense) || 0);
        st.hasSummary = true;
      } else {
        st.inc = st.detailInc;
        st.out = st.detailOut;
      }
      st.bal = Engine.r1(st.inc - st.out);
      return st;
    },
    /* 把 {分类: 金额} 转成按金额降序的 [{k, v}]。
     * 分类占比要看「谁花得最多」，字典序会把最大的一类排到后面，读起来别扭。
     * 金额相同时按分类名排序，保证顺序稳定（可测）。 */
    sortCatEntries(map) {
      return Object.keys(map || {})
        .map((k) => ({ k, v: map[k] }))
        .sort((a, b) => (b.v - a.v) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
    },

    budgetLeft(store, ym) {
      const b = (store.budgets || {})[ym];
      if (typeof b !== "number") return null;
      return Engine.r1(b - Engine.financeStats(store, ym).out);
    },

    /* ============ 展示数据 ============ */
    // 月历热力图：返回 [{date, day, done, total, pct, isToday}]，从周日开始排 7 列
    monthHeatmap(store, ym) {
      const p = Engine.parseMonth(ym); if (!p) return [];
      const days = Engine.daysInMonth(p.y, p.m);
      const logs = store.habitLogs || {};
      const ctx = Engine.habitCtx(store);
      const now = new Date();
      const todayStr = Engine.ymd(now);
      const out = [];
      for (let d = 1; d <= days; d++) {
        const ds = Engine.monthKey(p.y, p.m) + "-" + String(d).padStart(2, "0");
        let done = 0, dueCount = 0;
        const dayHabits = Engine.habitsOn(store, ds, ctx);
        const marks = dayHabits.map((h) => {
          const v = logs[h.id] ? logs[h.id][ds] : undefined;
          const isDone = Engine.isDoneVal(v);
          const realMiss = Engine.isMissVal(v);
          const due = Engine.isHabitDue(h, ds, logs[h.id], Engine.habitFrom(h, ctx));
          if (due) dueCount++;
          /* 过期（早于今天）且没打卡 → 自动标 ×；只用于显示，不写数据，仍可补卡。
           * 只对「启用中 + 当天应做」的习惯生效：自动 × 是催办，针对你当下承诺今天要做的事。
           * 历史习惯不能这么标——导入的数据里没记录的日子，往往只是那天压根没有这个任务
           * （滴答清单的重复任务只在被排期的日子生成实例），画成红叉等于凭空造假漏打卡。
           * 排程不该做的日子同理：不催办、不扣分，界面画灰点（off）。 */
          const autoMiss = due && Engine.isActiveHabit(h) && !isDone && !realMiss && ds < todayStr;
          if (isDone) done++;
          return {
            /* 编号 = 今日页进行中列表里的序号；已归档的习惯没有编号，返回 0 → 界面画圆点 */
            idx: ctx.aim[h.id] || 0, name: h.name, id: h.id,
            historical: !Engine.isActiveHabit(h),
            due, off: !due && !isDone,
            done: isDone, miss: realMiss || autoMiss, auto: autoMiss
          };
        });
        /* 分母只算「应做格」：隔天 / 每周 N 次的习惯在不该做的日子不进分母。
         * 非应做日的补卡仍然算完成（done 可以大于分母，比例封顶 1）。 */
        const pct = dueCount ? Math.min(1, done / dueCount) : (done > 0 ? 1 : 0);
        /* 色阶按「完成比例」而不是「完成个数」分档：
         * 原来用 Math.min(done,3) 取档，习惯超过 3 个以后「9 个里做了 3 个」也会满色，
         * 显示成「全完成」。分档与图例文案（部分 / 过半 / 全完成）严格对应。 */
        const level = done === 0 ? 0 : (pct <= 0.5 ? 1 : (pct < 1 ? 2 : 3));
        out.push({
          date: ds, day: d,
          done, total: dueCount,
          marks, level,
          pct,
          isToday: ds === todayStr
        });
      }
      return out;
    },
    // 最近 n 周综合分趋势（升序）
    recentWeekScores(store, n) {
      const out = [];
      for (const wk in (store.weekScores || {})) {
        const v = Engine.weekAvgScore(store, wk);
        if (v !== null) out.push({ wk, score: v });
      }
      out.sort((a, b) => (a.wk < b.wk ? -1 : 1));
      return out.slice(-(n || 12));
    },

    /* ============ 年度热力图（GitHub contribution 风格） ============ */
    yearHeatmap(store, y) {
      const logs = store.habitLogs || {};
      const ctx = Engine.habitCtx(store);
      const todayStr = Engine.today();
      const start = new Date(y, 0, 1);
      const end = new Date(y, 11, 31);
      const firstDow = (start.getDay() + 6) % 7; // 0=周一
      let col = [];
      for (let i = 0; i < firstDow; i++) col.push(null);
      const cols = [];
      let doneDays = 0, totalDone = 0, maxPerDay = 0, totalSlots = 0;
      const dayCount = {}; // 每日完成数（用于连续天数统计）
      const seenIds = new Set();   // 这一年里出现过的习惯（含已归档的历史习惯）
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const ds = Engine.ymd(d);
        let done = 0, dueCount = 0;
        const dayHabits = Engine.habitsOn(store, ds, ctx);
        for (const h of dayHabits) {
          seenIds.add(h.id);
          if (Engine.isDoneVal(logs[h.id] && logs[h.id][ds])) done++;
          if (Engine.isHabitDue(h, ds, logs[h.id], Engine.habitFrom(h, ctx))) dueCount++;
        }
        const isFuture = ds > todayStr;
        /* 分母是「逐日应做格之和」：历史习惯只在自身存在期内占名额，排程不该做的日子也不算 */
        if (!isFuture) totalSlots += dueCount;
        col.push({ date: ds, day: d.getDate(), done, total: dueCount, isToday: ds === todayStr, isFuture });
        dayCount[ds] = done;
        if (!isFuture) {
          totalDone += done;
          if (done > 0) doneDays++;
          if (done > maxPerDay) maxPerDay = done;
        }
        if (d.getDay() === 6) { while (col.length < 7) col.push(null); cols.push(col); col = []; }
      }
      if (col.length) { while (col.length < 7) col.push(null); cols.push(col); }
      // 月份标签：每列第一个有内容的单元格的月份（仅记录首次出现的月份）
      const monthPos = [];
      cols.forEach((c, i) => {
        const first = c.find((x) => x);
        if (first) {
          const m = +first.date.slice(5, 7);
          if (!monthPos.some((p) => p.m === m)) monthPos.push({ m, i });
        }
      });
      // 最长连续打卡（截至今天的连续天数 + 历史最长）
      let curStreak = 0, bestStreak = 0;
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const ds = Engine.ymd(d);
        if (ds > todayStr) break;
        if (dayCount[ds] > 0) { curStreak++; bestStreak = Math.max(bestStreak, curStreak); }
        else curStreak = 0;
      }
      return {
        y, cols, monthPos,
        stats: {
          doneDays,
          totalDone,
          /* 分母是「逐日名额之和」而不是 天数×习惯数：历史习惯只在自身存在期内占名额 */
          effectiveSlots: totalSlots,
          rate: totalSlots ? Math.round((totalDone / totalSlots) * 100) : 0,
          maxPerDay,
          curStreak,
          bestStreak,
          habits: seenIds.size
        }
      };
    }
  };

  global.Engine = Engine;
  // node 端复用（server 一致性测试等）
  if (typeof module !== "undefined" && module.exports) module.exports = Engine;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.engine", ["core.rules", "domain.schedule"], Engine);
})(typeof window !== "undefined" ? window : global);

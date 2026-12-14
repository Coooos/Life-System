/* engine.js — 生活系统纯函数层（评分 / 统计 / 约束 / 日期）
 * 依赖：rules-config.js 的 RULES；不依赖 DOM / Vue，可被 test.html 与 node 测试
 */
(function (global) {
  "use strict";
  const R = global.RULES;

  const Engine = {
    /* ============ 日期 / ISO 周（与 C++ 版口径一致） ============ */
    today() { const d = new Date(); return Engine.ymd(d); },
    ymd(d) {
      const p = (n) => String(n).padStart(2, "0");
      return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    },
    monthKey(y, m) { return y + "-" + String(m).padStart(2, "0"); },
    currentMonthKey() { const d = new Date(); return Engine.monthKey(d.getFullYear(), d.getMonth() + 1); },
    parseMonth(ym) {
      const m = /^(\d{4})-(\d{2})$/.exec(ym || "");
      return m ? { y: +m[1], m: +m[2] } : null;
    },
    shiftMonth(ym, delta) {
      const p = Engine.parseMonth(ym); if (!p) return ym;
      const dt = new Date(p.y, p.m - 1 + delta, 1);
      return Engine.monthKey(dt.getFullYear(), dt.getMonth() + 1);
    },
    daysInMonth(y, m) { return new Date(y, m, 0).getDate(); },
    isValidDate(s) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
      if (!m) return false;
      const y = +m[1], mo = +m[2], d = +m[3];
      if (y < 1970 || mo < 1 || mo > 12 || d < 1) return false;
      return d <= Engine.daysInMonth(y, mo);
    },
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
    weekdayLabel(date) {
      if (!Engine.isValidDate(date)) return "";
      const LAB = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
      const d = new Date(date + "T00:00:00").getDay(); // 0=周日…6=周六
      return LAB[(d + 6) % 7];
    },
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
    /* 日期字符串平移 N 天 */
    shiftDateDays(date, n) {
      if (!Engine.isValidDate(date)) return date;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      const dt = new Date(+m[1], +m[2] - 1, +m[3] + n);
      return Engine.ymd(dt);
    },

    /* ============ 打卡状态（三态） ============
     * 存储值：true/"done"=✓完成，"miss"=×未完成，不存在=空（未到/未记）
     */
    isDoneVal(v) { return v === true || v === "done"; },
    isMissVal(v) { return v === "miss"; },

    /* ============ 约束 ============ */
    /* 占名额 = 启用且未归档（归档时已顺手置 active=false，这里再兜一层，防脏数据） */
    activeHabitCount(store) { return ((store && store.habits) || []).filter((h) => h.active && !h.archived).length; },
    canAddHabit(store) { return Engine.activeHabitCount(store) < R.MAX_HABITS; },
    canAddGoal(store, ym) { return ((store.goals || {})[ym] || []).length < R.MAX_GOALS; },

    /* ============ 习惯三态（启用 / 停用 / 归档） ============
     * 语义：
     *   启用 active:true                  → 出现在今日打卡列表，占名额，参与统计
     *   停用 active:false, archived:false  → 不在今日列表、不占名额，**仍参与历史统计**
     *                                        （否则本月停用一下，上个月的热力图就整片空白）
     *   归档 archived:true                 → 封存：不进列表、不占名额、不参与统计；
     *                                        打卡记录仍在库里，恢复后原样回来
     * 纯函数，只读，可单测。 */
    habitBuckets(store) {
      const all = (store && store.habits) || [];
      return {
        active: all.filter((h) => h.active && !h.archived),
        idle: all.filter((h) => !h.active && !h.archived),
        archived: all.filter((h) => !!h.archived)
      };
    },
    /* 参与统计的习惯 = 非归档（启用 + 停用都算，历史不能因为停用而消失）。
     * 注意：这只是「候选池」，具体某一天算不算还要看 habitOn / habitsOn —— 见下。 */
    statHabits(store) { return ((store && store.habits) || []).filter((h) => !h.archived); },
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
          from: explicitFrom || current.from || (h.active ? today : null),
          to: explicitTo || current.to || today
        };
      }
      return out;
    },
    /* 逐日循环用的预计算结果，避免每天重排一遍日志键。
     * habits —— 非归档清单；ranges —— 各习惯存在期；aim —— 启用习惯的编号表 */
    habitCtx(store) {
      const habits = Engine.statHabits(store);
      const aim = {};
      habits.filter((h) => h.active).forEach((h, i) => { aim[h.id] = i + 1; });
      return { habits, ranges: Engine.habitRanges(store), aim };
    },
    /* 某一天参与统计的习惯。三类区别对待：
     *   归档 archived —— 永不参与（封存）
     *   启用 active   —— 始终参与（这是你当前的承诺，没打卡就该算 miss）
     *   停用 !active  —— 只在自身存在期内参与
     * 只有「停用」背着历史包袱，所以只有它按存在期收窄：
     * 否则导入 3 年前的历史习惯，会把之后每个月的分母全部撑大、习惯分集体塌方。 */
    habitsOn(store, ymd, ctx) {
      const c = ctx || Engine.habitCtx(store);
      const today = Engine.today();
      return c.habits.filter((h) => {
        const r = c.ranges[h.id];
        /* 起点：有记录就从首次打卡日算起；还没打过卡的启用习惯从今天算起。
         * 不能往前无限延伸——否则新加的习惯会把过去所有月份都画成 miss 红叉。 */
        const from = r ? r.from : (h.active ? today : null);
        if (!from || ymd < from) return false;
        /* 止点：启用中的持续在场；有明确 validTo 时也必须遵守。 */
        return h.active && !h.validTo || (r.to && ymd <= r.to);
      });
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
    /* 设置归档标记（纯函数，返回新数组，不改入参）；归档时顺手置 active=false。
     * 第一个参数既接受 store（{habits:[]}）也接受习惯数组本身，避免调用时传错形状。 */
    setHabitArchived(storeOrList, id, archived) {
      const list = Array.isArray(storeOrList) ? storeOrList : ((storeOrList && storeOrList.habits) || []);
      return list.map((h) =>
        h.id === id ? Object.assign({}, h, { archived: !!archived, active: archived ? false : h.active }) : h
      );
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
    // 习惯培养度 0-10 = 当月完成率*10（当月只统计到今天）
    habitScore(store, ym) {
      const p = Engine.parseMonth(ym); if (!p) return 0;
      const ctx = Engine.habitCtx(store);
      const now = new Date();
      const maxDay = (p.y === now.getFullYear() && p.m === now.getMonth() + 1)
        ? now.getDate() : Engine.daysInMonth(p.y, p.m);
      if (maxDay < 1) return 0;
      let done = 0, total = 0;
      const logs = store.habitLogs || {};
      for (let d = 1; d <= maxDay; d++) {
        const ds = Engine.monthKey(p.y, p.m) + "-" + String(d).padStart(2, "0");
        /* 分母只算当天「在场」的习惯：启用的 + 停用但处于自身存在期内的 */
        for (const h of Engine.habitsOn(store, ds, ctx)) {
          if (Engine.isDoneVal(logs[h.id] && logs[h.id][ds])) done++;
          total++;
        }
      }
      return total ? Engine.r1((done / total) * 10) : 0;
    },
    // 月评分 = 周均*60% + 目标*20% + 习惯*20%（权重读 settings）
    monthScore(store, ym) {
      const w = store.settings && store.settings.weights
        ? store.settings.weights : R.WEIGHTS;
      const a = Engine.monthWeekAvg(store, ym) || 0;
      const g = Engine.goalScore(store, ym);
      const h = Engine.habitScore(store, ym);
      return Engine.r1((a * w.week + g * w.goal + h * w.habit) / 100);
    },

    /* ============ 统计 ============ */
    monthHabitRate(store, ym) { return Engine.habitScore(store, ym) * 10; },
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
        let done = 0;
        const dayHabits = Engine.habitsOn(store, ds, ctx);
        const marks = dayHabits.map((h) => {
          const v = logs[h.id] ? logs[h.id][ds] : undefined;
          const isDone = Engine.isDoneVal(v);
          const realMiss = Engine.isMissVal(v);
          /* 过期（早于今天）且没打卡 → 自动标 ×；只用于显示，不写数据，仍可补卡。
           * 只对「启用中」的习惯生效：自动 × 是催办，针对你当下承诺每天做的事。
           * 历史习惯不能这么标——导入的数据里没记录的日子，往往只是那天压根没有这个任务
           * （滴答清单的重复任务只在被排期的日子生成实例），画成红叉等于凭空造假漏打卡。 */
          const autoMiss = h.active && !isDone && !realMiss && ds < todayStr;
          if (isDone) done++;
          return {
            /* 编号 = 今日页启用列表里的序号；停用/归档过的习惯没有编号，返回 0 → 界面画圆点 */
            idx: ctx.aim[h.id] || 0, name: h.name, id: h.id,
            historical: !h.active,
            done: isDone, miss: realMiss || autoMiss, auto: autoMiss
          };
        });
        const pct = dayHabits.length ? done / dayHabits.length : 0;
        /* 色阶按「完成比例」而不是「完成个数」分档：
         * 原来用 Math.min(done,3) 取档，习惯超过 3 个以后「9 个里做了 3 个」也会满色，
         * 显示成「全完成」。分档与图例文案（部分 / 过半 / 全完成）严格对应。 */
        const level = done === 0 ? 0 : (pct <= 0.5 ? 1 : (pct < 1 ? 2 : 3));
        out.push({
          date: ds, day: d,
          done, total: dayHabits.length,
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
      const seenIds = new Set();   // 这一年里出现过的习惯（含已停用的历史习惯）
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const ds = Engine.ymd(d);
        let done = 0;
        const dayHabits = Engine.habitsOn(store, ds, ctx);
        for (const h of dayHabits) {
          seenIds.add(h.id);
          if (Engine.isDoneVal(logs[h.id] && logs[h.id][ds])) done++;
        }
        const isFuture = ds > todayStr;
        if (!isFuture) totalSlots += dayHabits.length;
        col.push({ date: ds, day: d.getDate(), done, total: dayHabits.length, isToday: ds === todayStr, isFuture });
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
      // 截至今天的已过天数（用于完成率）
      const today = new Date();
      const daysElapsed = Math.max(1, Math.min(365, Math.round((today - start) / 864e5) + 1));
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
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.engine", ["core.rules"], Engine);
})(typeof window !== "undefined" ? window : global);

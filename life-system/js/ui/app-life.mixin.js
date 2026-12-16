/* app-life.mixin.js — 生活页 mixin（从 app.js 拆出，逻辑逐字未改）
 * 归属：打卡 / 目标 / 周复盘 / 趣事 / 月总结 / 年度热力图 的状态、计算与方法
 * 依赖：engine.js / store.js；挂到 window.LifeMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;

  /* ---- 评分趋势折线图（纯 SVG，不引图表库）----
   * buildTrendChart(items)：items = [{key,label,score|null,cur}]，按序等距排布；
   * score 为 null 的格跳过：折线/面积只连相邻有值点（“平线略过”），数值标在点上方。 */
  function buildTrendChart(items) {
    const W = 560, H = 212, L = 36, R = 14, T = 26, B = 38;
    const vals = items.filter((t) => t.score !== null).map((t) => t.score);
    if (!vals.length) return { has: false };
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max(0.8, (hi - lo) * 0.3);
    let yMin = Math.max(0, Math.floor(lo - pad));
    let yMax = Math.min(10, Math.ceil(hi + pad));
    if (yMax - yMin < 2) { yMin = Math.max(0, yMin - 1); yMax = Math.min(10, yMin + 2); }
    const plotW = W - L - R, plotH = H - T - B;
    const X = (i) => L + (i + 0.5) * plotW / items.length;
    const Y = (v) => T + plotH - (v - yMin) / (yMax - yMin) * plotH;
    const baseY = T + plotH;
    const f = (n) => Math.round(n * 10) / 10;
    /* 网格：0–10 内取整数刻度，跨度大时步长 2，最多 5 条 */
    const step = (yMax - yMin) > 4 ? 2 : 1;
    const grid = [];
    for (let v = yMin; v <= yMax; v += step) {
      grid.push({ y: f(Y(v)), x1: L, x2: f(W - R), tx: 4, ty: f(Y(v) + 4), label: String(v) });
    }
    const segs = [], areas = [], points = [], xl = [];
    let xs = [], ys = [];
    const closeArea = () => {
      if (!xs.length) return;
      let d = "M" + f(xs[0]) + "," + baseY + " L" + f(xs[0]) + "," + f(ys[0]);
      for (let k = 1; k < xs.length; k++) d += " L" + f(xs[k]) + "," + f(ys[k]);
      d += " L" + f(xs[xs.length - 1]) + "," + baseY + " Z";
      areas.push(d);
      xs = []; ys = [];
    };
    items.forEach((t, i) => {
      const x = f(X(i));
      xl.push({ x, y: baseY + 21, label: t.label, cur: !!t.cur });
      if (t.score !== null) {
        const y = f(Y(t.score));
        points.push({ x, y, label: t.score.toFixed(1), cur: !!t.cur });
        if (!xs.length) segs.push("M" + x + "," + y);
        else segs[segs.length - 1] += " L" + x + "," + y;
        xs.push(x); ys.push(y);
      } else {
        closeArea();
      }
    });
    closeArea();
    return { has: true, grid, segs, areas, points, xl };
  }
  /* 周趋势 X 轴标签：该周周一日期（M/D，去前导零） */
  function weekTrendLabel(wk) {
    const m = /^(\d{4})-W(\d{2})$/.exec(wk || ""); if (!m) return wk;
    const d = E.mondayOfWeek(+m[1], +m[2]); // YYYY-MM-DD
    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
    return p ? (+p[2]) + "/" + (+p[3]) : d;
  }
  /* 月趋势 X 轴标签：跨年月份 "25/12"，当年月份 "10月"（去前导零） */
  function monthTrendLabel(ym, cur) {
    return ym.slice(0, 4) !== cur.slice(0, 4) ? ym.slice(2, 4) + "/" + ym.slice(5, 7) : (+ym.slice(5, 7)) + "月";
  }
  /* 本月每日打卡折线：X = 当月每一天，Y = 当天完成习惯的比例（0–100%）
     未来日期跳过（折线在该处断开），今天高亮并标数值
     days: E/Dash.habitDaily 输出 [{ day, date, weekday, week, done, total, pct, isToday, isFuture }] */
  function buildDailyChart(days) {
    const W = 560, H = 184, L = 34, R = 14, T = 24, B = 34;
    const past = days.filter((d) => !d.isFuture);
    if (!past.length || !past.some((d) => d.total > 0)) return { has: false };
    const plotW = W - L - R, plotH = H - T - B, N = days.length;
    const baseY = T + plotH;
    const f = (n) => Math.round(n * 10) / 10;
    const X = (i) => L + (i + 0.5) * plotW / N;
    const Y = (v) => T + plotH - Math.min(1, Math.max(0, v)) * plotH;
    const grid = [0, 0.5, 1].map((v) => ({ y: f(Y(v)), x1: L, x2: f(W - R), tx: 3, ty: f(Y(v) + 4), label: Math.round(v * 100) + "%" }));
    const segs = [], areas = [], points = [], xl = [];
    let xs = [], ys = [];
    const closeArea = () => {
      if (!xs.length) return;
      let d = "M" + f(xs[0]) + "," + baseY + " L" + f(xs[0]) + "," + f(ys[0]);
      for (let k = 1; k < xs.length; k++) d += " L" + f(xs[k]) + "," + f(ys[k]);
      d += " L" + f(xs[xs.length - 1]) + "," + baseY + " Z";
      areas.push(d); xs = []; ys = [];
    };
    days.forEach((d, i) => {
      const x = f(X(i));
      if (d.day === 1 || d.day % 5 === 0 || d.isToday) {
        xl.push({ x, y: baseY + 20, label: String(d.day), cur: d.isToday });
      }
      if (d.isFuture) { closeArea(); return; }
      const y = f(Y(d.pct));
      points.push({
        x, y, pct: d.pct, today: d.isToday, full: d.pct === 1 && d.total > 0, zero: d.pct === 0,
        tip: d.date + " · 完成 " + d.done + "/" + d.total + (d.total ? "（" + Math.round(d.pct * 100) + "%）" : "（无习惯）")
      });
      if (!xs.length) segs.push("M" + x + "," + y);
      else segs[segs.length - 1] += " L" + x + "," + y;
      xs.push(x); ys.push(y);
    });
    closeArea();
    /* 数值标签只给今天（31 个标签会互相压住）；贴顶时下移防止出画布 */
    const labels = points.filter((p) => p.today).map((p) => ({
      x: p.x, y: Math.max(12, p.y - 10), v: Math.round(p.pct * 100) + "%", cur: true
    }));
    return { has: true, grid, segs, areas, points, labels, xl };
  }

  window.LifeMixin = {
    data() {
      const today = E.today();
      return {
        cYM: E.currentMonthKey(),
        gYM: E.currentMonthKey(),
        wKey: E.currentWeekKey(),
        mYM: E.currentMonthKey(),
        yYM: String(new Date().getFullYear()),
        yearOpen: true,        // 有历史导入时直接展示年度打卡大图，避免历史记录被藏起来
        selDate: today,
        hf: { name: "", group: "健康", validFrom: "", validTo: "", schedType: "daily", schedN: 2 },
        gf: { text: "", prio: "中", dueDate: "" },
        ygf: { text: "" },
        goalAdding: false,      // 本月目标“添加表单”展开态
        yearAdding: false,      // 年度目标“添加表单”展开态
        yArchOpen: false,       // 年度目标“已归档”折叠区展开态
        ff: { date: today, content: "", tags: "" },
        funFilter: "",
        funScope: "month",     // 复盘页趣事卡：month=跟随锚点月份 | all=全部历史
        editingId: null,       // 正在编辑的趣事 id
        ed: { date: "", content: "", tags: "" },
        weekDraft: null,
        monthDraft: { h: "", s: "", p: "", score: null }
      };
    },

    computed: {
      heatmapCells() {
        const p = E.parseMonth(this.cYM); if (!p) return [];
        const cells = E.monthHeatmap({ habits: this.habits, habitLogs: this.habitLogs }, this.cYM);
        const offset = (new Date(p.y, p.m - 1, 1).getDay() + 6) % 7;
        const out = [];
        for (let i = 0; i < offset; i++) out.push({ blank: true, i });
        cells.forEach((c) => out.push(c));
        return out;
      },
      /* 从所有打卡记录推导可回看的月份，供热力图快速跳转。 */
      historyMonths() {
        const set = new Set();
        Object.values(this.habitLogs || {}).forEach((days) => {
          Object.keys(days || {}).forEach((d) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d)) set.add(d.slice(0, 7)); });
        });
        return [...set].sort();
      },
      historyYears() {
        return [...new Set(this.historyMonths.map((ym) => ym.slice(0, 4)))].sort();
      },
      historyRange() {
        const ms = this.historyMonths;
        return ms.length ? { from: ms[0], to: ms[ms.length - 1] } : null;
      },
      historyDoneTotal() {
        let n = 0;
        Object.values(this.habitLogs || {}).forEach((days) => Object.values(days || {}).forEach((v) => { if (E.isDoneVal(v)) n++; }));
        return n;
      },
      checkinRate() {
        return E.monthHabitRate({ habits: this.habits, habitLogs: this.habitLogs }, this.cYM);
      },
      /* 习惯统计上下文（存在期等）缓存一份：强度分与应做日判定都要用，别在 v-for 里反复重算 */
      habitCtxNow() {
        return E.habitCtx({ habits: this.habits, habitLogs: this.habitLogs });
      },
      /* 全部习惯此刻的平均强度分（0~1）——今日页顶部与行动中心展示 */
      strengthNow() {
        const ctx = this.habitCtxNow;
        const list = ctx.habits;
        if (!list.length) return 0;
        let sum = 0, n = 0;
        list.forEach((h) => {
          const from = E.habitFrom(h, ctx);
          if (!from) return;
          sum += E.habitStrengthRun({ habits: this.habits, habitLogs: this.habitLogs }, h.id, E.today(), ctx).value;
          n++;
        });
        return n ? sum / n : 0;
      },
      strengthPct() { return Math.round(this.strengthNow * 100); },
      goalsOfMonth() {
        const list = this.goals[this.gYM] || [];
        // 自动排序：未完成置顶，已完成沉底；各自保持原添加顺序
        return [...list.filter((g) => window.Engine.goalProgress(g) < 1), ...list.filter((g) => window.Engine.goalProgress(g) >= 1)];
      },
      goalStats() {
        const gs = this.goalsOfMonth;
        const done = gs.filter((g) => window.Engine.goalProgress(g) >= 1).length;
        const avg = gs.length ? Math.round(gs.reduce((sum, g) => sum + window.Engine.goalRatingScore(g), 0) / gs.length) : 0;
        return { done, total: gs.length, avg, pct: gs.length ? done / gs.length : 0 };
      },
      yearGoalsOfYear() {
        // 仅显示当前所选年份（yYM）且未归档的年度目标；归档的进下方「已归档」
        // 排序：未评价 → 不合格 → 合格 → 良好 → 优秀（做得不好的在前，优秀的沉底）
        // 同档按最近评价时间倒序（刚点过的排最前）；都未评价则保持添加顺序
        const scoreOf = (g) => (g.rating && R.GOAL_RATINGS[g.rating] !== undefined ? R.GOAL_RATINGS[g.rating] : -1);
        return this.yearGoals
          .filter((g) => String(g.yr) === this.yYM && !g.archived)
          .sort((a, b) => {
            const sa = scoreOf(a), sb = scoreOf(b);
            if (sa !== sb) return sa - sb;
            if (!a.rating) return 0;
            return (b.ratedAt || 0) - (a.ratedAt || 0);
          });
      },
      /* 已归档年度目标 = 手动归档 + 已过完年份自动归档（yr < 当前年），记录都保留 */
      yearGoalArchived() {
        const curYear = new Date().getFullYear();
        return this.yearGoals
          .filter((g) => g.archived || Number(g.yr) < curYear)
          .sort((a, b) => Number(b.yr) - Number(a.yr));
      },
      yearGoalStats() {
        const list = this.yearGoalsOfYear;
        const done = list.filter((g) => g.done).length;
        const avg = list.length
          ? Math.round(list.reduce((sum, g) => sum + (g.done ? ((R.GOAL_RATINGS || {})[g.rating] !== undefined ? R.GOAL_RATINGS[g.rating] : 80) : 0), 0) / list.length)
          : 0;
        return { done, total: list.length, avg, pct: list.length ? done / list.length : 0 };
      },
      canAddYear() { return this.yearGoals.length < this.MAX_YEAR_GOALS; },
      // 进度横幅鼓励文案（随完成进度变化，增加温度）
      goalEncourage() {
        const t = this.goalStats;
        if (!t.total) return "设定本月第一个目标";
        if (t.pct >= 1) return "全部完成，太棒了！🎉";
        if (t.done > 0) return "已完成 " + t.done + " 个，继续保持～";
        return "新的一月，从第一个目标开始";
      },
      weekDims() { return this.settings.weekDims; },
      weekRange() {
        const m = /^(\d{4})-W(\d{2})$/.exec(this.wKey);
        return m ? E.mondayOfWeek(+m[1], +m[2]) : "";
      },
      /* 周评分统一按 10 分制展示（每颗星 2 分）。存储本来就是 0–10，界面不再 ÷2。 */
      weekAuto() {
        if (!this.weekDraft) return null;
        const dims = this.weekDims.map((d) => +this.weekDraft.dims[d] || 0).filter((v) => v > 0);
        if (!dims.length) return null;
        return E.r1((dims.reduce((a, b) => a + b, 0) / dims.length) * 2);
      },
      weekSavedScore() {
        const v = E.weekTotalScore({ weekScores: this.weekScores, weekSummaries: this.weekSummaries, settings: this.settings }, this.wKey);
        return v === null ? null : E.r1(v);
      },
      previousWeekScore() {
        const v = E.weekTotalScore({ weekScores: this.weekScores, weekSummaries: this.weekSummaries, settings: this.settings }, E.shiftWeek(this.wKey, -1));
        return v === null ? null : E.r1(v);
      },
      reviewScoreDelta() {
        if (this.weekSavedScore === null || this.previousWeekScore === null) return null;
        return E.r1(this.weekSavedScore - this.previousWeekScore);
      },
      reviewMissingDims() {
        if (!this.weekDraft) return this.weekDims.length;
        return this.weekDims.filter((d) => !(+this.weekDraft.dims[d] > 0)).length;
      },
      reviewPointReady() {
        const ref = "week@" + this.wKey;
        return !(this.pointLogs || []).some((l) => l && l.ref === ref);
      },
      reviewPointValue() { return R.POINTS.weekReview; },
      recentWeeks() {
        return E.recentWeekScores({ weekScores: this.weekScores, settings: this.settings }, 8);
      },
      /* 近 8 自然周评分趋势：无评分周 score=null，折线直接略过（不置 0、不断开） */
      weekTrend() {
        const cur = E.currentWeekKey(), n = 8, items = [];
        for (let i = 0; i < n; i++) {
          const wk = E.shiftWeek(cur, -(n - 1 - i)); // i=0 最旧（左）→ i=7 当前周（右）
          items.push({
            key: wk,
            label: weekTrendLabel(wk),
            score: E.weekAvgScore({ weekScores: this.weekScores, settings: this.settings }, wk),
            cur: wk === cur
          });
        }
        return buildTrendChart(items);
      },
      /* 近 12 自然月评分趋势：手动评分优先；无手动评分时回退自动加权分；
         一个月完全没有周评分/目标/习惯记录时视为“没有评分”，折线略过该月 */
      monthTrend() {
        const cur = E.currentMonthKey(), n = 12, items = [];
        for (let i = 0; i < n; i++) {
          const ym = E.shiftMonth(cur, -(n - 1 - i)); // i=0 最旧（左）→ i=11 当前月（右）
          const s = this.monthSummaries[ym] || {};
          const manual = (s.score !== null && s.score !== undefined) ? Number(s.score) : null;
          const store = {
            habits: this.habits, habitLogs: this.habitLogs,
            goals: this.goals, weekScores: this.weekScores, settings: this.settings
          };
          const weekAvg = E.monthWeekAvg(store, ym);
          const hasGoals = ((this.goals || {})[ym] || []).length > 0;
          const hScore = E.habitScore(store, ym);
          let score = null;
          if (manual !== null) score = manual;
          else if (weekAvg !== null || hasGoals || hScore > 0) score = E.monthScore(store, ym);
          items.push({ key: ym, label: monthTrendLabel(ym, cur), score, cur: ym === cur });
        }
        return buildTrendChart(items);
      },
      yearData() {
        return E.yearHeatmap({ habits: this.habits, habitLogs: this.habitLogs }, +this.yYM);
      },
      /* 本月每日打卡折线：直接用仪表盘 already 算好的 daily（当月每天的比例），不重复统计 */
      monthDailyChart() {
        return buildDailyChart((this.dash && this.dash.habits.daily) || []);
      },
      // 本月是否完全空白（无习惯、无目标、无评分）→ 顶部横条走空态
      monthEmpty() {
        return !this.activeHabits.length && !this.goalsOfMonth.length && this.overview.score === 0;
      },
      overview() {
        const g = this.goalStats;
        return {
          score: E.monthScore({
            habits: this.habits, habitLogs: this.habitLogs,
            goals: this.goals, weekScores: this.weekScores,
            settings: this.settings
          }, this.mYM),
          a: E.monthWeekAvg({ weekScores: this.weekScores, settings: this.settings }, this.mYM) || 0,
          g: E.goalScore({ goals: this.goals }, this.mYM),
          h: E.habitScore({ habits: this.habits, habitLogs: this.habitLogs }, this.mYM),
          rate: E.monthHabitRate({ habits: this.habits, habitLogs: this.habitLogs }, this.mYM),
          strength: this.strengthNow,
          goalDone: g.done, goalTotal: g.total,
          w: this.settings.weights
        };
      },
      funList() {
        const ym = this.funFilter || this.anchorYM;
        let list = this.funEvents.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
        if (ym) list = list.filter((e) => e.date.slice(0, 7) === ym);
        return list.slice(0, 30);
      },
      /* 行动中心用的趣事列表：默认跟随锚点月份取最近 5 条；切到全部时按日期倒序取最近 100 条 */
      centerFunList() {
        const sorted = this.funEvents
          .slice()
          .sort((a, b) => (a.date === b.date ? (a.id < b.id ? 1 : -1) : (a.date < b.date ? 1 : -1)));
        const list = this.funScope === "all"
          ? sorted
          : sorted.filter((e) => e.date.slice(0, 7) === this.anchorYM);
        return list.slice(0, this.funScope === "all" ? 100 : 5);
      },
      /* 标题用的数量：当前范围下有多少条 */
      centerFunTotal() {
        if (this.funScope === "all") return this.funEvents.length;
        return this.funEvents.filter((e) => e.date.slice(0, 7) === this.anchorYM).length;
      },
      centerFunLabel() {
        return this.funScope === "all" ? "全部" : this.anchorYM;
      }
    },

    methods: {
      /* ---- 保存（生活侧数据） ---- */
      saveGoals() { S.save("goals", this.goals); },
      saveWeeks() { S.save("weekScores", this.weekScores); S.save("weekSummaries", this.weekSummaries); },
      saveMonths() { S.save("monthSummaries", this.monthSummaries); },
      saveFuns() { S.save("funEvents", this.funEvents); },

      /* ---- 打卡（日期统一走全局时间锚点） ---- */
      selectDate(d) { this.setAnchorDate(d); },
      shiftC(d) { this.shiftAnchorMonth(d); },
      isDone(id) { return E.isDoneVal(this.habitLogs[id] && this.habitLogs[id][this.selDate]); },
      isDoneToday(id) { return E.isDoneVal(this.habitLogs[id] && this.habitLogs[id][E.today()]); },
      toggleTodayHabit(id) {
        const selected = this.selDate;
        const wasDone = this.isDoneToday(id);
        const habit = this.activeHabits.find((h) => h.id === id);
        this.selDate = E.today();
        this.toggleHabit(id);
        this.selDate = selected;
        if (habit && this.flash) this.flash(wasDone ? "已取消打卡：" + habit.name : "已完成：" + habit.name);
      },
      isMissHabit(id) { return E.isMissVal(this.habitLogs[id] && this.habitLogs[id][this.selDate]); },
      // ✓ 按钮：已完成再点取消，否则记完成（同时清掉 ×）
      toggleHabit(id) {
        if (!this.habitLogs[id]) this.habitLogs[id] = {};
        if (this.isDone(id)) delete this.habitLogs[id][this.selDate];
        else { this.habitLogs[id][this.selDate] = true; this.awardCheckin(id, this.selDate); }
        this.saveLogs();
      },
      // × 按钮：已打叉再点取消，否则记未完成（同时清掉 ✓）
      toggleMissHabit(id) {
        if (!this.habitLogs[id]) this.habitLogs[id] = {};
        if (this.isMissHabit(id)) delete this.habitLogs[id][this.selDate];
        else this.habitLogs[id][this.selDate] = "miss";
        this.saveLogs();
      },
      /* 热力图数字位三态循环：空 → ✓完成 → ×未完成 → 空
       * 过期自动 × 的格子真实为空，点一下即补卡为 ✓ */
      setHabitDay(id, date, ev) {
        if (ev) ev.stopPropagation();
        if (!this.habitLogs[id]) this.habitLogs[id] = {};
        const v = this.habitLogs[id][date];
        if (E.isDoneVal(v)) this.habitLogs[id][date] = "miss";
        else if (E.isMissVal(v)) delete this.habitLogs[id][date];
        else { this.habitLogs[id][date] = true; this.awardCheckin(id, date); }
        this.saveLogs();
      },
      /* 热力图格子提示：1 习惯A ✓ · 2 习惯B × · 3 习惯C · */
      cellTip(c) {
        if (!c.marks || !c.marks.length) return c.date;
        const sym = (m) => (m.done ? " ✓" : m.miss ? " ×" : m.off ? "（不用做）" : " ·");
        return c.date + "\n" + c.marks.map((m) => m.idx + " " + m.name + sym(m)).join("\n");
      },
      addHabit() {
        const name = this.hf.name.trim();
        if (!name) { this.flashErr("习惯名称不能为空"); return; }
        if (!E.canAddHabit({ habits: this.habits })) {
          this.flashErr("每月最多启用 " + this.MAX_HABITS + " 个习惯，请先停用或删除一个");
          return;
        }
        const validFrom = String(this.hf.validFrom || "").trim();
        const validTo = String(this.hf.validTo || "").trim();
        if ((validFrom && !E.isValidDate(validFrom)) || (validTo && !E.isValidDate(validTo)) || (validFrom && validTo && validFrom > validTo)) {
          this.flashErr("习惯生效/停用日期不合法"); return;
        }
        /* 排程交给 engine 归一：类型非法回退每天、N 越界收敛到上下限 */
        const sc = E.habitSchedule({ schedType: this.hf.schedType, schedN: this.hf.schedN });
        this.habits.push({
          id: S.uid(), name, group: this.hf.group || "其他", active: true, createdAt: E.today(),
          validFrom: validFrom || null, validTo: validTo || null,
          schedType: sc.type, schedN: sc.n
        });
        this.hf.name = ""; this.hf.validFrom = ""; this.hf.validTo = "";
        this.saveHabits();
        this.flash("已添加习惯：" + name + "（" + E.scheduleLabel({ schedType: sc.type, schedN: sc.n }) + "）");
      },
      /* 表单里换排程类型时，把次数换成该类型的默认值（每 N 天=2，每周=3） */
      onSchedTypeChange() {
        const lim = (R.HABIT_SCHEDULE_LIMITS || {})[this.hf.schedType];
        this.hf.schedN = lim ? lim.def : 1;
      },
      /* 排程标签（每天 / 隔天 / 每 3 天 / 每周 3 次） */
      schedLabel(h) { return E.scheduleLabel(h); },
      /* 某天这个习惯应不应该做（默认看当前选中的日期） */
      habitDueOn(id, date) {
        const h = this.habits.find((x) => x.id === id);
        if (!h) return true;
        const ctx = this.habitCtxNow;
        return E.isHabitDue(h, date || this.selDate, this.habitLogs[id], E.habitFrom(h, ctx));
      },
      /* 某个习惯截至选中日的强度分（0-100 的整数） */
      habitStrengthPct(id) {
        const v = E.habitStrengthRun({ habits: this.habits, habitLogs: this.habitLogs }, id, this.selDate, this.habitCtxNow).value;
        return Math.round(v * 100);
      },
      /* 改排程：强度分按新排程重算历史（应做日变了），这是预期行为——排程改了，习惯的「应做日」就变了 */
      setHabitSchedule(id, type, n) {
        const h = this.habits.find((x) => x.id === id);
        if (!h) return;
        /* 换类型时把次数换成该类型的默认值（每 N 天=2 / 每周=3），避免「每周 5 次」悄悄变成「每 5 天」；
         * 同类型只改次数时沿用传入的 n。 */
        const cur = E.habitSchedule(h);
        const lim = (R.HABIT_SCHEDULE_LIMITS || {})[type];
        const nextN = type === cur.type ? n : (lim ? lim.def : 1);
        const sc = E.habitSchedule({ schedType: type, schedN: nextN });
        h.schedType = sc.type;
        h.schedN = sc.n;
        this.saveHabits();
        this.flash("已改为「" + E.scheduleLabel({ schedType: sc.type, schedN: sc.n }) + "」：" + h.name);
      },
      toggleActive(id) {
        const h = this.habits.find((x) => x.id === id); if (!h) return;
        h.active = !h.active;
        this.saveHabits();
      },
      /* 某项习惯的累计完成天数（停用区 / 归档区展示，让人敢归档） */
      habitDays(id) { return E.habitDoneDays({ habitLogs: this.habitLogs }, id); },
      async removeHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        if (!(await this.askConfirm("彻底删除习惯 [" + h.name + "] 及其全部打卡记录？", "此操作不可恢复。如果只是暂时不想做，请用「归档」——数据会保留。", { confirmText: "彻底删除", danger: true }))) return;
        this.habits = this.habits.filter((x) => x.id !== id);
        delete this.habitLogs[id];
        this.saveHabits(); this.saveLogs();
      },

      /* ---- 归档（三态之一）：不进列表、不占名额、不参与统计；打卡数据保留，可恢复 ---- */
      async archiveHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        if (!(await this.askConfirm("归档习惯 [" + h.name + "]？", "归档后它不再出现在打卡列表，也不计入月评分与热力图；\n已有的打卡记录会保留，随时可以在「已归档」里恢复。", { confirmText: "归档", danger: false }))) return;
        this.habits = E.setHabitArchived({ habits: this.habits }, id, true);
        this.saveHabits();
        this.flash("已归档：" + h.name + "（在下方「已归档」里可恢复）");
      },
      restoreHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        /* 恢复成「停用」态：要重新打卡再手动启用，避免归档一堆习惯后
         * 一恢复就全占满名额（名额只有 MAX_HABITS 个）。 */
        this.habits = E.setHabitArchived({ habits: this.habits }, id, false);
        this.saveHabits();
        this.flash("已恢复：" + h.name + "（当前为停用，可在「已停用」里启用）");
      },
      /* 恢复并直接启用（名额已满时保持停用并提示） */
      restoreAndActivateHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        const others = this.habits.filter((x) => x.id !== id);
        if (!E.canAddHabit({ habits: others })) {
          this.flashErr("启用名额已满 " + this.MAX_HABITS + " 个，先停用或归档一个再启用");
          return;
        }
        this.habits = this.habits.map((x) =>
          x.id === id ? Object.assign({}, x, { archived: false, active: true }) : x
        );
        this.saveHabits();
        this.flash("已恢复并启用：" + h.name);
      },
      monthDots(id) {
        const p = E.parseMonth(this.cYM); if (!p) return "";
        const days = E.daysInMonth(p.y, p.m);
        let s = "";
        for (let d = 1; d <= days; d++) {
          const ds = E.monthKey(p.y, p.m) + "-" + String(d).padStart(2, "0");
          const v = this.habitLogs[id] ? this.habitLogs[id][ds] : undefined;
          s += E.isDoneVal(v) ? "●" : (E.isMissVal(v) ? "×" : "·");
          if (d % 7 === 0) s += " ";
        }
        return s;
      },

      /* ---- 目标 ---- */
      shiftG(d) { this.shiftAnchorMonth(d); },
      addGoal() {
        const text = this.gf.text.trim();
        if (!text) { this.flashErr("目标内容不能为空"); return; }
        if (!E.canAddGoal({ goals: this.goals }, this.gYM)) {
          this.flashErr("每月最多 " + this.MAX_GOALS + " 个目标，请先删除一个");
          return;
        }
        if (!this.goals[this.gYM]) this.goals[this.gYM] = [];
        const goal = { id: S.uid(), text, prio: this.gf.prio, status: "", note: "", rating: "", dueDate: this.gf.dueDate || "" };
        this.goals[this.gYM].push(goal);
        this.gf.text = "";
        this.gf.dueDate = "";
        this.goalAdding = false;
        this.saveGoals();
        this.flash("已添加目标：" + text);
      },
      /* 打卡制：勾选 = 完成 / 未完成（无进度条、无「进行中/未开始」）；完成自动默认「良好」，可点档位调整 */
      toggleGoal(g) {
        const toDone = window.Engine.goalProgress(g) < 1;
        if (toDone) {
          g.status = "done";
          if (!g.rating) g.rating = "good";
        } else {
          g.status = "";
        }
        this.saveGoals();
        if (toDone) this.awardGoal(g);
        else this.revokeGoalAward(g);
      },
      setGoalRating(g, rating) {
        if (!g) return;
        g.rating = rating;
        this.saveGoals();
      },
      clearGoalState(g) { g.status = ""; this.saveGoals(); },
      async removeGoal(id) {
        if (!(await this.askConfirm("删除该目标？", "删除后目标及其当前进度会从本月列表中移除。", { confirmText: "删除", danger: true }))) return;
        this.goals[this.gYM] = (this.goals[this.gYM] || []).filter((x) => x.id !== id);
        this.saveGoals();
      },
      // 展开/收起本月目标添加表单
      openGoalAdd() { this.goalAdding = true; },
      cancelGoalAdd() { this.goalAdding = false; this.gf.text = ""; this.gf.dueDate = ""; },

      /* ---- 年度目标（ls_yearGoals，供月度 AI 复盘报告引用；打卡制同月目标） ---- */
      saveYearGoals() { S.save("yearGoals", this.yearGoals); },
      addYearGoal() {
        const text = this.ygf.text.trim();
        if (!text) { this.flashErr("年度目标内容不能为空"); return; }
        if (this.yearGoals.length >= R.MAX_YEAR_GOALS) {
          this.flashErr("年度目标最多 " + R.MAX_YEAR_GOALS + " 条，请先删除一条");
          return;
        }
        this.yearGoals.push({ id: S.uid(), yr: +this.yYM, text, done: false, rating: "", ratedAt: 0, archived: false });
        this.ygf.text = "";
        this.yearAdding = false;
        this.saveYearGoals();
        this.flash("已添加年度目标：" + text);
      },
      /* 评价即定档：点「优秀/良好/合格/不合格」哪个就定在哪档，按该档记分（100/80/60/0）。
       * 没有勾选圈 —— 档位本身就是状态；再点一次已选档位＝取消评价，回到未评价。
       * 「不合格」算未达成（done=false，不发「完成年度目标」奖励），但保留评价记录与 0 分。 */
      setYearGoalRating(g, rating) {
        if (!g) return;
        if (g.rating === rating) {
          g.rating = "";
          g.done = false;
          g.ratedAt = 0;
          this.saveYearGoals();
          this.revokeYearGoalAward(g);
          return;
        }
        const wasDone = !!g.done;
        g.rating = rating;
        g.done = rating !== "fail";
        g.ratedAt = Date.now();
        this.saveYearGoals();
        if (g.done) this.awardYearGoal(g);
        else if (wasDone) this.revokeYearGoalAward(g);
      },
      async removeYearGoal(id) {
        if (!(await this.askConfirm("删除该年度目标？", "删除后该年度目标及其完成状态将被移除。", { confirmText: "删除", danger: true }))) return;
        this.yearGoals = this.yearGoals.filter((x) => x.id !== id);
        this.saveYearGoals();
      },
      /* 归档年度目标：不再显示、不占添加名额，记录保留，可恢复（和习惯归档一致） */
      async archiveYearGoal(id) {
        const g = this.yearGoals.find((x) => x.id === id) || {};
        if (!(await this.askConfirm("归档年度目标 [" + g.text + "]？", "归档后它不再出现在年度目标列表；记录会保留，可在「已归档」里恢复。", { confirmText: "归档", danger: false }))) return;
        g.archived = true;
        this.saveYearGoals();
        this.flash("已归档：" + g.text + "（在下方「已归档」里可恢复）");
      },
      restoreYearGoal(id) {
        const g = this.yearGoals.find((x) => x.id === id) || {};
        g.archived = false;
        this.saveYearGoals();
        this.flash("已恢复：" + g.text + (String(g.yr) === this.yYM ? "（已回到年度目标列表）" : "（属 " + g.yr + " 年，可在年份切换里查看）"));
      },
      // 展开/收起年度目标添加表单
      openYearAdd() { this.yearAdding = true; },
      cancelYearAdd() { this.yearAdding = false; this.ygf.text = ""; },

      /* ---- 周复盘 ---- */
      shiftW(d) {
        this.shiftAnchorWeek(d);
      },
      loadWeekDraft() {
        const ws = this.weekScores[this.wKey] || {};
        const sm = this.weekSummaries[this.wKey] || {};
        // 五维按 5 星编辑（每星 2 分）；存储与手动总结分都是 0–10 分制
        const dims = {};
        this.weekDims.forEach((d) => { dims[d] = ws[d] ? E.r1(ws[d] / 2) : 0; });
        this.weekDraft = {
          dims,
          highlights: sm.highlights || "",
          shortcomings: sm.shortcomings || "",
          nextPlan: sm.nextPlan || "",
          override: !!sm.override,
          total: sm.override ? E.r1(sm.total) : null
        };
      },
      setDim(d, n) {
        if (!this.weekDraft) return;
        if ((+this.weekDraft.dims[d] || 0) === n) this.weekDraft.dims[d] = 0; // 再点同星清空
        else this.weekDraft.dims[d] = n;
      },
      saveWeek() {
        if (!this.weekDraft) return;
        let overrideTotal = 0;
        if (this.weekDraft.override) {
          overrideTotal = Number(this.weekDraft.total);
          if (this.weekDraft.total === null || this.weekDraft.total === "" || !Number.isFinite(overrideTotal) || overrideTotal < 0 || overrideTotal > 10) {
            this.flashErr("总结分请输入 0–10 的数字"); return;
          }
        }
        const dims = {};
        this.weekDims.forEach((d) => { dims[d] = Math.round((+this.weekDraft.dims[d] || 0) * 2); });
        this.weekScores[this.wKey] = dims;
        this.weekSummaries[this.wKey] = {
          highlights: this.weekDraft.highlights,
          shortcomings: this.weekDraft.shortcomings,
          nextPlan: this.weekDraft.nextPlan,
          override: this.weekDraft.override,
          total: this.weekDraft.override ? Math.round(overrideTotal * 10) / 10 : 0
        };
        this.saveWeeks();
        this.awardWeek(this.wKey);
        this.flash("已保存 " + this.wKey + " 周复盘");
      },
      clearOverride() { this.weekDraft.override = false; this.weekDraft.total = null; },

      /* ---- 月总结 ---- */
      shiftM(d) { this.shiftAnchorMonth(d); },
      loadMonthDraft() {
        const s = this.monthSummaries[this.mYM] || {};
        this.monthDraft = { h: s.highlights || "", s: s.shortcomings || "", p: s.nextPlan || "", score: s.score === undefined || s.score === null ? null : Number(s.score) };
      },
      saveMonthSummary() {
        const score = this.monthDraft.score === null || this.monthDraft.score === "" ? null : Number(this.monthDraft.score);
        if (score !== null && (!Number.isFinite(score) || score < 0 || score > 10)) { this.flashErr("月总结评分请输入 0–10 的数字"); return; }
        this.monthSummaries[this.mYM] = {
          highlights: this.monthDraft.h,
          shortcomings: this.monthDraft.s,
          nextPlan: this.monthDraft.p,
          score
        };
        this.saveMonths();
        this.awardMonthSummary(this.mYM);
        this.flash("已保存 " + this.mYM + " 月总结");
      },

      /* ---- 趣事 ---- */
      addFun() {
        const content = this.ff.content.trim();
        if (!content) { this.flashErr("趣事内容不能为空"); return; }
        this.funEvents.push({
          id: S.uid(),
          date: E.isValidDate(this.ff.date) ? this.ff.date : E.today(),
          content,
          tags: this.ff.tags.trim()
        });
        this.ff.content = ""; this.ff.tags = "";
        this.saveFuns();
        this.flash("已记录");
      },
      removeFun(id) {
        this.funEvents = this.funEvents.filter((e) => e.id !== id);
        this.saveFuns();
      },
      /* 趣事编辑：时间、内容、标签都可改 */
      startEditFun(e) {
        this.editingId = e.id;
        this.ed = { date: e.date, content: e.content, tags: e.tags || "" };
      },
      cancelEditFun() { this.editingId = null; },
      saveEditFun() {
        const content = (this.ed.content || "").trim();
        if (!content) { this.flashErr("趣事内容不能为空"); return; }
        const date = E.isValidDate(this.ed.date) ? this.ed.date : E.today();
        this.funEvents = this.funEvents.map((e) =>
          e.id === this.editingId ? Object.assign({}, e, { date, content, tags: (this.ed.tags || "").trim() }) : e
        );
        this.saveFuns();
        this.editingId = null;
        this.flash("已修改");
      },
      toggleFunScope() {
        this.funScope = this.funScope === "all" ? "month" : "all";
      },
      /* ---- 年度热力图 ---- */
      cellLevel(cell) {
        if (!cell || !cell.total) return 0;
        const r = cell.done / cell.total;
        if (r <= 0) return 0;
        if (r < 0.34) return 1;
        if (r < 0.67) return 2;
        if (r < 1) return 3;
        return 4;
      },
      shiftY(d) { this.yYM = String((+this.yYM || new Date().getFullYear()) + d); }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.life", ["domain.engine", "data.store"], window.LifeMixin);
})();

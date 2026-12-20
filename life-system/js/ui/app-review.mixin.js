/* app-review.mixin.js — 复盘页 mixin（从 app-life.mixin.js 拆出，逻辑逐字未改）
 * 归属：周复盘 / 月总结 / 评分趋势图 / 生活趣事 的状态、计算与方法
 * 依赖：engine.js / rules-config.js / store.js；挂到 window.ReviewMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store, T = window.Tasks;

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

  window.ReviewMixin = {
    data() {
      const today = E.today();
      return {
        wKey: E.currentWeekKey(),
        mYM: E.currentMonthKey(),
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
      weekDims() { return this.settings.weekDims; },
      weekRange() {
        const m = /^(\d{4})-W(\d{2})$/.exec(this.wKey);
        return m ? E.mondayOfWeek(+m[1], +m[2]) : "";
      },
      /* 本周任务统计（P1②）：wKey=YYYY-Www → 周一~周日闭区间，走统一事实源
       * Tasks.taskCompletionSummary（单次按完成态、周期按 taskLogs；skip/moved 不计完成）。
       * 非法 wKey 或 Tasks 未加载时返回 null，模板按 null 隐藏。 */
      weekTaskStats() {
        const m = /^(\d{4})-W(\d{2})$/.exec(this.wKey || "");
        if (!m || !T || typeof T.taskCompletionSummary !== "function") return null;
        const mon = E.mondayOfWeek(+m[1], +m[2]);
        const sun = T.shiftDateDays(mon, 6);
        return T.taskCompletionSummary(this.tasks, this.taskLogs, mon, sun, E.today());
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
      saveWeeks() { S.save("weekScores", this.weekScores); S.save("weekSummaries", this.weekSummaries); },
      saveMonths() { S.save("monthSummaries", this.monthSummaries); },
      saveFuns() { S.save("funEvents", this.funEvents); },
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
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.review", ["domain.engine", "core.rules", "data.store"], window.ReviewMixin);
})();

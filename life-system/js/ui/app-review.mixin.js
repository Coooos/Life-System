/* app-review.mixin.js — 复盘页 mixin（从 app-life.mixin.js 拆出，逻辑逐字未改）
 * 归属：周复盘（含「趣事」）/ 月总结 / 评分趋势图 的状态、计算与方法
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

  /* ---- 周复盘三段「三格清单」（2026-12-29 方案 A）----
   * 亮点 / 不足 / 下周计划 每段固定 3 个单行格，最多 3 条；存储仍写回原字段，
   * 用换行把非空条目拼成字符串（历史数据与「下周计划转任务」按行拆的口径不变）。 */
  const REVIEW_SLOT_KEYS = ["highlights", "shortcomings", "nextPlan"];
  const REVIEW_SLOT_IDS = { highlights: "rv-j-hl", shortcomings: "rv-j-sc", nextPlan: "rv-j-np" };
  function splitReviewSlots(text) {
    const lines = String(text || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length > 3) return [lines[0], lines[1], lines.slice(2).join("；")]; // 旧数据超 3 条不丢内容，并入第 3 格
    return [lines[0] || "", lines[1] || "", lines[2] || ""];
  }
  function joinReviewSlots(slots) {
    return (slots || []).map((s) => String(s || "").trim()).filter(Boolean).join("\n");
  }
  function focusReviewSlotEl(key, i) {
    const id = REVIEW_SLOT_IDS[key];
    if (!id || typeof document === "undefined") return;
    const el = document.getElementById(id + "-" + (i + 1));
    if (!el) return;
    el.focus();
    if (typeof el.setSelectionRange === "function") el.setSelectionRange(el.value.length, el.value.length);
  }

  window.ReviewMixin = {
    data() {
      return {
        wKey: E.currentWeekKey(),
        mYM: E.currentMonthKey(),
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
      /* ============ 方案 A「评分台」新增派生（2026-12-22 AABBB，只增不改） ============ */
      /* 页头 kicker：wKey 所在周的周一 / 周日（M.D）与周序号，日期由 weekRange(ISO 周一) 派生 */
      reviewWeekStartText() {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(this.weekRange || "");
        return m ? (+m[2]) + "." + (+m[3]) : "";
      },
      reviewWeekEndText() {
        if (!this.weekRange || !T || typeof T.shiftDateDays !== "function") return "";
        const sun = T.shiftDateDays(this.weekRange, 6);
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sun);
        return m ? (+m[2]) + "." + (+m[3]) : "";
      },
      reviewWeekNo() {
        const m = /^(\d{4})-W(\d{2})$/.exec(this.wKey || "");
        return m ? +m[2] : "";
      },
      /* 总分环：优先已保存折算总分 weekSavedScore（含手动覆盖），否则实时五维均值 weekAuto；都没有 → null（显示 —） */
      reviewRingScore() {
        if (this.weekSavedScore !== null) return this.weekSavedScore;
        return this.weekAuto;
      },
      /* SVG 圆环 dasharray：r=46，周长 2πr≈289.03；null 时整环留空 */
      reviewRingDash() {
        const C = 2 * Math.PI * 46;
        const s = this.reviewRingScore;
        if (s === null || s === undefined || !isFinite(s)) return "0 " + C.toFixed(2);
        const len = Math.max(0, Math.min(10, s)) / 10 * C;
        return len.toFixed(2) + " " + C.toFixed(2);
      },
      /* 本月均分（口径）：取当前查看周 wKey 所在自然月（由该周周一日期推 YYYY-MM），
         调 E.monthWeekAvg —— 月内各 ISO 周的五维均值（E.weekAvgScore，未填维度过滤）再平均；
         与周评分同口径（0–10），无任何周评分返回 null。注意不是 6:2:2 月评分（那是 overview.score）。 */
      reviewMonthAvg() {
        const m = /^(\d{4})-W(\d{2})$/.exec(this.wKey || "");
        if (!m) return null;
        const mon = E.mondayOfWeek(+m[1], +m[2]);
        const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(mon);
        if (!p) return null;
        const ym = p[1] + "-" + p[2];
        const v = E.monthWeekAvg({ weekScores: this.weekScores, settings: this.settings }, ym);
        return v === null ? null : E.r1(v);
      },
      /* JOURNAL 字数：四段合计字符数（亮点/不足/下周按换行拼 + 趣事，实时，不做 trim 截断） */
      reviewJournalCount() {
        const d = this.weekDraft;
        if (!d) return 0;
        return String(d.highlights || "").length + String(d.shortcomings || "").length + String(d.nextPlan || "").length + String(d.fun || "").length;
      },
      /* 三段三格清单：每段已写几条（只数非空槽位） */
      reviewSlotCounts() {
        const d = this.weekDraft;
        const out = { highlights: 0, shortcomings: 0, nextPlan: 0 };
        if (!d || !d.slots) return out;
        REVIEW_SLOT_KEYS.forEach((k) => {
          out[k] = (d.slots[k] || []).filter((s) => String(s || "").trim()).length;
        });
        return out;
      },
      /* 近 8 周柱状：固定以当前真实周 E.currentWeekKey() 为最右柱，向前推 8 个自然周；
         无评分周 score=null（渲染空柱占位，绝不按 0 画柱），cur 标记本周高亮。 */
      reviewTrendBars() {
        const cur = E.currentWeekKey(), n = 8, items = [];
        for (let i = 0; i < n; i++) {
          const wk = E.shiftWeek(cur, -(n - 1 - i)); // i=0 最旧（左）→ i=7 当前周（右）
          const score = E.weekAvgScore({ weekScores: this.weekScores, settings: this.settings }, wk);
          items.push({ key: wk, label: wk.slice(5), score: score === null ? null : E.r1(score), cur: wk === cur });
        }
        return items;
      },
      /* 柱图右上汇总：均值 / 最高 / 本周（只统计有分周；本周无分 → null 显示 —） */
      reviewTrendSummary() {
        const bars = this.reviewTrendBars;
        const vals = bars.filter((b) => b.score !== null).map((b) => b.score);
        const curBar = bars.find((b) => b.cur);
        return {
          avg: vals.length ? E.r1(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
          max: vals.length ? E.r1(Math.max.apply(null, vals)) : null,
          cur: curBar && curBar.score !== null ? curBar.score : null
        };
      },
      /* 五维权重：优先 settings.weekDimWeights / RULES.WEEK_DIM_WEIGHTS（若未来配置），
         缺省按维度数等权（与 E.weekAvgScore「已填维度简单平均」口径一致）；百分比仅用于展示。 */
      reviewDimWeights() {
        const names = this.weekDims || [];
        const custom = (this.settings && Array.isArray(this.settings.weekDimWeights) && this.settings.weekDimWeights.length)
          ? this.settings.weekDimWeights
          : (R && Array.isArray(R.WEEK_DIM_WEIGHTS) && R.WEEK_DIM_WEIGHTS.length ? R.WEEK_DIM_WEIGHTS : null);
        if (custom && custom.length === names.length) {
          const sum = custom.reduce((a, b) => a + (Number(b) || 0), 0) || 1;
          return names.map((name, i) => ({ name, pct: Math.round((Number(custom[i]) || 0) / sum * 100) }));
        }
        const n = names.length || 1;
        return names.map((name) => ({ name, pct: Math.round(100 / n) }));
      },
      reviewWeightText() {
        const ws = this.reviewDimWeights;
        if (!ws.length) return "";
        const custom = (this.settings && Array.isArray(this.settings.weekDimWeights)) || (R && Array.isArray(R.WEEK_DIM_WEIGHTS));
        const tail = custom ? "按配置权重折算" : "五维等权平均，未填维度不计入";
        return ws.map((w) => w.name + " " + w.pct + "%").join(" / ") + "（" + tail + "）";
      },
      /* JOURNAL 底部自动附带：完成数走 weekTaskStats（统一事实源）；
         打卡率取本月 overview.rate（E.monthHabitRate，0–100，无习惯显示 —）；积分取本周复盘积分状态。 */
      reviewAutoAttach() {
        const st = this.weekTaskStats;
        const done = st ? st.counts.done : null;
        const hasHabits = this.activeHabits && this.activeHabits.length;
        const rate = this.overview && typeof this.overview.rate === "number" && hasHabits ? this.overview.rate : null;
        const point = this.reviewPointReady ? "+" + this.reviewPointValue : "已获得";
        return { done, rateText: rate === null ? "—" : Math.round(rate) + "%", pointText: point };
      }
    },

    methods: {
      saveWeeks() { S.save("weekScores", this.weekScores); S.save("weekSummaries", this.weekSummaries); },
      saveMonths() { S.save("monthSummaries", this.monthSummaries); },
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
        const slots = {};
        REVIEW_SLOT_KEYS.forEach((k) => { slots[k] = splitReviewSlots(sm[k]); });
        this.weekDraft = {
          dims,
          highlights: joinReviewSlots(slots.highlights),
          shortcomings: joinReviewSlots(slots.shortcomings),
          nextPlan: joinReviewSlots(slots.nextPlan),
          slots,
          fun: sm.fun || "",
          override: !!sm.override,
          total: sm.override ? E.r1(sm.total) : null
        };
      },
      /* 三格清单：槽位改动后同步回原字符串字段（保存 / 字数 / 转任务都读它） */
      syncReviewSlots(key) {
        const d = this.weekDraft;
        if (!d || !d.slots || !d.slots[key]) return;
        d[key] = joinReviewSlots(d.slots[key]);
      },
      setReviewSlot(key, i, val) {
        const d = this.weekDraft;
        if (!d || !d.slots || !d.slots[key] || i < 0 || i > 2) return;
        d.slots[key][i] = String(val || "");
        this.syncReviewSlots(key);
      },
      onReviewSlotKeydown(key, i, e) {
        if (!e || e.isComposing || e.keyCode === 229) return; // 输入法组字回车不跳格
        if (e.key === "Enter") {
          e.preventDefault();
          if (i < 2) focusReviewSlotEl(key, i + 1);
          else {
            if (e.target && typeof e.target.blur === "function") e.target.blur();
            if (typeof this.flash === "function") this.flash("每段最多 3 条，第三格就是最后一条");
          }
        } else if (e.key === "Backspace" && i > 0 && e.target && !e.target.value) {
          e.preventDefault();
          focusReviewSlotEl(key, i - 1);
        }
      },
      onReviewSlotPaste(key, i, e) {
        const d = this.weekDraft;
        if (!e || !e.clipboardData || !d || !d.slots || !d.slots[key]) return;
        const parts = String(e.clipboardData.getData("text") || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (parts.length <= 1) return; // 单行粘贴走输入框默认行为
        e.preventDefault();
        const slots = d.slots[key];
        let k = 0;
        for (let j = i; j < 3 && k < parts.length; j++, k++) slots[j] = parts[k];
        if (k < parts.length && typeof this.flash === "function") this.flash("每段最多 3 条，多出来的已忽略");
        this.syncReviewSlots(key);
        const focusIdx = Math.min(2, i + Math.min(parts.length, 3 - i) - 1);
        const after = () => focusReviewSlotEl(key, focusIdx);
        if (typeof this.$nextTick === "function") this.$nextTick(after); else after();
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
          fun: this.weekDraft.fun || "",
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

      /* ---- 方案 A「评分台」新增方法（只增不改） ---- */
      /* 五维圆点右侧 N/10：草稿存 0–5 星，每星 2 分；未填返回 null（模板显示 —） */
      reviewDimScore(d) {
        if (!this.weekDraft) return null;
        const stars = +this.weekDraft.dims[d] || 0;
        return stars > 0 ? stars * 2 : null;
      },
      /* 柱图高度（px）：0–10 分映射到 8–84px；空周给 6px 占位基线（不代表 0 分） */
      reviewBarHeight(score) {
        if (score === null || score === undefined) return 6;
        return Math.max(8, Math.round((Math.max(0, Math.min(10, score)) / 10) * 92));
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.review", ["domain.engine", "core.rules", "data.store"], window.ReviewMixin);
})();

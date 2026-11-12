/* app-dashboard.mixin.js — 月度仪表盘 mixin
 * 归属：月度仪表盘页的月份切换与指标聚合（纯展示，不产生数据）
 * 依赖：engine.js / dashboard.js；挂到 window.DashMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, D = window.Dash;

  window.DashMixin = {
    data() {
      return {
        dashYM: E.currentMonthKey()
      };
    },
    computed: {
      /* 组装 month 聚合所需的 store 子集（与今日页 overview 同一批数据，另加 pointLogs） */
      dash() {
        const store = {
          habits: this.habits,
          habitLogs: this.habitLogs,
          goals: this.goals,
          yearGoals: this.yearGoals,
          weekScores: this.weekScores,
          weekSummaries: this.weekSummaries,
          monthSummaries: this.monthSummaries,
          settings: this.settings,
          pointLogs: this.pointLogs
        };
        return D.month(store, this.dashYM);
      },
      dashEmpty() { return D.isEmpty(this.dash); },
      /* 近 6 月积分柱的满量程（至少 1，避免除 0） */
      ptMax() {
        return Math.max(1, ...this.dash.pointsTrend.map((x) => x.earned));
      }
    },
    methods: {
      shiftDash(d) { this.shiftAnchorMonth(d); },
      /* 每日打卡柱高度（%）：未来天 0；有打卡保底 6% 可见，全勤 100% */
      dashH(d) {
        if (d.isFuture) return 0;
        return Math.max(d.done > 0 ? 6 : 0, Math.round(d.pct * 100));
      },
      /* 周几中文（0=周日…6=周六），周一列用 W 周标替代 */
      wkDay(w) { return ["日", "一", "二", "三", "四", "五", "六"][w] || ""; },
      /* 近 6 月积分柱高度（%） */
      ptH(v) { return Math.round((v / this.ptMax) * 100); },
      pctText(r) { return r === null || r === undefined ? "—" : Math.round(r * 100) + "%"; },
      scoreText(v) { return v === null || v === undefined ? "—" : (+v).toFixed(1); },
      /* 目标状态徽章文案 / 样式：打卡制下未完成 / 完成按档位显示（优秀/良好/合格/不合格） */
      goalBadge(g) {
        if (E.goalProgress(g) < 1) return { cls: "badge-undone", txt: "未完成" };
        const map = {
          excellent: { cls: "badge-done", txt: "优秀" },
          good: { cls: "badge-active", txt: "良好" },
          qualified: { cls: "badge-active", txt: "合格" },
          fail: { cls: "badge-undone", txt: "不合格" }
        };
        const r = g && g.rating;
        return (r && map[r]) || { cls: "badge-active", txt: "已完成" };
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.dashboard", ["domain.engine", "domain.dashboard"], window.DashMixin);
})();

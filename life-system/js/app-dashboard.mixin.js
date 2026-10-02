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
      shiftDash(d) { this.dashYM = E.shiftMonth(this.dashYM, d); },
      /* 每日打卡柱高度（%）：未来天 0；有打卡保底 6% 可见，全勤 100% */
      dashH(d) {
        if (d.isFuture) return 0;
        return Math.max(d.done > 0 ? 6 : 0, Math.round(d.pct * 100));
      },
      /* 近 6 月积分柱高度（%） */
      ptH(v) { return Math.round((v / this.ptMax) * 100); },
      pctText(r) { return r === null || r === undefined ? "—" : Math.round(r * 100) + "%"; },
      scoreText(v) { return v === null || v === undefined ? "—" : (+v).toFixed(1); },
      /* 目标状态徽章文案 / 样式 */
      goalBadge(g) {
        const pct = Math.round(E.goalProgress(g) * 100);
        if (pct >= 100) return { cls: "badge-done", txt: "已完成" };
        if (pct > 0) return { cls: "badge-active", txt: pct + "%" };
        return { cls: "badge-undone", txt: "未开始" };
      }
    }
  };
})();

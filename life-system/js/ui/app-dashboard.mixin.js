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
      /* 组装 month 聚合所需的 store 子集（与今日页 overview 同一批数据，另加 pointLogs、tasks/taskLogs） */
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
          pointLogs: this.pointLogs,
          tasks: this.tasks,
          taskLogs: this.taskLogs
        };
        return D.month(store, this.dashYM);
      },
      dashEmpty() { return D.isEmpty(this.dash); },
      /* 五维雷达的几何与数据：本周（最后一个有值的周）vs 近 4 周均值
       * 只算几何不碰 DOM，返回的点直接喂给 <polygon points=""> */
      dimRadar() {
        const d = this.dash.dims;
        if (!d || !d.has || !d.rows.length) return null;
        const cx = 200, cy = 165, R = 108;
        const N = d.rows.length;
        /* at(i, r) 直接给像素半径（标签要用外侧位置，不能被 0-10 的 clamp 夹住） */
        const at = (i, r) => {
          const a = ((-90 + (360 / N) * i) * Math.PI) / 180;
          return { x: +(cx + r * Math.cos(a)).toFixed(1), y: +(cy + r * Math.sin(a)).toFixed(1) };
        };
        const pt = (i, v) => at(i, R * (Math.max(0, Math.min(10, v)) / 10));
        const ringPoly = (v) => d.rows.map((_, i) => { const p = pt(i, v); return p.x + "," + p.y; }).join(" ");

        const rows = d.rows.map((r) => {
          let cur = null;
          for (let i = r.vals.length - 1; i >= 0; i--) { if (r.vals[i] !== null) { cur = r.vals[i]; break; } }
          return {
            name: r.name, cur, avg: r.avg,
            delta: cur !== null && r.avg !== null ? E.r1(cur - r.avg) : null
          };
        });

        return {
          cx, cy,
          weekLabel: d.weeks[d.weeks.length - 1].label,
          rings: [2.5, 5, 7.5, 10].map((v) => ({ v, pts: ringPoly(v) })),
          spokes: d.rows.map((_, i) => pt(i, 10)),
          labels: d.rows.map((r, i) => {
            const p = at(i, R * 1.32);
            const anchor = Math.abs(p.x - cx) < 6 ? "middle" : (p.x > cx ? "start" : "end");
            return { name: r.name, x: p.x, y: p.y + 4, anchor };
          }),
          avgPoly: rows.map((r, i) => { const p = pt(i, r.avg || 0); return p.x + "," + p.y; }).join(" "),
          curPoly: rows.map((r, i) => { const p = pt(i, r.cur || 0); return p.x + "," + p.y; }).join(" "),
          curPts: rows.map((r, i) => pt(i, r.cur || 0)),
          rows
        };
      },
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

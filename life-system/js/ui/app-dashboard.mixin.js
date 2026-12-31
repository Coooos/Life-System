/* app-dashboard.mixin.js — 月度仪表盘 mixin
 * 归属：月度仪表盘页的月份切换与指标聚合（纯展示，不产生数据）
 * 依赖：engine.js / dashboard.js；挂到 window.DashMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, D = window.Dash, HD = window.Health;

  window.DashMixin = {
    data() {
      return {
        dashYM: E.currentMonthKey(),
        bentoMoreOpen: false   // 方案 B：底部「展开其余区块」折叠态（默认收起）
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
      },

      /* ========== 方案 B「Bento 总览」新增 computed（全部 bento 前缀，不改动既有成员） ========== */

      /* 上月月评分（D.month 内部同样优先手写月总结分）；无数据返回 null */
      bentoPrevScore() {
        const prevYM = E.shiftMonth(this.dashYM, -1);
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
        const m = D.month(store, prevYM);
        return m && typeof m.score.total === "number" ? m.score.total : null;
      },
      /* 本月总分相对上月的差值（保留 1 位）；上月无分返回 null */
      bentoScoreDelta() {
        const prev = this.bentoPrevScore;
        if (prev === null || prev === undefined) return null;
        return E.r1(this.dash.score.total - prev);
      },
      /* 今日获得积分（pointLogs 当日非 spend 之和） */
      bentoTodayPoints() {
        const t = E.today();
        return (this.pointLogs || []).reduce((sum, l) => {
          if (l && l.date === t && l.kind !== "spend") return sum + (+l.points || 0);
          return sum;
        }, 0);
      },
      /* 本月任务四项总数 / 完成占比（done / 四项合计） */
      bentoTaskTotal() {
        const c = this.dash.tasks.counts;
        return c.done + c.skipped + c.moved + c.missed;
      },
      bentoTaskDoneRate() {
        const total = this.bentoTaskTotal;
        return total > 0 ? this.dash.tasks.counts.done / total : null;
      },
      /* 星期节律里的最低星期（仅在有峰谷差距时 dash.weekday 才标 low） */
      bentoLowWeek() {
        return (this.dash.weekday || []).find((d) => d.low) || null;
      },
      /* 月评分环几何：r=46，周长 2πr≈289.0 */
      bentoScoreRing() {
        const v = Math.max(0, Math.min(10, this.dash.score.total || 0));
        const C = 2 * Math.PI * 46;
        return { C: +C.toFixed(1), dash: +(C * v / 10).toFixed(1) };
      },
      /* 近 7 个有打卡的日子（非未来、total>0）的每日完成率，柱高按 28px 满量程 */
      bentoLast7Daily() {
        const items = (this.dash.habits.daily || [])
          .filter((d) => !d.isFuture && d.total > 0)
          .slice(-7);
        const avg = items.length ? items.reduce((s, d) => s + d.pct, 0) / items.length : null;
        return {
          avg,
          items: items.map((d) => ({ day: d.day, pct: d.pct, h: Math.max(4, Math.round(d.pct * 28)) }))
        };
      },
      /* 截至最近一个有周评分的周，连续 ≥7.5 的周数；完全无周评分返回 null */
      bentoHighWeeks() {
        const ws = this.weekScores || {};
        let wk = E.currentWeekKey();
        let n = 0, saw = false;
        for (let i = 0; i < 26; i++) {
          const avg = E.weekAvgScore({ weekScores: ws, settings: this.settings }, wk);
          if (avg === null || avg === undefined) {
            const prev = E.shiftWeek(wk, -1);
            if (prev === wk) break;
            wk = prev;
            continue;
          }
          saw = true;
          if (avg >= 7.5) {
            n++;
            const prev = E.shiftWeek(wk, -1);
            if (prev === wk) break;
            wk = prev;
          } else {
            break;
          }
        }
        return saw ? n : null;
      },
      /* 页头 kicker 的「统计至 MM-DD」：当前月=今天号，历史月=月末，未来月=— */
      bentoStatMD() {
        const e = this.dash.elapsed;
        if (!e) return "—";
        return this.dash.ym.slice(5) + "-" + String(e).padStart(2, "0");
      },
      /* 副标题月份文案，如「12 月」 */
      bentoMonthLabel() {
        return (+this.dashYM.slice(5)) + " 月";
      },
      /* 紧凑五维雷达（160×132，中心 80,68，R=44）：当前周各维 + 右侧列表 */
      bentoRadar() {
        const d = this.dash.dims;
        if (!d || !d.has || !d.rows.length) return null;
        const cx = 80, cy = 68, R = 42;
        const N = d.rows.length;
        const at = (i, r) => {
          const a = ((-90 + (360 / N) * i) * Math.PI) / 180;
          return { x: +(cx + r * Math.cos(a)).toFixed(1), y: +(cy + r * Math.sin(a)).toFixed(1) };
        };
        const pt = (i, v) => at(i, R * (Math.max(0, Math.min(10, v)) / 10));
        const ringPoly = (v) => d.rows.map((_, i) => { const p = pt(i, v); return p.x + "," + p.y; }).join(" ");
        const rows = d.rows.map((r) => {
          let cur = null;
          for (let i = r.vals.length - 1; i >= 0; i--) { if (r.vals[i] !== null) { cur = r.vals[i]; break; } }
          return { name: r.name, cur };
        });
        const curVals = rows.map((r) => r.cur).filter((v) => v !== null);
        const curAvg = curVals.length ? E.r1(curVals.reduce((a, b) => a + b, 0) / curVals.length) : null;
        return {
          rings: [5, 10].map((v) => ({ pts: ringPoly(v) })),
          spokes: d.rows.map((_, i) => pt(i, 10)),
          curPoly: rows.map((r, i) => { const p = pt(i, r.cur || 0); return p.x + "," + p.y; }).join(" "),
          curPts: rows.map((r, i) => pt(i, r.cur || 0)),
          labels: rows.map((r, i) => {
            const p = at(i, R * 1.30);
            const anchor = Math.abs(p.x - cx) < 6 ? "middle" : (p.x > cx ? "start" : "end");
            // SVG 内只放两字短名，完整名与数值在右侧列表，避免 160 视窗裁切
            const short = r.name.length > 2 ? r.name.slice(0, 2) : r.name;
            return { name: short, x: p.x, y: p.y + 3, anchor };
          }),
          rows,
          curAvg
        };
      },

      /* 年度训练热力图（2026-12-29 从健康页迁来）：53 周，列 = 周（周一→周日），最后一列是本周。
       * 数据读 app.reloadAll() 统一挂在根实例上的 workouts；形状见 Health.heatmap。 */
      bentoWorkoutHeat() {
        if (!HD || typeof HD.heatmap !== "function") return { cols: [], months: [], total: 0, activeDays: 0 };
        return HD.heatmap(this.workouts || [], E.today(), 53);
      },
      bentoTrainToday() { return E.today(); }
    },
    methods: {
      shiftDash(d) { this.shiftAnchorMonth(d); },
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
      },

      /* ========== 方案 B 新增 methods ========== */
      /* 切换底部「展开其余区块」折叠态 */
      bentoToggleMore() {
        this.bentoMoreOpen = !this.bentoMoreOpen;
      },
      /* 「完整报表 ↓」：先展开折叠区，再平滑滚动到锚点 */
      bentoOpenReport() {
        this.bentoMoreOpen = true;
        this.$nextTick(() => {
          const el = document.getElementById("bento-more");
          if (el && typeof el.scrollIntoView === "function") {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.dashboard", ["domain.engine", "domain.dashboard", "domain.health"], window.DashMixin);
})();

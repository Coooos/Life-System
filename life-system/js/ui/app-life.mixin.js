/* app-life.mixin.js — 生活页 mixin（从 app.js 拆出，逻辑逐字未改）
 * 归属：打卡 / 本月与年度目标 / 年度热力图 / 月度概览 的状态、计算与方法
 * 依赖：engine.js / store.js；挂到 window.LifeMixin，由 app.js 以 mixins 引用
 * 复盘相关（周复盘 / 月总结 / 评分趋势 / 趣事）已拆到 app-review.mixin.js
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;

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
        yYM: String(new Date().getFullYear()),
        thisYear: String(new Date().getFullYear()),   // 当前自然年（年度目标卡「回到今年」与下一年切换的下限）
        ygYM: String(new Date().getFullYear()),       // 年度目标卡所选年份（独立于年度热力图 yYM，可切到下一年提前规划）
        yearOpen: true,        // 有历史导入时直接展示年度打卡大图，避免历史记录被藏起来
        selDate: today,
        hf: { name: "", group: "健康", validFrom: "", validTo: "", schedType: "daily", schedN: 2 },
        gf: { text: "", prio: "中", dueDate: "" },
        ygf: { text: "" },
        goalAdding: false,      // 本月目标“添加表单”展开态
        yearAdding: false,      // 年度目标“添加表单”展开态
        yArchOpen: false,       // 年度目标“已归档”折叠区展开态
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
      /* 习惯统计上下文（存在期等）缓存一份：强度分与应做日判定都要用，别在 v-for 里反复重算 */
      habitCtxNow() {
        return E.habitCtx({ habits: this.habits, habitLogs: this.habitLogs });
      },
      /* 进行中习惯此刻的平均强度分（0~1）——今日页顶部与行动中心展示；
       * 已归档不计入「当前」强度（历史统计仍在各自的月评分/热力图里） */
      strengthNow() {
        const ctx = this.habitCtxNow;
        const list = ctx.habits.filter((h) => E.isActiveHabit(h));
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
        // 仅显示年度目标卡所选年份（ygYM）且未归档的年度目标；归档的进下方「已归档」
        // 排序：未评价 → 不合格 → 合格 → 良好 → 优秀（做得不好的在前，优秀的沉底）
        // 同档按最近评价时间倒序（刚点过的排最前）；都未评价则保持添加顺序
        const scoreOf = (g) => (g.rating && R.GOAL_RATINGS[g.rating] !== undefined ? R.GOAL_RATINGS[g.rating] : -1);
        return this.yearGoals
          .filter((g) => String(g.yr) === this.ygYM && !g.archived)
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
      canAddYear() { return this.yearGoalsOfYear.length < this.MAX_YEAR_GOALS; },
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
          /* rate 仍被 app-review.mixin.js 的复盘打卡率读取，勿删；strength 字段无引用已移除（强度走 strengthPct） */
          rate: E.monthHabitRate({ habits: this.habits, habitLogs: this.habitLogs }, this.mYM),
          goalDone: g.done, goalTotal: g.total,
          w: this.settings.weights
        };
      },

      /* ============ 行动中心「今日主舱」方案 A：右栏 / 页头数据（2026-12-22 新增，纯派生） ============
       * 口径：
       * - deckKicker：anchorDate（默认今天）的 YYYY.MM.DD · 周X · ISO 第 N 周；点周节奏格子会改锚点。
       * - deckTodayProgress：今日任务 = actionList（未完成待办）+ doneTodayActions（今日已完成）；
       *   今日习惯 = E.dueHabitsOn 当天应做（含已打卡），完成数取 habitLogs 当天 done。
       *   remainingPoints = 剩余待办任务数 × RULES.POINTS.taskDone + 剩余应做习惯数 × RULES.POINTS.checkin（不写死分值）。
       * - deckWeekRhythm：anchorDate 所在自然周（周一~周日）。每天 total = 当天到期任务
       *   （单次 dueDate=当天且未归档 + 周期 Tasks.isScheduledOn）+ 当天应做习惯；
       *   done = 单次 completedAt=当天 / 周期 taskLogs 当天 done + 习惯 habitLogs 当天 done。
       *   日均 = 本周完成 / 本周已过天数（周一到今天；过去整周按 7；未来周为 0 → 显示 —）；
       *   比上周 = 本周完成 - 上一自然周（同口径）完成。
       * - deckStreakDays：截至今天连续有完成记录（任务或习惯）的天数；今天还没完成则从昨天起算，不把当天未完成算断。
       * - deckArchivedCount：已归档任务 + 已归档习惯总数。
       * - deckEventRest：倒数日 hero（anniNext）之外未发生的 2–3 条（anniAll 已按天数升序）。
       * 缺数据一律 0 / null / []，模板显示「—」或空态，不抛错。 */
      deckKicker() {
        const d = this.anchorDate || this.todayStr;
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
        if (!m) return "";
        const wk = E.weekKeyOf(d) || "";
        const wn = wk.indexOf("-W") >= 0 ? Number(wk.split("-W")[1]) : "";
        const wd = E.weekdayLabel(d) || "";
        return m[1] + "." + m[2] + "." + m[3] + " · " + wd + (wn ? " · 第 " + wn + " 周" : "");
      },
      deckHeadSummary() {
        const p = this.deckTodayProgress;
        const w = this.deckWeekRhythm;
        return "今日 已完成 " + p.done + " / " + p.total + " 项 · 本周 " + w.done + " / " + w.total + " · 连续 " + this.deckStreakDays + " 天";
      },
      /* 今日习惯卡头部计数：只算今天「应做」的习惯（done / total）；「今日无需」的不占名额 */
      deckHabitProgress() {
        const today = this.todayStr;
        const dueHabits = E.dueHabitsOn(
          { habits: this.habits || [], habitLogs: this.habitLogs || {} },
          today,
          this.habitCtxNow
        );
        const done = dueHabits.filter((h) => E.isDoneVal((this.habitLogs[h.id] || {})[today])).length;
        return { done, total: dueHabits.length };
      },
      /* 今日任务卡头部计数：未完成待办（actionList）+ 今日已完成，不含「今日无需」的周期任务 */
      deckTaskProgress() {
        const open = (this.actionList || []).length;
        const done = (this.doneTodayActions || []).length;
        const total = open + done;
        return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
      },
      deckTodayProgress() {
        const openTasks = (this.actionList || []).length;
        const doneTasks = (this.doneTodayActions || []).length;
        const hp = this.deckHabitProgress;
        const total = openTasks + doneTasks + hp.total;
        const done = doneTasks + hp.done;
        const pct = total ? Math.round((done / total) * 100) : 0;
        const remainPoints =
          openTasks * (R.POINTS.taskDone || 1) +
          (hp.total - hp.done) * (R.POINTS.checkin || 1);
        return { done, total, pct, remainingPoints: remainPoints };
      },
      deckWeekRhythm() {
        const today = this.todayStr;
        const anchor = this.anchorDate || today;
        const mon = E.weekStartOf(anchor) || E.weekStartOf(today);
        const store = { habits: this.habits || [], habitLogs: this.habitLogs || {} };
        const taskLogs = this.taskLogs || {};
        const habitLogs = this.habitLogs || {};
        const tasks = this.tasks || [];
        // 今天这一格与左侧「今日行动」卡同口径（含未设截止日的待办与今日已完成），避免页头 1/7 与周格 0/3 打架
        const todayProgress = this.deckTodayProgress;
        const dayStat = (d) => {
          if (d === today) return { done: todayProgress.done, total: todayProgress.total };
          let taskDue = 0, taskDone = 0;
          tasks.forEach((t) => {
            if (!t) return;
            if (window.Tasks.isRecurring(t)) {
              if (t.status === "archived") return;
              const lg = taskLogs[t.id] || {};
              if (E.isDoneVal(lg[d])) { taskDone++; taskDue++; return; }
              if (window.Tasks.isScheduledOn(t, d, lg)) taskDue++;
            } else {
              if (t.status === "archived") return;
              if (t.dueDate === d) {
                taskDue++;
                if (t.status === "done" && t.completedAt === d) taskDone++;
              }
            }
          });
          const dueHabits = E.dueHabitsOn(store, d, this.habitCtxNow);
          let habitDone = 0;
          dueHabits.forEach((h) => { if (E.isDoneVal((habitLogs[h.id] || {})[d])) habitDone++; });
          return { done: taskDone + habitDone, total: taskDue + dueHabits.length };
        };
        const days = [];
        let done = 0, total = 0;
        for (let i = 0; i < 7; i++) {
          const d = E.shiftDateDays(mon, i);
          const s = dayStat(d);
          done += s.done;
          total += s.total;
          const dt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
          days.push({
            date: d,
            weekday: ["一", "二", "三", "四", "五", "六", "日"][i],
            dayNum: dt ? +dt[3] : "",
            done: s.done,
            total: s.total,
            pct: s.total ? Math.round((s.done / s.total) * 100) : 0,
            isToday: d === today,
            isAnchor: d === anchor
          });
        }
        const prevMon = E.shiftDateDays(mon, -7);
        let elapsed = 0;
        const sun = E.shiftDateDays(mon, 6);
        if (today >= mon && today <= sun) elapsed = E.daysBetween(mon, today) + 1;
        else if (today > sun) elapsed = 7;
        const avg = elapsed ? Math.round((done / elapsed) * 10) / 10 : null;
        // 比上周只比同一已过窗口（本周一~今天 vs 上周一~同星期），避免拿周二对整周造成 -11 的假落差；未来周为 null
        let prevDone = 0;
        for (let i = 0; i < elapsed; i++) prevDone += dayStat(E.shiftDateDays(prevMon, i)).done;
        const delta = elapsed ? done - prevDone : null;
        return {
          days,
          done,
          total,
          pct: total ? Math.round((done / total) * 100) : 0,
          avg,
          prevDone,
          delta,
          rangeLabel: mon.slice(5).replace("-", ".") + " – " + sun.slice(5).replace("-", ".")
        };
      },
      deckStreakDays() {
        const today = this.todayStr;
        const taskLogs = this.taskLogs || {};
        const habitLogs = this.habitLogs || {};
        const hasDone = (d) => {
          for (const h of (this.habits || [])) {
            if (E.isDoneVal((habitLogs[h.id] || {})[d])) return true;
          }
          for (const t of (this.tasks || [])) {
            if (!t) continue;
            if (window.Tasks.isRecurring(t)) {
              if (E.isDoneVal((taskLogs[t.id] || {})[d])) return true;
            } else if (t.status === "done" && t.completedAt === d) {
              return true;
            }
          }
          return false;
        };
        let start = today;
        if (!hasDone(today)) start = E.shiftDateDays(today, -1);
        let n = 0;
        for (let i = 0; i < 366; i++) {
          const d = E.shiftDateDays(start, -i);
          if (hasDone(d)) n++;
          else break;
        }
        return n;
      },
      deckArchivedCount() {
        const tasks = (this.tasks || []).filter((t) => t && t.status === "archived").length;
        const habits = (this.habits || []).filter((h) => h && h.archived).length;
        return tasks + habits;
      },
      deckEventRest() {
        return (this.anniAll || []).filter((a) => a && !a.passed).slice(1, 4);
      },
      // hero 倒数日：anniNext 的 meta 可能是对象 {ico,label,recurring} 或字符串，统一成干净副标题，避免把 JSON 渲染到页面
      deckEventHero() {
        const a = this.countdownSummary;
        if (!a) return null;
        let sub = a.dateLabel || "";
        const m = a.meta;
        if (m && typeof m === "object") {
          if (m.label) sub += (sub ? " · " : "") + String(m.label);
        } else if (m) {
          sub += (sub ? " · " : "") + String(m);
        }
        return { id: a.id, name: a.name, days: a.days, sub };
      },
    },

    methods: {
      /* ---- 保存（生活侧数据） ---- */
      saveGoals() { S.save("goals", this.goals); },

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
          this.flashErr("每月最多进行中 " + this.MAX_HABITS + " 个习惯，请先归档或删除一个");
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
      /* 某项习惯的累计完成天数（已归档区展示，记录看得见，不是黑洞） */
      habitDays(id) { return E.habitDoneDays({ habitLogs: this.habitLogs }, id); },
      /* 已归档习惯的存续期（存在期）：首次 ~ 末次打卡；没有记录返回 "" */
      habitSpan(id) {
        const r = this.habitCtxNow.ranges[id];
        if (!r || !r.from || !r.to) return "";
        return r.from === r.to ? r.from : r.from + " ~ " + r.to;
      },
      async removeHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        if (!(await this.askConfirm("彻底删除习惯 [" + h.name + "] 及其全部打卡记录？", "删除后无法恢复。如果只是不再坚持，请用「归档」——打卡记录与历史统计都会保留。", { confirmText: "彻底删除", danger: true }))) return;
        this.habits = this.habits.filter((x) => x.id !== id);
        delete this.habitLogs[id];
        if (this.habitDockOpen === id) this.habitDockOpen = "";
        if (this.habitSubtaskFor === id) this.cancelHabitSubtask();
        this.saveHabits(); this.saveLogs();
      },

      /* ---- 归档（对齐滴答清单）：不再要求坚持，但打卡记录与历史统计完整保留，可恢复 ---- */
      async archiveHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        if (!(await this.askConfirm("归档习惯 [" + h.name + "]？", "归档后它不再出现在今日打卡列表，也不占名额；\n已有的打卡记录与历史统计（热力图、月评分）都会保留，随时可以在「已归档」里恢复。", { confirmText: "归档", danger: false }))) return;
        this.habits = E.setHabitArchived({ habits: this.habits }, id, true);
        if (this.habitDockOpen === id) this.habitDockOpen = "";
        if (this.habitSubtaskFor === id) this.cancelHabitSubtask();
        this.saveHabits();
        this.flash("已归档：" + h.name + "（历史记录保留，可在「已归档」里恢复）");
      },
      /* 恢复 = 回到「进行中」（名额满时先提示归档一个，避免悄悄占掉名额） */
      restoreHabit(id) {
        const h = this.habits.find((x) => x.id === id) || {};
        const others = this.habits.filter((x) => x.id !== id);
        if (!E.canAddHabit({ habits: others })) {
          this.flashErr("进行中习惯已满 " + this.MAX_HABITS + " 个，先归档一个再恢复");
          return;
        }
        this.habits = E.setHabitArchived({ habits: this.habits }, id, false);
        this.saveHabits();
        this.flash("已恢复：" + h.name + "（已回到进行中）");
      },
      /* ---- 目标 ---- */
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
      /* 年份切换：年度目标卡独立于年度热力图（yYM），可在年内提前编辑下一年的目标；
       * 范围限「今年 ~ 今年+5」，不往回翻往年（往年目标自动归档进「已归档」）。 */
      setGoalYear(y) {
        const cur = +this.thisYear || new Date().getFullYear();
        const next = Math.min(cur + 5, Math.max(cur, +y || cur));
        const changed = String(next) !== this.ygYM;
        this.ygYM = String(next);
        if (changed) { this.yearAdding = false; this.ygf.text = ""; }
      },
      shiftGoalYear(d) {
        const cur = +this.thisYear || new Date().getFullYear();
        this.setGoalYear((+this.ygYM || cur) + Number(d || 0));
      },
      addYearGoal() {
        const text = this.ygf.text.trim();
        if (!text) { this.flashErr("年度目标内容不能为空"); return; }
        /* 上限按「所选年份的在列目标数」算：每年最多 MAX_YEAR_GOALS 条，已归档不占名额 */
        if (this.yearGoalsOfYear.length >= R.MAX_YEAR_GOALS) {
          this.flashErr(this.ygYM + " 年年度目标最多 " + R.MAX_YEAR_GOALS + " 条，请先删除一条");
          return;
        }
        this.yearGoals.push({ id: S.uid(), yr: +this.ygYM, text, done: false, rating: "", ratedAt: 0, archived: false });
        this.ygf.text = "";
        this.yearAdding = false;
        this.saveYearGoals();
        this.flash("已添加 " + this.ygYM + " 年度目标：" + text);
      },
      /* 修改年度目标内容（统一文本弹层；取消 / 留空不改） */
      async editYearGoal(id) {
        const g = this.yearGoals.find((x) => x.id === id);
        if (!g) return;
        const text = await this.askPrompt("修改年度目标", { placeholder: "想完成的大事", value: g.text, confirmText: "保存" });
        if (!text || text === g.text) return;
        g.text = text;
        this.saveYearGoals();
        this.flash("已修改年度目标：" + text);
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
        this.flash("已恢复：" + g.text + (String(g.yr) === this.ygYM ? "（已回到年度目标列表）" : "（属 " + g.yr + " 年，可在年份切换里查看）"));
      },
      // 展开/收起年度目标添加表单
      openYearAdd() { this.yearAdding = true; },
      cancelYearAdd() { this.yearAdding = false; this.ygf.text = ""; },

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

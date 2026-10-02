/* app-life.mixin.js — 生活页 mixin（从 app.js 拆出，逻辑逐字未改）
 * 归属：打卡 / 目标 / 周复盘 / 趣事 / 月总结 / 年度热力图 的状态、计算与方法
 * 依赖：engine.js / store.js；挂到 window.LifeMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;

  window.LifeMixin = {
    data() {
      const today = E.today();
      return {
        cYM: E.currentMonthKey(),
        gYM: E.currentMonthKey(),
        wKey: E.currentWeekKey(),
        mYM: E.currentMonthKey(),
        yYM: String(new Date().getFullYear()),
        yearOpen: false,       // 年度打卡大图默认折叠，低频回顾再展开
        selDate: today,
        hf: { name: "", group: "健康" },
        gf: { text: "", prio: "中", current: 0, target: 1, dueDate: "" },
        ygf: { text: "" },
        goalAdding: false,      // 本月目标“添加表单”展开态
        yearAdding: false,      // 年度目标“添加表单”展开态
        ff: { date: today, content: "", tags: "" },
        funFilter: "",
        weekDraft: null,
        monthDraft: { h: "", s: "", p: "" }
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
      checkinRate() {
        return E.monthHabitRate({ habits: this.habits, habitLogs: this.habitLogs }, this.cYM);
      },
      streak() { return E.calcStreak({ habits: this.habits, habitLogs: this.habitLogs }); },
      goalsOfMonth() {
        const list = this.goals[this.gYM] || [];
        // 自动排序：未完成置顶，已完成沉底；各自保持原添加顺序
        return [...list.filter((g) => window.Engine.goalProgress(g) < 1), ...list.filter((g) => window.Engine.goalProgress(g) >= 1)];
      },
      goalStats() {
        const gs = this.goalsOfMonth;
        const done = gs.filter((g) => window.Engine.goalProgress(g) >= 1).length;
        const progress = gs.reduce((sum, g) => sum + window.Engine.goalProgress(g), 0);
        return { done, total: gs.length, pct: gs.length ? progress / gs.length : 0 };
      },
      yearGoalStats() {
        const done = this.yearGoals.filter((g) => g.done).length;
        return { done, total: this.yearGoals.length, pct: this.yearGoals.length ? done / this.yearGoals.length : 0 };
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
      weekAuto() {
        if (!this.weekDraft) return null;
        const dims = this.weekDims.map((d) => +this.weekDraft.dims[d] || 0).filter((v) => v > 0);
        if (!dims.length) return null;
        return E.r1(dims.reduce((a, b) => a + b, 0) / dims.length);
      },
      weekSavedScore() {
        return E.weekAvgScore({ weekScores: this.weekScores }, this.wKey);
      },
      previousWeekScore() {
        return E.weekAvgScore({ weekScores: this.weekScores }, E.shiftWeek(this.wKey, -1));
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
        return E.recentWeekScores({ weekScores: this.weekScores }, 8);
      },
      yearData() {
        return E.yearHeatmap({ habits: this.habits, habitLogs: this.habitLogs }, +this.yYM);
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
          a: E.monthWeekAvg({ weekScores: this.weekScores }, this.mYM) || 0,
          g: E.goalScore({ goals: this.goals }, this.mYM),
          h: E.habitScore({ habits: this.habits, habitLogs: this.habitLogs }, this.mYM),
          rate: E.monthHabitRate({ habits: this.habits, habitLogs: this.habitLogs }, this.mYM),
          streak: E.calcStreak({ habits: this.habits, habitLogs: this.habitLogs }),
          goalDone: g.done, goalTotal: g.total,
          w: this.settings.weights
        };
      },
      funList() {
        let list = this.funEvents.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
        if (this.funFilter) list = list.filter((e) => e.date.slice(0, 7) === this.funFilter);
        return list.slice(0, 30);
      }
    },

    methods: {
      /* ---- 保存（生活侧数据） ---- */
      saveGoals() { S.save("goals", this.goals); },
      saveWeeks() { S.save("weekScores", this.weekScores); S.save("weekSummaries", this.weekSummaries); },
      saveMonths() { S.save("monthSummaries", this.monthSummaries); },
      saveFuns() { S.save("funEvents", this.funEvents); },

      /* ---- 打卡 ---- */
      selectDate(d) { this.selDate = d; },
      shiftC(d) { this.cYM = E.shiftMonth(this.cYM, d); },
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
        const sym = (m) => (m.done ? " ✓" : m.miss ? " ×" : " ·");
        return c.date + "\n" + c.marks.map((m) => m.idx + " " + m.name + sym(m)).join("\n");
      },
      addHabit() {
        const name = this.hf.name.trim();
        if (!name) { this.flashErr("习惯名称不能为空"); return; }
        if (!E.canAddHabit({ habits: this.habits })) {
          this.flashErr("每月最多启用 " + this.MAX_HABITS + " 个习惯，请先停用或删除一个");
          return;
        }
        this.habits.push({ id: S.uid(), name, group: this.hf.group || "其他", active: true, createdAt: E.today() });
        this.hf.name = "";
        this.saveHabits();
        this.flash("已添加习惯：" + name);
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
      shiftG(d) { this.gYM = E.shiftMonth(this.gYM, d); },
      addGoal() {
        const text = this.gf.text.trim();
        if (!text) { this.flashErr("目标内容不能为空"); return; }
        const current = Number(this.gf.current), target = Number(this.gf.target);
        if (!Number.isFinite(current) || current < 0 || !Number.isFinite(target) || target <= 0 || current > target) {
          this.flashErr("目标进度必须满足：当前值 ≥ 0、目标值 > 0，且当前值不能超过目标值"); return;
        }
        if (!E.canAddGoal({ goals: this.goals }, this.gYM)) {
          this.flashErr("每月最多 " + this.MAX_GOALS + " 个目标，请先删除一个");
          return;
        }
        if (!this.goals[this.gYM]) this.goals[this.gYM] = [];
        const goal = { id: S.uid(), text, prio: this.gf.prio, status: "", note: "", progress: { kind: "count", current, target }, progress_current: current, progress_target: target, dueDate: this.gf.dueDate || "" };
        this.syncGoalStatus(goal);
        this.goals[this.gYM].push(goal);
        this.gf.text = "";
        this.gf.current = 0; this.gf.target = 1; this.gf.dueDate = "";
        this.goalAdding = false;
        this.saveGoals();
        this.flash("已添加目标：" + text);
      },
      toggleGoal(g) {
        const toDone = window.Engine.goalProgress(g) < 1;
        if (toDone) g.progress.current = g.progress.target;
        else g.progress.current = 0;
        this.syncGoalStatus(g);
        this.saveGoals();
        if (toDone) this.awardGoal(g);
      },
      clearGoalState(g) { g.status = ""; this.saveGoals(); },
      async removeGoal(id) {
        if (!(await this.askConfirm("删除该目标？", "删除后目标及其当前进度会从本月列表中移除。", { confirmText: "删除", danger: true }))) return;
        this.goals[this.gYM] = (this.goals[this.gYM] || []).filter((x) => x.id !== id);
        this.saveGoals();
      },
      // 展开/收起本月目标添加表单
      openGoalAdd() { this.goalAdding = true; },
      cancelGoalAdd() { this.goalAdding = false; this.gf.text = ""; this.gf.current = 0; this.gf.target = 1; this.gf.dueDate = ""; },

      /* ---- 年度目标（ls_yearGoals，供月度 AI 复盘报告引用） ---- */
      saveYearGoals() { S.save("yearGoals", this.yearGoals); },
      addYearGoal() {
        const text = this.ygf.text.trim();
        if (!text) { this.flashErr("年度目标内容不能为空"); return; }
        if (this.yearGoals.length >= R.MAX_YEAR_GOALS) {
          this.flashErr("年度目标最多 " + R.MAX_YEAR_GOALS + " 条，请先删除一条");
          return;
        }
        this.yearGoals.push({ id: S.uid(), text, done: false });
        this.ygf.text = "";
        this.yearAdding = false;
        this.saveYearGoals();
        this.flash("已添加年度目标：" + text);
      },
      toggleYearGoal(g) {
        const toDone = !g.done;
        g.done = toDone;
        this.saveYearGoals();
        if (toDone) this.awardYearGoal(g);
      },
      async removeYearGoal(id) {
        if (!(await this.askConfirm("删除该年度目标？", "删除后该年度目标及其完成状态将被移除。", { confirmText: "删除", danger: true }))) return;
        this.yearGoals = this.yearGoals.filter((x) => x.id !== id);
        this.saveYearGoals();
      },
      // 展开/收起年度目标添加表单
      openYearAdd() { this.yearAdding = true; },
      cancelYearAdd() { this.yearAdding = false; this.ygf.text = ""; },

      /* ---- 周复盘 ---- */
      shiftW(d) {
        this.wKey = E.shiftWeek(this.wKey, d);
        this.loadWeekDraft();
      },
      loadWeekDraft() {
        const ws = this.weekScores[this.wKey] || {};
        const sm = this.weekSummaries[this.wKey] || {};
        // 存储为 0-10 分，界面按 5 星显示（÷2）
        const dims = {};
        this.weekDims.forEach((d) => { dims[d] = ws[d] ? E.r1(ws[d] / 2) : 0; });
        this.weekDraft = {
          dims,
          highlights: sm.highlights || "",
          shortcomings: sm.shortcomings || "",
          nextPlan: sm.nextPlan || "",
          override: !!sm.override,
          total: sm.override ? E.r1(sm.total / 2) : null
        };
      },
      setDim(d, n) {
        if (!this.weekDraft) return;
        if ((+this.weekDraft.dims[d] || 0) === n) this.weekDraft.dims[d] = 0; // 再点同星清空
        else this.weekDraft.dims[d] = n;
      },
      saveWeek() {
        if (!this.weekDraft) return;
        const dims = {};
        this.weekDims.forEach((d) => { dims[d] = Math.round((+this.weekDraft.dims[d] || 0) * 2); });
        this.weekScores[this.wKey] = dims;
        this.weekSummaries[this.wKey] = {
          highlights: this.weekDraft.highlights,
          shortcomings: this.weekDraft.shortcomings,
          nextPlan: this.weekDraft.nextPlan,
          override: this.weekDraft.override,
          total: this.weekDraft.override ? Math.round((+this.weekDraft.total || 0) * 2) : 0
        };
        this.saveWeeks();
        this.awardWeek(this.wKey);
        this.flash("已保存 " + this.wKey + " 周复盘");
      },
      clearOverride() { this.weekDraft.override = false; this.weekDraft.total = null; },

      /* ---- 月总结 ---- */
      shiftM(d) { this.mYM = E.shiftMonth(this.mYM, d); this.loadMonthDraft(); },
      loadMonthDraft() {
        const s = this.monthSummaries[this.mYM] || {};
        this.monthDraft = { h: s.highlights || "", s: s.shortcomings || "", p: s.nextPlan || "" };
      },
      saveMonthSummary() {
        this.monthSummaries[this.mYM] = {
          highlights: this.monthDraft.h,
          shortcomings: this.monthDraft.s,
          nextPlan: this.monthDraft.p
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
})();

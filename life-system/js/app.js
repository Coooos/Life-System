/* app.js — 生活系统应用层 v3.0（Vue 3 options API，侧边栏布局 + 蓝白主题）
 * 依赖：vue / rules-config / engine / store / report / app-templates
 *       app-life.mixin（今日/目标/复盘）/ app-finance.mixin（财务）/ app-shop.mixin（积分商城）
 * 本文件保留：基础壳（页面路由 / 设置 / 备份 / 通用保存）；模板在 app-templates.js
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;
  const THEME_KEY = "ls_theme";
  const THEME_MESSAGE = "life-system-theme";

  const App = {
    mixins: [window.LifeMixin, window.FinanceMixin, window.ShopMixin, window.AnniMixin, window.DashMixin],

    data() {
      return {
        page: "today",
        /* 图标统一为彩色 emoji，与卡片标题的 emoji 圆底同一套视觉语言 */
        navGroups: [
          { label: "今天", items: [{ key: "today", name: "今天", icon: "🌅" }, { key: "countdown", name: "倒数日", icon: "⏳" }] },
          { label: "成长", items: [
            { key: "goals", name: "目标", icon: "🎯" },
            { key: "review", name: "周/月复盘", icon: "🔄" }
          ] },
          { label: "财务", items: [
            { key: "finance", name: "收支", icon: "💰" },
            { key: "wealth", name: "理财", icon: "📈" }
          ] },
          { label: "奖励", items: [
            { key: "shop", name: "奖励", icon: "🎁" },
            { key: "mine", name: "设置", icon: "⚙️" }
          ] }
        ],
        navOpen: false,
        wealthLoaded: false,
        saveState: S.getSaveState(),
        saveStateUnsubscribe: null,
        dbFile: "",
        dbDiagnosis: null,
        lastDbBackup: null,

        wdH: 900,
        showSettings: false,
        archiveOpen: false,     // 今日页「已归档习惯」折叠区
        idleOpen: false,        // 今日页「已停用习惯」折叠区（导入历史数据后可能有几十条）
        MAX_HABITS: R.MAX_HABITS,
        MAX_GOALS: R.MAX_GOALS,
        MAX_YEAR_GOALS: R.MAX_YEAR_GOALS,
        groups: R.DEFAULT_GROUPS,
        weekDays: ["一", "二", "三", "四", "五", "六", "日"],
        hasServer: location.protocol === "http:",
        obsDir: "D:\\桌面\\个人体系笔记\\1-Life&Wealth\\B20复盘\\收支记录&复盘\\月度记录",

        habits: S.load("habits"),
        habitLogs: S.load("habitLogs"),
        goals: S.load("goals"),
        yearGoals: S.load("yearGoals"),
        weekScores: S.load("weekScores"),
        weekSummaries: S.load("weekSummaries"),
        monthSummaries: S.load("monthSummaries"),
        funEvents: S.load("funEvents"),
        transactions: S.load("transactions"),
        financeSummaries: S.load("financeSummaries"),
        financeReviews: S.load("financeReviews"),
        budgets: S.load("budgets"),
        settings: S.load("settings"),

        showBackupTip: false,
        backupDays: 0,
        msg: null,
        err: null,
        confirmDialog: null,
        reportBusy: false,
        dbStats: null,
        actions: S.load("actions"),
        actionDraft: { title: "", dueDate: "", status: "next" },
        actionFormOpen: false,
        actionInboxOpen: false,
        actionDoneOpen: false,
        goalActionDrafts: {},
        actionUndoRef: null,
        actionUndoTimer: null,
        quickOpen: false,
        quickType: "action",
        quickDraft: { title: "", dueDate: "", status: "next", goalText: "", funContent: "", txType: "out", txAmount: null, txCategory: "餐饮", txNote: "" }
      };
    },

    computed: {
      activeHabits() { return this.habits.filter((h) => h.active && !h.archived); },
      /* 停用：不在今日列表、不占名额，但历史统计仍算（否则上个月热力图会整片空白） */
      idleHabits() { return this.habits.filter((h) => !h.active && !h.archived); },
      /* 归档：封存，不进列表也不进统计；打卡记录仍在库里，可随时恢复 */
      archivedHabits() { return this.habits.filter((h) => !!h.archived); },
      activeCount() { return E.activeHabitCount({ habits: this.habits }); },
      canAddHabit() { return E.canAddHabit({ habits: this.habits }); },
      canAddGoal() { return E.canAddGoal({ goals: this.goals }, this.gYM); },
      todayStr() { return E.today(); },
      dbMode() { return S.mode(); },
      storageHint() {
        return this.dbMode === "db"
          ? (this.dbFile ? "数据主存储：SQLite · " + this.dbFile : "数据主存储：SQLite")
          : "当前数据仅保存在此浏览器，未写入 SQLite";
      },
      ringStats() {
        const o = this.overview;
        const p = (v) => Math.max(0, Math.min(100, v * 10));
        return [
          { k: "周评分平均", val: o.a.toFixed(1), pct: p(o.a) },
          { k: "目标完成度", val: o.g.toFixed(1), pct: p(o.g) },
          { k: "习惯培养度", val: o.h.toFixed(1), pct: p(o.h) },
          { k: "打卡完成率", val: o.rate.toFixed(0) + "%", pct: o.rate }
        ];
      },
      todayActionCount() {
        const habits = this.activeHabits.filter((h) => !this.isDoneToday(h.id)).length;
        const goals = (this.goalsOfMonth || []).filter((g) => E.goalProgress(g) < 1 && !g.done).length;
        return habits + goals + this.actionList.length;
      },
      todayDoneCount() {
        return this.activeHabits.filter((h) => this.isDoneToday(h.id)).length;
      },
      actionList() {
        const today = E.today();
        return (this.actions || []).filter((a) => a && a.status === "next").slice().sort((a, b) => {
          const ad = a.dueDate || "9999-99-99";
          const bd = b.dueDate || "9999-99-99";
          const ao = a.dueDate && a.dueDate < today ? 0 : 1;
          const bo = b.dueDate && b.dueDate < today ? 0 : 1;
          return (ao - bo) || (ad < bd ? -1 : ad > bd ? 1 : 0) || ((+a.sortOrder || 0) - (+b.sortOrder || 0));
        });
      },
      todayActions() { return this.actionList.slice(0, 3); },
      moreActionCount() { return Math.max(0, this.actionList.length - this.todayActions.length); },
      actionInbox() { return (this.actions || []).filter((a) => a && a.status === "inbox").slice().sort((a, b) => (a.createdAt || "") < (b.createdAt || "") ? -1 : 1); },
      recentDoneActions() {
        return (this.actions || []).filter((a) => a && a.status === "done").slice().sort((a, b) => (a.completedAt || "") < (b.completedAt || "") ? 1 : -1).slice(0, 5);
      },
      nextTodayAction() {
        const action = this.actionList[0];
        if (action) return { type: "action", id: action.id, label: "完成：" + action.title };
        const habit = this.activeHabits.find((h) => !this.isDoneToday(h.id));
        if (habit) return { type: "habit", id: habit.id, label: "打卡：" + habit.name };
        const goal = (this.goalsOfMonth || []).find((g) => E.goalProgress(g) < 1 && !g.done);
        if (goal) return { type: "goal", id: goal.id, label: "推进目标：" + goal.text };
        return null;
      }
    },

    methods: {
      saveActions() { S.save("actions", this.actions); },
      findAction(id) { return (this.actions || []).find((a) => a.id === id); },
      createAction(title, options) {
        title = String(title || "").trim();
        if (!title) { this.flashErr("行动内容不能为空"); return; }
        options = options || {};
        const nextOrder = (this.actions || []).reduce((m, a) => Math.max(m, Number(a.sortOrder) || 0), -1) + 1;
        this.actions.push({
          id: S.uid(), title, status: options.status === "inbox" ? "inbox" : "next",
          dueDate: options.dueDate || "", source: options.source || "manual", sourceId: options.sourceId || "",
          createdAt: E.today(), completedAt: "", sortOrder: nextOrder, note: ""
        });
        this.saveActions();
        return this.actions[this.actions.length - 1];
      },
      addAction() {
        const title = String(this.actionDraft.title || "").trim();
        if (!this.createAction(title, { dueDate: this.actionDraft.dueDate, status: this.actionDraft.status })) return;
        this.actionDraft = { title: "", dueDate: "", status: "next" };
        this.actionFormOpen = false;
        this.flash("已添加行动：" + title);
      },
      actionSourceLabel(action) {
        const labels = { manual: "手动添加", goal: "目标", review: "周复盘", finance: "财务", wealth: "理财" };
        return labels[(action || {}).source] || "其他来源";
      },
      actionDate(offset) {
        const d = new Date(E.today() + "T00:00:00");
        d.setDate(d.getDate() + Number(offset || 0));
        return E.ymd(d);
      },
      postponeAction(action, offset) {
        if (!action) return;
        action.dueDate = this.actionDate(offset);
        this.saveActions();
        this.flash("已延期到 " + action.dueDate);
      },
      clearActionDue(action) {
        if (!action) return;
        action.dueDate = "";
        this.saveActions();
        this.flash("已清除截止日期");
      },
      addGoalAction(g) {
        if (!g) return;
        const title = String(this.goalActionDrafts[g.id] || "").trim();
        if (!title) { this.flashErr("先填写这个目标的下一步行动"); return; }
        this.createAction(title, { dueDate: g.dueDate, source: "goal", sourceId: g.id });
        delete this.goalActionDrafts[g.id];
        this.flash("已转成行动：" + title);
      },
      addReviewActions() {
        if (!this.weekDraft) return;
        const lines = String(this.weekDraft.nextPlan || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) { this.flashErr("先在下周计划中每行写一条行动"); return; }
        let added = 0;
        lines.forEach((title) => { if (this.createAction(title, { source: "review", sourceId: this.wKey })) added++; });
        this.flash("已转成 " + added + " 条行动");
      },
      openQuick(type) {
        this.quickType = type || "action";
        this.quickOpen = true;
        this.quickDraft = { title: "", dueDate: "", status: "next", goalText: "", funContent: "", txType: "out", txAmount: null, txCategory: (this.settings.outCats || [])[0] || "餐饮", txNote: "" };
        this.$nextTick(() => { const el = document.querySelector(".quick-modal input, .quick-modal textarea"); if (el) el.focus(); });
      },
      closeQuick() { this.quickOpen = false; },
      submitQuick() {
        const q = this.quickDraft || {};
        if (this.quickType === "action") {
          const title = String(q.title || "").trim();
          if (!this.createAction(title, { dueDate: q.dueDate, status: q.status })) return;
          this.flash("已添加行动：" + title);
        } else if (this.quickType === "goal") {
          const text = String(q.goalText || "").trim();
          if (!text) { this.flashErr("目标内容不能为空"); return; }
          this.gf.text = text; this.gf.current = 0; this.gf.target = 1; this.gf.dueDate = ""; this.gf.prio = "中";
          this.quickOpen = false; this.page = "goals"; this.goalAdding = true; return;
        } else if (this.quickType === "fun") {
          const content = String(q.funContent || "").trim();
          if (!content) { this.flashErr("趣事内容不能为空"); return; }
          this.ff.content = content; this.addFun();
        } else if (this.quickType === "tx") {
          const amount = Number(q.txAmount);
          if (!Number.isFinite(amount) || amount <= 0) { this.flashErr("金额必须大于 0"); return; }
          this.tf.type = q.txType === "in" ? "in" : "out"; this.tf.amount = amount;
          const cats = this.tf.type === "in" ? this.settings.inCats : this.settings.outCats;
          this.tf.category = q.txCategory || cats[0] || "其他"; this.tf.note = String(q.txNote || ""); this.addTx();
        }
        this.quickOpen = false;
      },
      completeAction(action) {
        if (!action) return;
        action.status = "done";
        action.completedAt = E.today();
        this.saveActions();
        this.actionUndoRef = action;
        if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
        this.actionUndoTimer = setTimeout(() => { this.actionUndoRef = null; this.actionUndoTimer = null; }, 5000);
        this.flash("已完成：" + action.title);
      },
      undoAction(action) {
        if (!action) return;
        action.status = "next";
        action.completedAt = "";
        this.saveActions();
        if (this.actionUndoRef && this.actionUndoRef.id === action.id) {
          this.actionUndoRef = null;
          if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
          this.actionUndoTimer = null;
        }
        this.flash("已恢复行动：" + action.title);
      },
      archiveAction(action) {
        if (!action) return;
        action.status = "archived";
        this.saveActions();
        this.flash("已归档：" + action.title);
      },
      promoteAction(action) {
        if (!action) return;
        action.status = "next";
        this.saveActions();
        this.flash("已加入下一步：" + action.title);
      },
      removeAction(action) {
        if (!action) return;
        this.actions = (this.actions || []).filter((a) => a.id !== action.id);
        this.saveActions();
        this.flash("已删除行动");
      },
      normalizeGoals() {
        let changed = false;
        Object.keys(this.goals || {}).forEach((ym) => {
          (this.goals[ym] || []).forEach((g) => {
            const hasProgress = g.progress && typeof g.progress === "object";
            if (!hasProgress) {
              const targetValue = Number(g.progress_target);
              const currentValue = Number(g.progress_current);
              const target = Number.isFinite(targetValue) && targetValue > 0 ? targetValue : 1;
              const current = Number.isFinite(currentValue) && currentValue >= 0
                ? Math.min(currentValue, target)
                : g.status === "done" ? target : g.status === "partial" ? target * 0.5 : 0;
              g.progress = { kind: "count", current, target };
              changed = true;
            } else {
              const current = Number(g.progress.current);
              const target = Number(g.progress.target);
              if (!Number.isFinite(current) || current < 0 || !Number.isFinite(target) || target <= 0) {
                g.progress = { kind: "count", current: 0, target: 1 };
                changed = true;
              }
            }
            g.progress_current = g.progress.current;
            g.progress_target = g.progress.target;
            if (g.dueDate === undefined) { g.dueDate = ""; changed = true; }
            this.syncGoalStatus(g);
          });
        });
        if (changed) this.saveGoals();
      },
      syncGoalStatus(g) {
        const p = E.goalProgress(g);
        g.status = p >= 1 ? "done" : p > 0 ? "partial" : "";
        if (g.progress) {
          g.progress_current = g.progress.current;
          g.progress_target = g.progress.target;
        }
      },
      goalProgressPct(g) { return Math.round(E.goalProgress(g) * 100); },
      updateGoalProgress(g, current) {
        const n = Number(current);
        if (!Number.isFinite(n) || n < 0) { this.flashErr("进度必须是大于等于 0 的数字"); return; }
        const wasDone = E.goalProgress(g) >= 1;
        g.progress.current = Math.min(n, Number(g.progress.target));
        this.syncGoalStatus(g);
        this.saveGoals();
        this.flash(g.status === "done" ? "目标已完成：" + g.text : "目标进度已更新：" + this.goalProgressPct(g) + "%");
        if (g.status === "done") this.awardGoal(g);
        else if (wasDone) this.revokeGoalAward(g);
      },
      flash(m) { this.msg = m; this.err = null; setTimeout(() => (this.msg = null), 2600); },
      flashErr(e) { this.err = e; this.msg = null; setTimeout(() => (this.err = null), 4000); },
      retrySave() { return S.retrySave(); },
      askConfirm(title, message, options) {
        return new Promise((resolve) => {
          this.confirmDialog = Object.assign({
            title, message, confirmText: "继续", cancelText: "取消", danger: true, resolve
          }, options || {});
        });
      },
      resolveConfirm(value) {
        const dialog = this.confirmDialog;
        this.confirmDialog = null;
        if (dialog && dialog.resolve) dialog.resolve(!!value);
      },
      focusFun() {
        const input = document.querySelector('.fun-input');
        if (input) input.focus();
      },
      normalizeTheme(theme) { return theme === "dark" ? "dark" : "light"; },
      applyTheme(theme) {
        const next = this.normalizeTheme(theme);
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
        const frame = this.$refs && this.$refs.wdFrame;
        if (frame && frame.contentWindow) {
          try {
            const targetOrigin = location.origin === "null" ? "*" : location.origin;
            frame.contentWindow.postMessage({ type: THEME_MESSAGE, theme: next }, targetOrigin);
          } catch (e) { /* ignore */ }
        }
      },
      setTheme(theme) {
        const next = this.normalizeTheme(theme);
        this.settings.theme = next;
        this.applyTheme(next);
        this.saveSettings();
      },
      syncWealthTheme() { this.applyTheme(this.settings.theme); },
      saveHabits() { S.save("habits", this.habits); },
      saveLogs() { S.save("habitLogs", this.habitLogs); },
      saveSettings() { S.save("settings", this.settings); },

      goPage(key) {
        if (window.Logger) Logger.debug("切换页面:", key);
        this.page = key;
        this.navOpen = false;
        if (key === "wealth") {
          this.wealthLoaded = true;
          this._ensureWdFit();
        } else this._stopWdFit();
      },
      openSettings() {
        this.showSettings = true;
        if (S.mode() === "db") this.loadDbStats();
      },

      /* 数据库状态：各集合存活 / 软删条数 */
      loadDbStats() {
        fetch("/api/db/stats")
          .then((r) => r.json())
          .then((d) => { if (d && d.ok) { this.dbStats = d.stats.collections; this.dbFile = d.stats.file || ""; } })
          .catch((e) => { if (window.Logger) Logger.warn("数据库状态读取失败:", e.message); });
      },
      runDbDiagnosis() {
        if (this.dbMode !== "db") return;
        fetch("/api/db/diagnose")
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.msg) || "诊断失败");
            this.dbDiagnosis = d.report;
            const n = d.report.errors.length + d.report.warnings.length;
            this.flash(n ? "诊断完成：发现 " + n + " 项需要关注" : "诊断完成：未发现问题");
          })
          .catch((e) => this.flashErr("诊断失败：" + e.message));
      },
      backupDbNow() {
        if (this.dbMode !== "db") { this.flashErr("当前是浏览器降级模式，请先导出 JSON"); return Promise.resolve(null); }
        return fetch("/api/db/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keep: 5 }) })
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.msg) || "备份失败");
            this.lastDbBackup = d.backup;
            try { localStorage.setItem("ls_lastDbBackup", new Date().toISOString()); } catch (e) { /* ignore */ }
            this.flash("SQLite 备份已创建");
            return d.backup;
          })
          .catch((e) => { this.flashErr("SQLite 备份失败：" + e.message); return null; });
      },
      /* 生命周期终态：物理清除 30 天前软删的记录 */
      purgeDb() {
        fetch("/api/db/purge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days: 30 })
        })
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.msg) || "清理失败");
            const n = Object.values(d.purged || {}).reduce((a, b) => a + b, 0);
            this.flash(n ? "已清理 " + n + " 条旧记录" : "没有需要清理的记录");
            this.loadDbStats();
          })
          .catch((e) => this.flashErr("清理失败：" + e.message));
      },
      fmtMoney(v) {
        if (v === null || v === undefined || isNaN(v)) return "—";
        return Number(Math.round(v * 100) / 100).toLocaleString("zh-CN");
      },
      habitStreak(id) {
        const logs = this.habitLogs[id] || {};
        const d = new Date();
        if (!E.isDoneVal(logs[E.ymd(d)])) d.setDate(d.getDate() - 1);
        let n = 0;
        while (E.isDoneVal(logs[E.ymd(d)])) { n++; d.setDate(d.getDate() - 1); }
        return n;
      },

      /* 理财 iframe 高度自适应 */
      _ensureWdFit() {
        if (this._wdFitOn) return;
        this._wdFitOn = true;
        const tryObserver = () => {
          const f = this.$refs.wdFrame;
          if (!f || !f.contentDocument || !f.contentDocument.body || typeof ResizeObserver === "undefined") return false;
          try {
            const ro = new ResizeObserver(() => {
              const h = f.contentDocument.body.scrollHeight;
              if (h > 100) this.wdH = h + 30;
            });
            ro.observe(f.contentDocument.body);
            this._wdRO = ro;
            const h = f.contentDocument.body.scrollHeight;
            if (h > 100) this.wdH = h + 30;
            return true;
          } catch (e) { return false; }
        };
        if (tryObserver()) return;
        if (!this._wdTimer) this._wdTimer = setInterval(this.fitWd, 500);
      },
      _stopWdFit() {
        if (this._wdRO) { try { this._wdRO.disconnect(); } catch (e) { /* ignore */ } this._wdRO = null; }
        if (this._wdTimer) { clearInterval(this._wdTimer); this._wdTimer = null; }
        this._wdFitOn = false;
      },
      fitWd() {
        try {
          const f = this.$refs.wdFrame;
          if (!f || !f.contentDocument || !f.contentDocument.body) return;
          if (!this._wdRO && typeof ResizeObserver !== "undefined") {
            try {
              const ro = new ResizeObserver(() => {
                const h = f.contentDocument.body.scrollHeight;
                if (h > 100) this.wdH = h + 30;
              });
              ro.observe(f.contentDocument.body);
              this._wdRO = ro;
              if (this._wdTimer) { clearInterval(this._wdTimer); this._wdTimer = null; }
            } catch (e) { /* 保持轮询 */ }
          }
          const h = f.contentDocument.body.scrollHeight;
          if (h > 100 && Math.abs(h - this.wdH) > 20) this.wdH = h + 30;
        } catch (e) { /* ignore */ }
      },

      /* 备份提醒 */
      doBackupNow() {
        this.doExport();
        if (this.dbMode === "db") this.backupDbNow();
        localStorage.setItem("ls_lastBackup", E.today());
        this.showBackupTip = false;
      },
      snoozeBackup() {
        sessionStorage.setItem("ls_backupSnoozed", E.today());
        this.showBackupTip = false;
      },
      offBackup() {
        localStorage.setItem("ls_backupOff", "1");
        this.showBackupTip = false;
      },
      checkBackup() {
        try {
          if (localStorage.getItem("ls_backupOff")) return;
          const last = localStorage.getItem("ls_lastBackup");
          let days = null;
          if (last) {
            const t = new Date(last), n = new Date();
            days = Math.floor((n - t) / 864e5);
          }
          if (days === null || days > 7) {
            if (sessionStorage.getItem("ls_backupSnoozed") === E.today()) return;
            this.backupDays = days === null ? 0 : days;
            this.showBackupTip = true;
          }
        } catch (e) { /* ignore */ }
      },

      /* 设置 */
      addDim() {
        const name = prompt("新维度名称：");
        if (!name || !name.trim()) return;
        if (this.settings.weekDims.includes(name.trim())) { this.flashErr("维度已存在"); return; }
        this.settings.weekDims.push(name.trim());
        this.saveSettings();
        this.flash("已添加维度");
      },
      removeDim(i) { this.settings.weekDims.splice(i, 1); this.saveSettings(); },
      addCat() {
        const name = prompt("新支出分类：");
        if (!name || !name.trim()) return;
        if (this.settings.outCats.includes(name.trim())) { this.flashErr("分类已存在"); return; }
        this.settings.outCats.push(name.trim());
        this.saveSettings();
        this.flash("已添加分类");
      },
      removeCat(i) { this.settings.outCats.splice(i, 1); this.saveSettings(); },
      addInCat() {
        const name = prompt("新收入分类：");
        if (!name || !name.trim()) return;
        if (this.settings.inCats.includes(name.trim())) { this.flashErr("分类已存在"); return; }
        this.settings.inCats.push(name.trim());
        this.saveSettings();
        this.flash("已添加分类");
      },
      removeInCat(i) { this.settings.inCats.splice(i, 1); this.saveSettings(); },
      saveWeights() {
        const w = this.settings.weights;
        const sum = (+w.week || 0) + (+w.goal || 0) + (+w.habit || 0);
        if (sum !== 100) { this.flashErr("三项权重之和必须为 100，当前 " + sum); return; }
        this.saveSettings();
        this.flash("权重已保存");
      },
      doExport() {
        S.downloadJSON(S.exportAll(), "生活系统备份-" + E.today() + ".json");
        this.flash("已导出备份文件");
      },
      onImportFile(ev) {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          let dump;
          try { dump = JSON.parse(reader.result); }
          catch (e) { this.flashErr("导入失败：JSON 格式不正确"); return; }
          const preview = S.previewImport(dump);
          if (!preview.ok) { this.flashErr("导入失败：" + preview.errors.slice(0, 3).join("；")); return; }
          const countText = Object.entries(preview.counts).filter(([, n]) => n > 0).map(([k, n]) => k + " " + n).join("、") || "空数据";
          if (!(await this.askConfirm("确认导入备份？", "这会覆盖当前数据。文件包含：" + countText + "。导入前会自动创建 SQLite 保护备份。", { confirmText: "导入", danger: true }))) return;
          const apply = () => {
            try {
              S.importAll(dump);
              this.reloadAll();
              this.flash("导入完成");
            } catch (e) { this.flashErr("导入失败：" + e.message); }
          };
          if (this.dbMode === "db") this.backupDbNow().then((backup) => { if (backup) apply(); });
          else apply();
        };
        reader.readAsText(file, "utf-8");
        ev.target.value = "";
      },
      doMigrate() {
        const r = S.migrateFromV1();
        if (r.ok) { this.reloadAll(); this.flash(r.msg); }
        else this.flashErr(r.msg);
      },
      saveObsDir() {
        /* obsDir 是本机文件路径设置，不属于 SQLite 集合；单独使用稳定的 localStorage key。 */
        try { localStorage.setItem("ls_obsDir", String(this.obsDir || "").trim()); } catch (e) { /* ignore */ }
        this.flash("财务目录已保存");
      },
      genMonthReport() {
        if (this.reportBusy) return;
        const store = {
          habits: this.habits, habitLogs: this.habitLogs, goals: this.goals,
          yearGoals: this.yearGoals, weekScores: this.weekScores,
          weekSummaries: this.weekSummaries, monthSummaries: this.monthSummaries,
          funEvents: this.funEvents, transactions: this.transactions,
          financeSummaries: this.financeSummaries,
          financeReviews: this.financeReviews,
          budgets: this.budgets, settings: this.settings
        };
        const md = window.Report.build(store, this.mYM);
        if (!md) { this.flashErr("月份格式不正确"); return; }
        const filename = this.mYM + "月度复盘报告.md";
        const done = (path) => this.flash("已生成：" + path + "。打开豆包 → 上传该文件 → 让 AI 评判");
        if (this.hasServer) {
          this.reportBusy = true;
          fetch("/api/report/" + this.mYM, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: md, dir: this.obsDir })
          })
            .then((r) => r.json())
            .then((d) => {
              if (d.ok) done(d.file);
              else this.flashErr("生成失败：" + d.msg);
            })
            .catch((e) => { this.flashErr("生成失败：" + e.message); this.downloadMd(md, filename); })
            .finally(() => { this.reportBusy = false; });
        } else {
          this.downloadMd(md, filename);
          done(filename);
        }
      },
      downloadMd(md, filename) {
        const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
      },
      reloadAll() {
        this.habits = S.load("habits");
        this.habitLogs = S.load("habitLogs");
        this.goals = S.load("goals");
        this.normalizeGoals();
        this.yearGoals = S.load("yearGoals");
        this.weekScores = S.load("weekScores");
        this.weekSummaries = S.load("weekSummaries");
        this.monthSummaries = S.load("monthSummaries");
        this.actions = S.load("actions");
        this.funEvents = S.load("funEvents");
        this.transactions = S.load("transactions");
        this.financeSummaries = S.load("financeSummaries");
        this.financeReviews = S.load("financeReviews");
        this.budgets = S.load("budgets");
        this.pointLogs = S.load("pointLogs");
        this.shopItems = S.load("shopItems");
        this.redemptions = S.load("redemptions");
        this.anniversaries = S.load("anniversaries");
        this.settings = S.load("settings");
        if (this.weekDraft) this.loadWeekDraft();
        this.loadMonthDraft();
      }
    },

    mounted() {
      this.saveStateUnsubscribe = S.onSaveStateChange((state) => { this.saveState = state; });
      this.applyTheme(this.settings.theme);
      try {
        const saved = localStorage.getItem("ls_obsDir");
        if (saved) this.obsDir = saved;
        this.lastDbBackup = localStorage.getItem("ls_lastDbBackup") || null;
      } catch (e) { /* ignore */ }
      this.loadWeekDraft();
      this.loadFinanceTotalInput();
      this.normalizeGoals();
      this.checkBackup();
    },

    beforeUnmount() {
      if (this.saveStateUnsubscribe) this.saveStateUnsubscribe();
    },

    template: window.TPL.full
  };

  /* 数据先落地再挂载：db 模式要等数据库灌进内存镜像，file:// 模式立即返回 */
  S.boot()
    .catch(() => "local")
    .then((m) => {
      if (window.Logger) Logger.info("存储模式:", m);
      Vue.createApp(App).mount("#app");
    })
    .catch((e) => {
      if (window.Logger) Logger.error("启动失败:", e && e.message);
      document.body.innerHTML =
        '<div style="padding:40px;font:14px/1.8 system-ui">启动失败：' +
        (e && e.message ? e.message : e) + '</div>';
    });
})();

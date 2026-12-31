/* app.js — 生活系统应用层 v3.0（Vue 3 options API，侧边栏布局 + 蓝白主题）
 * 依赖：vue / rules-config / engine / store / report / js/ui/templates/*
 *       app-life.mixin（打卡/目标）/ app-review.mixin（周月复盘）/ app-finance.mixin（财务）/ app-shop.mixin（积分商城）
 * 本文件保留：基础壳（页面路由 / 设置 / 备份 / 通用保存）；模板在 js/ui/templates/
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;
  const THEME_KEY = "ls_theme";
  /* 三套主题（侧栏按钮按此顺序循环切换）：日间 → 午夜 → 石墨。
   * 石墨终端在 DOM 上是 data-theme="dark" + data-palette="graphite"（复用 dark 明暗结构，tokens.css 里再用更高特异性的块覆盖配色）。 */
  const THEME_ORDER = ["light", "dark", "graphite"];
  const THEME_META = {
    light: { name: "日间终端", short: "日间", icon: "sun" },
    dark: { name: "午夜终端", short: "午夜", icon: "moon" },
    graphite: { name: "石墨终端", short: "石墨", icon: "palette" }
  };
  /* 并发冲突提示用的集合中文名（没有列出的集合直接显示键名） */
  const COLLECTION_LABELS = {
    habits: "习惯", habitLogs: "打卡记录", tasks: "任务", taskLists: "清单", taskLogs: "周期任务记录",
    goals: "月度目标", yearGoals: "年度目标", weekScores: "周评分", weekSummaries: "周复盘",
    monthSummaries: "月复盘", transactions: "收支流水", budgets: "预算",
    financeSummaries: "财务汇总", financeReviews: "财务复盘", pointLogs: "积分流水", shopItems: "奖励商品",
    redemptions: "兑换记录", anniversaries: "倒数日", bodyMetrics: "体重体围", workouts: "训练记录",
    bodyChecks: "体检记录", injuries: "伤病记录", bodyReports: "AI 体型报告", settings: "设置", actions: "旧行动"
  };

  /* 极简 hash 路由：只同步顶层 page（#/action-center 等 10 个页面）。
     理财 tab 等组件内部状态不进 hash；node 测试 vm / 无 location 环境安全降级。 */
  const HASH_PAGES = ["action-center", "today", "recurring", "countdown", "review", "health", "wealth", "dashboard", "shop", "mine"];
  function readHashPage() {
    try {
      if (typeof window === "undefined" || !window.location) return null;
      const m = /^#\/?([a-z-]+)/.exec(window.location.hash || "");
      if (!m) return null;
      let key = m[1];
      if (key === "tasks") key = "action-center"; /* 旧入口兼容 */
      return HASH_PAGES.indexOf(key) >= 0 ? key : null;
    } catch (e) { return null; }
  }
  function writeHashPage(key) {
    try {
      if (typeof window === "undefined" || !window.location || !window.history) return;
      const want = "#/" + key;
      if (window.location.hash !== want) window.history.replaceState(null, "", want);
    } catch (e) { /* file:// 或受限环境忽略 */ }
  }

  const App = {
    mixins: [window.LifeMixin, window.ReviewMixin, window.FinanceMixin, window.ShopMixin, window.AnniMixin, window.DashMixin, window.HealthMixin],

    components: { WealthPanel: window.WealthPanel },

    data() {
      return {
        page: "action-center",
        /* 全局时间锚点：所有按月/周/日展示的模块共用，默认今天，可编辑任意日期 */
        anchorDate: E.today(),
        habitFormOpen: false,
        tasks: S.load("tasks"),
        taskLists: S.load("taskLists"),
        /* 行动中心三视图：list 列表 / board 看板 / calendar 月历（原任务工作台已并入行动中心） */
        taskMode: "list",
        /* 列表视图折叠状态：本月/年度目标默认折叠，「今日行动」（任务 + 习惯同一张卡）默认展开 */
        acTaskOpen: true,
        acGoalOpen: false,
        acYearOpen: false,
        calMonth: E.today().slice(0, 7),
        selectedTaskId: "",
        taskDraftTitle: "",
        taskCreateDate: "",
        /* 任务抽屉里子任务（checklist）的输入草稿；切换 / 关闭抽屉时清空 */
        subtaskDraft: "",
        /* 习惯子任务（方案 A 起收进习惯详情面板）：内联添加框草稿 + 当前展开的习惯 id（同一时间只开一个） */
        habitSubtaskDraft: "",
        habitSubtaskFor: "",
        /* 今日习惯胶囊条：当前点开详情面板的习惯 id（"" = 全部收起；再点同一个 = 收起） */
        habitDockOpen: "",
        /* 看板（taskMode='board'）：列内快捷添加、拖拽态、已完成列是否展开 */
        boardAdding: "",
        boardDraftTitle: "",
        boardDragId: "",
        boardOverCol: "",
        boardDoneOpen: false,
        /* icon 填线性图标名（见 js/ui/icons.js），模板里渲染成 <ui-icon>，颜色跟随文字色 */
        navGroups: [
          { label: "nav", items: [
            { key: "action-center", name: "行动中心", icon: "zap" },
            { key: "review", name: "复盘", icon: "clipboard-list" },
            { key: "health", name: "健康", icon: "heart" },
            { key: "wealth", name: "理财", icon: "trending-up" },
            { key: "dashboard", name: "数据分析", icon: "chart-column" },
            { key: "shop", name: "奖励", icon: "gift" },
            { key: "mine", name: "设置", icon: "settings" }
          ] }
        ],
        navOpen: false,
        saveState: S.getSaveState(),
        saveStateUnsubscribe: null,
        externalUnsubscribe: null,   /* local 模式跨标签 storage 变更订阅 */
        dbFile: "",
        dbVersion: null,      /* /api/db/stats 的 schema version（设置页 C「运维终端」页头 kicker 用） */
        dbLoadedAt: "",       /* 最近一次成功读取 /api/db/stats 的时刻 HH:MM */
        dbDiagnosisAt: "",    /* 最近一次运行数据诊断的时刻 HH:MM */
        dbDiagnosis: null,
        lastDbBackup: null,
        /* 设置页「从备份恢复」列表：[{ name, file, size, mtime, kind, integrity }] */
        backups: [],
        backupBusy: false,    /* 「备份 SQLite」请求中（防连点重复备份；页头 / 数据库卡两个按钮共用） */

        archiveOpen: false,     // 今日页「已归档习惯」折叠区（含旧数据的停用习惯）
        MAX_HABITS: R.MAX_HABITS,
        MAX_GOALS: R.MAX_GOALS,
        MAX_YEAR_GOALS: R.MAX_YEAR_GOALS,
        groups: R.DEFAULT_GROUPS,
        weekDays: ["一", "二", "三", "四", "五", "六", "日"],
        hasServer: location.protocol === "http:",
        obsDir: "",

        habits: S.load("habits"),
        habitLogs: S.load("habitLogs"),
        /* 周期任务完成记录：{ taskId: { "YYYY-MM-DD": true } }，与 habitLogs 同形 */
        taskLogs: S.load("taskLogs"),
        goals: S.load("goals"),
        yearGoals: S.load("yearGoals"),
        weekScores: S.load("weekScores"),
        weekSummaries: S.load("weekSummaries"),
        monthSummaries: S.load("monthSummaries"),
        transactions: S.load("transactions"),
        financeSummaries: S.load("financeSummaries"),
        financeReviews: S.load("financeReviews"),
        budgets: S.load("budgets"),
        settings: S.load("settings"),

        showBackupTip: false,
        backupDays: 0,
        /* 健康月提醒的静音戳：snooze / 关闭时自增，让 showHealthTip 这个 computed 重算 */
        healthTipTick: 0,
        msg: null,
        err: null,
        confirmDialog: null,
        /* 文本输入弹层（替代原生 prompt）：{ title, placeholder, value, confirmText, cancelText, resolve } */
        promptDialog: null,
        /* 弹层打开前聚焦的元素，关闭后归还焦点（无障碍：焦点不丢到 body） */
        modalReturnEl: null,
        reportBusy: false,
        dbStats: null,
        actions: S.load("actions"),
        actionDraft: { title: "", dueDate: "", status: "next", schedType: "none", schedN: 1, schedExtra: "", schedEnd: "", remindTime: "" },
        actionFormOpen: false,
        actionInboxOpen: false,
        actionDoneOpen: false,
        /* 行动中心里的周期任务池（停用 / 归档）折叠态，与习惯的 idleOpen / archiveOpen 对称 */
        recurIdleOpen: false,
        recurArchOpen: false,
        /* 「已结束重复」周期任务池折叠态（与已暂停 / 已归档池同级；P1①） */
        recurEndedOpen: false,
        /* 单次任务「已归档任务」折叠池（与周期任务池对称；P0③） */
        oneOffArchOpen: false,
        goalRatingOptions: [
          { key: "excellent", label: "优秀", score: R.GOAL_RATINGS.excellent },
          { key: "good", label: "良好", score: R.GOAL_RATINGS.good },
          { key: "qualified", label: "合格", score: R.GOAL_RATINGS.qualified },
          { key: "fail", label: "不合格", score: R.GOAL_RATINGS.fail }
        ],
        actionUndoRef: null,
        actionUndoTimer: null
      };
    },

    computed: {
      /* 每月至少更新一次身体数据：本月四类记录一条都没有才提示。
       * 依赖 healthTipTick，否则点了「本月不再提醒」这个 computed 不会重算。 */
      showHealthTip() {
        void this.healthTipTick;
        try {
          if (localStorage.getItem("ls_healthTipOff")) return false;
          if (localStorage.getItem("ls_healthTipSnoozed") === E.currentMonthKey()) return false;
        } catch (e) { /* 隐私模式读不到就照常提示 */ }
        return !this.hMonthLogged;
      },
      /* 主题派生值（侧栏切换按钮 / 设置页外观卡）：当前主题名、短名、图标、下一个主题 */
      themeKey() { const t = this.settings && this.settings.theme; return THEME_META[t] ? t : "light"; },
      themeName() { return THEME_META[this.themeKey].name; },
      themeShort() { return THEME_META[this.themeKey].short; },
      themeIcon() { return THEME_META[this.themeKey].icon; },
      themeNext() { const i = THEME_ORDER.indexOf(this.themeKey); return THEME_ORDER[(i + 1) % THEME_ORDER.length]; },
      themeNextName() { return THEME_META[this.themeNext].name; },
      activeHabits() { return this.habits.filter((h) => h.active && !h.archived); },
      /* 已归档（对齐滴答清单：进行中 / 已归档两态）：所有非进行中习惯（含旧数据的「停用」）。
       * 不进今日列表、不占名额，但打卡记录与历史统计保留，可随时恢复 */
      archivedHabits() { return this.habits.filter((h) => !(h.active && !h.archived)); },
      activeCount() { return E.activeHabitCount({ habits: this.habits }); },
      canAddHabit() { return E.canAddHabit({ habits: this.habits }); },
      canAddGoal() { return E.canAddGoal({ goals: this.goals }, this.gYM); },
      todayStr() { return E.today(); },
      selectedTask() { return this.tasks.find(t => t.id === this.selectedTaskId) || null; },
      taskListRows() { return this.taskLists.filter(l => !l.archived).slice().sort((a,b) => a.sortOrder-b.sortOrder); },
      /* 看板里的习惯卡片：已打卡进「已完成」，其余进「待办」（今日无需的淡显）；颜色按启用顺序固定，避免打卡后跳色 */
      boardHabitsCols() {
        const cols = { todo: [], doing: [], done: [] };
        this.centerHabits.forEach((h) => {
          const idx = Math.max(0, this.activeHabits.findIndex((x) => x.id === h.id));
          const done = this.isDone(h.id);
          const item = Object.assign({}, h, {
            done, due: this.habitDueOn(h.id), tone: (idx % 5) + 1
          });
          (done ? cols.done : cols.todo).push(item);
        });
        return cols;
      },
      /* 看板三列：待办 / 进行中 / 已完成，行动中心看板固定看「全部未归档任务」（收集箱并入待办列）；
       * 每列混入习惯卡片（待办 / 已完成），已完成任务默认只露最近 5 条，可展开 */
      boardCols() {
        const habitCols = this.boardHabitsCols;
        const today = E.today();
        const logs = this.taskLogs || {};
        /* 单次任务走原看板分列；周期任务按今天的完成态并进「待办 / 已完成」（今日无需的淡显） */
        const oneOff = (this.tasks || []).filter((t) => t && !Tasks.isRecurring(t));
        const cols = Tasks.boardColumns(oneOff, "all", today);
        const recTodo = [], recDone = [];
        (this.tasks || []).forEach((t) => {
          if (!Tasks.isRecurringActive(t)) return;
          /* 已结束重复（today > endDate）不上看板：boardSource 只覆盖单次任务，周期分支在这里手动过滤 */
          if (Tasks.isRecurringEnded(t, today)) return;
          const st = Tasks.recurState(t, logs[t.id] || {}, today);
          (st.state === "done" ? recDone : recTodo).push(t);
        });
        /* 只有「每周 N 次」打满后的本周无需才沉底淡显；固定日（每周几 / 每月 / 每 N 天）在非排程日只是「下次 X」的普通排期待办 */
        const restRank = (t) => (Tasks.taskSchedule(t).type === "weekly" && Tasks.recurState(t, logs[t.id] || {}, today).state === "rest" ? 1 : 0);
        recTodo.sort((a, b) => (restRank(a) - restRank(b)) || ((Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)));
        recDone.sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
        return cols.map((c) => {
          const extra = c.key === "todo" ? recTodo : c.key === "done" ? recDone : [];
          const all = c.tasks.concat(extra);
          const taskTotal = all.length;
          const tasks = c.key === "done" && !this.boardDoneOpen ? all.slice(0, 5) : all;
          const habits = habitCols[c.key] || [];
          return { key: c.key, name: c.name, total: taskTotal + habits.length, taskTotal, tasks, habits };
        });
      },
      /* 月历（行动中心日历视图）：周一为首列，行数按当月实际周数（calendarWeeks，4–6 行），跨月格子淡显。
       * 每格汇总：当天到期任务 / 当天打卡习惯（应做 vs 已打卡）/ 当天到期的月度目标 /
       *          倒数日（anniversaries 按年换算，含农历）/ 法定节假日 + 调休上班 + 周末休息日 */
      /* 月历行数：按当月实际跨几周给（4–6 行），不再固定 6 行留一整行下月日期（2026-12-26 审查） */
      calendarWeeks() {
        const [y, m] = String(this.calMonth || E.today().slice(0, 7)).split("-").map(Number);
        const firstDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 周一为首列
        const daysInMonth = new Date(y, m, 0).getDate();
        return Math.ceil((firstDow + daysInMonth) / 7);
      },
      calendarDays() {
        const [y, m] = String(this.calMonth || E.today().slice(0, 7)).split("-").map(Number);
        const first = new Date(y, m - 1, 1);
        const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7)); // 回退到周一
        const totalCells = this.calendarWeeks * 7;
        const today = E.today();
        const store = { habits: this.habits, habitLogs: this.habitLogs };
        const ctx = this.habitCtxNow;
        const startDate = new Date(start.getFullYear(), start.getMonth(), start.getDate());
        const endDate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + totalCells - 1);
        const startStr = E.ymd(startDate), endStr = E.ymd(endDate);
        /* 倒数日：把 42 格覆盖年份里的发生日一次算好，按公历日期挂到格子上（农历由 Anni.occurrenceInYear 换算） */
        const anniByDate = {};
        const Anni = window.Anni;
        if (Anni && Array.isArray(this.anniversaries)) {
          this.anniversaries.forEach((a) => {
            if (!a) return;
            for (let yy = startDate.getFullYear(); yy <= endDate.getFullYear(); yy++) {
              let o = null;
              try { o = Anni.occurrenceInYear(a, yy); } catch (e) { o = null; }
              if (!o) continue;
              const ds = Anni.ymdStr(o.y, o.m, o.d);
              if (ds < startStr || ds > endStr) continue;
              const meta = Anni.TYPE_META[a.type] || Anni.TYPE_META.once;
              (anniByDate[ds] = anniByDate[ds] || []).push({
                id: a.id, name: a.name || "未命名", type: a.type || "once",
                typeLabel: meta.label, lunar: !!a.lunar,
                icon: a.type === "birthday" ? "cake" : a.type === "anniversary" ? "heart" : "star"
              });
            }
          });
        }
        return Array.from({ length: totalCells }, (_, i) => {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const date = E.ymd(d);
          const ym = date.slice(0, 7);
          const hol = (window.CnHoliday && window.CnHoliday.dayInfo) ? window.CnHoliday.dayInfo(date) : null;
          const tasks = (this.tasks || []).filter((t) => {
            if (!t || t.status === "archived") return false;
            if (Tasks.isRecurring(t)) {
              if (!Tasks.isRecurringActive(t)) return false;
              /* endDate 之后的格子不再出 chip；endDate 当天及之前的历史排程 / 例外仍由 occurrenceMark 标记 */
              if (Tasks.isRecurringEnded(t, date)) return false;
              const lg = (this.taskLogs || {})[t.id] || {};
              /* mark 覆盖 done / skip / moved / missed / scheduled，不用再单独判 isScheduledOn / E.isDoneVal */
              const mark = Tasks.occurrenceMark(t, lg, date, today);
              return mark !== "";
            }
            return t.dueDate === date;
          }).slice().sort((a, b) => (this.taskDoneOn(a, date) ? 1 : 0) - (this.taskDoneOn(b, date) ? 1 : 0));
          const goals = (this.goals[ym] || []).filter(g => g && g.dueDate === date);
          const dueHabits = E.dueHabitsOn(store, date, ctx);
          let habitDone = 0;
          dueHabits.forEach(h => { if (E.isDoneVal(this.habitLogs[h.id] && this.habitLogs[h.id][date])) habitDone++; });
          return {
            date, day: d.getDate(), inMonth: ym === this.calMonth,
            isToday: date === today,
            weekend: hol ? hol.isWeekend : (d.getDay() === 0 || d.getDay() === 6),
            isRestDay: !!(hol && hol.isRestDay),
            isHoliday: !!(hol && hol.isHoliday),
            isMakeupWorkday: !!(hol && hol.isMakeupWorkday),
            holiday: hol ? hol.holiday : "",
            holidayFirst: !!(hol && hol.holidayFirst),
            restTip: hol ? hol.restTip : "",
            annis: anniByDate[date] || [],
            tasks, goals, habitDue: dueHabits.length, habitDone
          };
        });
      },
      calendarMonthTitle() {
        const [y, m] = String(this.calMonth || E.today().slice(0, 7)).split("-");
        return y + "年" + (+m) + "月";
      },
      dbMode() { return S.mode(); },
      storageHint() {
        return this.dbMode === "db"
          ? (this.dbFile ? "数据主存储：SQLite · " + this.dbFile : "数据主存储：SQLite")
          : "当前数据仅保存在此浏览器，未写入 SQLite";
      },
      /* 设置页路径分段：按 \ 或 / 切开，模板在分隔处插 <wbr>，优先在目录分隔处换行（不在文件名中间折断） */
      storageSegs() {
        const raw = String(this.storageHint || "");
        const parts = raw.split(/[\\/]/).filter(Boolean);
        if (!parts.length) return [];
        const prefix = /^[\\/]/.test(raw) ? raw[0] : "";
        return parts.map((seg, i) => (i === 0 ? prefix + seg : (prefix === "\\" ? "\\" : prefix === "/" ? "/" : raw.includes("\\") ? "\\" : "") + seg));
      },
      /* ===== 2026-12-22 设置页 C「运维终端 OPS TERMINAL」新增 computed（全部新增成员，不改既有语义） ===== */
      /* 数据库文件名（去掉目录）：页头 kicker 与数据库卡标题用 */
      dbFileName() {
        const parts = String(this.dbFile || "").split(/[\\/]/).filter(Boolean);
        return parts.length ? parts[parts.length - 1] : "";
      },
      /* 数据库总览：从 dbStats（{ 集合: { alive, deleted } }）聚合 ——
       * 集合数 / 总行数 / 已删 / 前 14 个集合（两列各 7 行）/ 其余集合汇总 */
      dbOverview() {
        const cols = this.dbStats || {};
        const rows = Object.keys(cols).map((k) => ({
          k, alive: +((cols[k] && cols[k].alive) || 0), deleted: +((cols[k] && cols[k].deleted) || 0)
        }));
        rows.sort((a, b) => (b.alive - a.alive) || (b.deleted - a.deleted) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
        const totalAlive = rows.reduce((s, r) => s + r.alive, 0);
        const totalDeleted = rows.reduce((s, r) => s + r.deleted, 0);
        const top = rows.slice(0, 14);
        const rest = rows.slice(14);
        return {
          ready: rows.length > 0,
          count: rows.length, totalAlive, totalDeleted,
          left: top.slice(0, 7), right: top.slice(7, 14), topCount: top.length,
          restCount: rest.length, restAlive: rest.reduce((s, r) => s + r.alive, 0)
        };
      },
      /* 月评分权重之和：走 Engine.weightsOf（缺键 / 非有限值逐键回退默认），
         与 saveWeights 校验、overview 月评分同一口径；最后 Number.isFinite 兜底，绝不显示 NaN */
      opsWeightSum() {
        const w = E.weightsOf({ settings: this.settings });
        const sum = (Number(w.week) || 0) + (Number(w.goal) || 0) + (Number(w.habit) || 0);
        return Number.isFinite(sum) ? sum : 0;
      },
      /* 权重改动后的实时月评分（overview.score 走 Engine.monthScore，吃 settings.weights） */
      opsMonthScore() {
        const v = Number(this.overview && this.overview.score);
        return Number.isFinite(v) ? v.toFixed(1) : "—";
      },
      todayActionCount() {
        /* 只数「今天应做且还没打卡」的习惯：隔天 / 每周 N 次的习惯今天不该做，就不算待办 */
        const habits = this.activeHabits.filter((h) => this.habitDueOn(h.id, E.today()) && !this.isDoneToday(h.id)).length;
        const goals = (this.goalsOfMonth || []).filter((g) => E.goalProgress(g) < 1 && !g.done).length;
        return habits + goals + this.actionList.length;
      },
      todayDoneCount() {
        return this.activeHabits.filter((h) => this.isDoneToday(h.id)).length;
      },
      actionList() {
        return Tasks.todayTasks(this.tasks, E.today(), this.taskLogs);
      },
      /* 启用的周期任务里今天「今日无需」的（行动中心沉底淡显，方便随时改排程/暂停/归档） */
      /* 今日行动列表只展示「每周 N 次」打满后的今日无需；固定日（每周几 / 每月 / 每 N 天）非排程日完全隐藏（对齐滴答清单：只在当天出现） */
      recurringRestTasks() {
        return Tasks.recurringRest(this.tasks, this.taskLogs, E.today()).filter((t) => Tasks.taskSchedule(t).type === "weekly");
      },
      /* 周期任务生命周期：停用（不占今日任务、记录保留）/ 归档（封存，可恢复）。
       * 池优先级：archived → 已归档池；否则 ended → 已结束重复池；否则 active===false → 已暂停池；否则活跃。
       * 暂停且已结束的任务归「已结束重复」池，避免双池重复或消失；恢复重复清空 endDate 后若仍暂停自然落回已暂停池。 */
      idleRecurringTasks() { return (this.tasks || []).filter((t) => t && Tasks.isRecurring(t) && t.status !== "archived" && t.active === false && !Tasks.isRecurringEnded(t, E.today())); },
      /* 已结束重复：周期、未归档、today > endDate（不自动改 status，仍是 todo / active 不变） */
      endedRecurringTasks() { return (this.tasks || []).filter((t) => t && Tasks.isRecurring(t) && t.status !== "archived" && Tasks.isRecurringEnded(t, E.today())); },
      archivedRecurringTasks() { return (this.tasks || []).filter((t) => t && Tasks.isRecurring(t) && t.status === "archived"); },
      /* 单次任务归档池：非周期且 status=archived（归档后从今日列表消失，在这里可恢复 / 删除） */
      archivedOneOffTasks() { return (this.tasks || []).filter((t) => t && !Tasks.isRecurring(t) && t.status === "archived"); },
      /* P2-C 周期任务总览页（page='recurring'）：汇总 + 四分组（启用中/已暂停/已结束重复/已归档）。
       * 分类优先级与行动中心底部周期池一致：archived → ended → paused → active；只含周期任务（排除单次 none）。
       * 纯派生：label/state/next/done/missed/exception 全部复用 js/domain/tasks.js，UI 不另写日期推算。 */
      recurringOverview() {
        const today = E.today();
        const logs = this.taskLogs || {};
        const groups = [
          { key: "active", name: "启用中", tasks: [] },
          { key: "paused", name: "已暂停", tasks: [] },
          { key: "ended", name: "已结束重复", tasks: [] },
          { key: "archived", name: "已归档", tasks: [] }
        ];
        const byKey = { active: groups[0], paused: groups[1], ended: groups[2], archived: groups[3] };
        let dueToday = 0;
        (this.tasks || []).forEach((t) => {
          if (!t || !Tasks.isRecurring(t)) return;
          const tlogs = logs[t.id] || {};
          const st = Tasks.recurState(t, tlogs, today);
          let key;
          if (t.status === "archived") key = "archived";
          else if (Tasks.isRecurringEnded(t, today)) key = "ended";
          else if (t.active === false) key = "paused";
          else key = "active";

          let stateText = "";
          let nextText = "";
          let endLabel = "";
          if (key === "active") {
            if (st.state === "due") {
              stateText = st.overdue ? "已逾期 · 上次 " + (st.dueSince || "") : "今日该做";
              dueToday++;
            } else if (st.state === "done") {
              stateText = "今日已完成";
              if (st.next && st.next > today) nextText = st.next;
            } else if (st.state === "skip") {
              stateText = "本次已跳过";
              if (st.next) nextText = st.next;
            } else if (st.state === "rest") {
              stateText = st.next ? "下次 " + st.next : "今日无需";
              if (st.next) nextText = st.next;
            } else {
              stateText = "进行中";
            }
          } else if (key === "paused") {
            stateText = "已暂停";
          } else if (key === "ended") {
            stateText = "已结束";
            endLabel = t.endDate ? "止于 " + t.endDate : (Tasks.endDateLabel(t, today) || "");
          } else {
            stateText = "已归档";
          }

          byKey[key].tasks.push({
            task: t,
            label: Tasks.scheduleLabel(t, today),
            stateText,
            nextText,
            endLabel,
            doneCount: Tasks.completionHistory(t, tlogs, 100000).length,
            missedCount: Tasks.missedOccurrences(t, tlogs, today).length,
            exceptionCount: (Tasks.exceptionsOf(t, tlogs) || []).length
          });
        });
        const summary = {
          total: groups.reduce((n, g) => n + g.tasks.length, 0),
          active: groups[0].tasks.length,
          paused: groups[1].tasks.length,
          ended: groups[2].tasks.length,
          archived: groups[3].tasks.length,
          dueToday
        };
        return { summary, groups: groups.filter((g) => g.tasks.length > 0) };
      },
      /* 今日页任务段直接展示全部 actionList（不再 slice(0,3) 截断；段标题计数用 sec-count 的 actionList.length） */
      todayActions() { return this.actionList; },
      /* 行动中心习惯列表：今天不该做的沉底，其次已打卡沉底（不改动全局 activeHabits 顺序） */
      centerHabits() {
        const rank = (h) => (this.habitDueOn(h.id) ? (this.isDone(h.id) ? 1 : 0) : 2);
        return this.activeHabits.slice().sort((a, b) => rank(a) - rank(b));
      },
      /* 行动中心「今日已完成」：今天完成的单次任务 + 今天完成过的周期任务（可撤销） */
      doneTodayActions() {
        const oneOff = (this.tasks || []).filter((a) => a && !Tasks.isRecurring(a) && a.status === "done" && a.completedAt === this.todayStr);
        const rec = Tasks.recurringDoneToday(this.tasks, this.taskLogs, this.todayStr);
        return oneOff.concat(rec);
      },
      /* 最近完成：只列单次任务（周期任务完成事实在 taskLogs，不能按 status==="done" 误算；
       * 周期今日完成由 doneTodayActions 经 recurringDoneToday 合并） */
      recentDoneActions() {
        return (this.tasks || []).filter((a) => a && !Tasks.isRecurring(a) && a.status === "done").slice().sort((a, b) => (a.completedAt || "") < (b.completedAt || "") ? 1 : -1).slice(0, 5);
      },
      nextTodayAction() {
        const action = this.actionList[0];
        if (action) return { type: "action", id: action.id, label: "完成：" + action.title };
        const habit = this.activeHabits.find((h) => this.habitDueOn(h.id, E.today()) && !this.isDoneToday(h.id));
        if (habit) return { type: "habit", id: habit.id, label: "打卡：" + habit.name };
        return null;
      },
      goalSummary() {
        const gs = this.goalsOfMonth || [];
        const done = gs.filter(g => g.done || E.goalProgress(g) >= 1).length;
        const avg = gs.length ? Math.round(gs.reduce((s, g) => s + E.goalRatingScore(g), 0) / gs.length) : 0;
        return { items: gs, done, avg, total: gs.length };
      },
      countdownSummary() { return this.anniNext || null; },
      /* 锚点派生：年月 / ISO 周 */
      anchorYM() { return this.anchorDate.slice(0, 7); },
      anchorWKey() { return E.weekKeyOf(this.anchorDate); },
    },

    watch: {
      /* 任务详情抽屉由 selectedTask 派生：打开时锁背景滚动 + 焦点进抽屉，关闭时恢复滚动 + 归还焦点，
         避免抽屉打开时背景跟随滚动、焦点留在 BODY；切页清选中态后 selectedTask 变 null 也会走恢复分支。 */
      selectedTask(open, oldOpen) {
        this.subtaskDraft = "";
        if (open) {
          if (this._drawerPrevOverflow === undefined) {
            this._drawerPrevOverflow = {
              body: document.body.style.overflow,
              html: document.documentElement.style.overflow
            };
            /* 同时锁 body 与 documentElement：本应用 window 滚动，仅锁 body 在部分浏览器仍可滚动 */
            document.body.style.overflow = "hidden";
            document.documentElement.style.overflow = "hidden";
          }
          /* 焦点可达性：仅在 false→true 打开时记录归还目标并把焦点移入抽屉容器（模板带 tabindex="-1"）。
             鼠标点无 tabindex 的行时 activeElement 是 BODY，用捕获阶段记下的触发行 _lastTaskTrigger 兜底。 */
          if (!oldOpen) {
            const active = document.activeElement;
            this._drawerReturnEl = (active && active !== document.body) ? active : (this._lastTaskTrigger || null);
            this.$nextTick(() => {
              const d = document.querySelector(".ac-drawer.open");
              if (d) { try { d.focus({ preventScroll: true }); } catch (e) { /* 容器不可聚焦时忽略 */ } }
            });
          }
        } else {
          if (this._drawerPrevOverflow !== undefined) {
            document.body.style.overflow = this._drawerPrevOverflow.body;
            document.documentElement.style.overflow = this._drawerPrevOverflow.html;
            this._drawerPrevOverflow = undefined;
          }
          /* 关闭 / ESC / 遮罩 / 切页：把焦点还给打开前元素（触发行或原 activeElement）；
             触发元素已随切页移除时 document.contains 为 false，安全跳过。 */
          if (oldOpen) {
            const ret = this._drawerReturnEl;
            this._drawerReturnEl = null;
            this._lastTaskTrigger = null;
            if (ret && document.contains(ret) && typeof ret.focus === "function") {
              this.$nextTick(() => { try { ret.focus({ preventScroll: true }); } catch (e) { /* 元素已不可聚焦则忽略 */ } });
            }
          }
        }
      }
    },

    methods: {
      /* ---- 全局时间锚点：统一各模块时间，切换后所有按月/周/日展示的页面联动 ---- */
      setAnchorDate(d) {
        if (!d) return;
        if (!E.isValidDate(d)) { this.flashErr("日期格式不正确"); return; }
        this.anchorDate = d;
        this.syncFromAnchor();
      },
      shiftAnchorMonth(delta) { this.setAnchorDate(E.shiftMonthDate(this.anchorDate, delta)); },
      shiftAnchorWeek(delta) { this.setAnchorDate(E.shiftDateDays(this.anchorDate, delta * 7)); },
      goTodayAnchor() { this.setAnchorDate(E.today()); },
      /* 把各模块的时间状态一次性对齐到锚点，并重载依赖月份/周的编辑草稿 */
      syncFromAnchor() {
        this.cYM = this.anchorYM;
        this.gYM = this.anchorYM;
        this.mYM = this.anchorYM;
        this.wKey = this.anchorWKey;
        this.dashYM = this.anchorYM;
        this.fYM = this.anchorYM;
        this.selDate = this.anchorDate;
        if (typeof this.loadWeekDraft === "function") this.loadWeekDraft();
        if (typeof this.loadMonthDraft === "function") this.loadMonthDraft();
        if (typeof this.loadFinanceTotalInput === "function") this.loadFinanceTotalInput();
      },
      saveActions() { S.save("tasks", this.tasks); },
      saveTasks() { S.save("tasks", this.tasks); },
      saveTaskLogs() { S.save("taskLogs", this.taskLogs); },
      /* 自愈：周期任务的 status 只能是 todo / archived（完成记录在 taskLogs）。
       * 脏状态（done / inbox / doing）会让任务从所有列表消失且没有入口恢复，这里统一纠正并落库。 */
      normalizeTaskStatuses() {
        const res = Tasks.normalizeRecurringStatus(this.tasks || []);
        if (!res.fixed.length) return res.fixed;
        this.tasks = res.tasks;
        this.saveTasks();
        return res.fixed;
      },
      /* ---- 周期任务（今日任务像习惯一样的排程 / 生命周期） ---- */
      isRecurringTask(t) { return Tasks.isRecurring(t); },
      weekdayName(n) { return Tasks.weekdayName(n); },
      taskSchedLabel(t) { return Tasks.scheduleLabel(t, E.today()); },
      taskRecurState(t) { return Tasks.recurState(t, (this.taskLogs || {})[t && t.id] || {}, E.today()); },
      /* 周期任务今天能不能记完成：null = 可以；否则 { code: archived | paused | rest, next }（抽屉按钮 / completeAction 共用） */
      taskCompleteBlock(t) { return Tasks.recurringCompleteBlock(t, (this.taskLogs || {})[t && t.id] || {}, E.today()); },
      taskDoneOn(t, date) {
        if (!t) return false;
        if (Tasks.isRecurring(t)) return E.isDoneVal((this.taskLogs[t.id] || {})[date]);
        return t.status === "done";
      },
      /* ---- P3 任务子项清单（checklist）：轻量勾选项，不单独进今日/日历/统计/积分 ---- */
      taskChecklistItems(t) { return Tasks.checklistItems(t, E.today()); },
      taskChecklistSummary(t) { return Tasks.checklistSummary(t, E.today()); },
      taskChecklistPct(t) {
        const s = Tasks.checklistSummary(t, E.today());
        return s.total ? Math.round((s.done / s.total) * 100) : 0;
      },
      addSubtask(task) {
        if (!task) return;
        const text = String(this.subtaskDraft || "").trim();
        if (!text) { this.flashErr("子任务内容不能为空"); return; }
        const res = Tasks.checklistAdd(task, text, S.uid());
        if (!res.ok) { this.flashErr(res.error || "添加子任务失败"); return; }
        task.checklist = res.raw;
        this.saveTasks();
        this.subtaskDraft = "";
      },
      renameSubtask(task, id, event) {
        if (!task || !event || !event.target) return;
        const input = event.target;
        const res = Tasks.checklistRename(task, id, input.value);
        if (!res.ok) {
          this.flashErr(res.error || "保存子任务失败");
          const item = Tasks.checklistItems(task, E.today()).find((it) => it.id === id);
          input.value = item ? item.text : "";
          return;
        }
        if (res.raw === task.checklist) return;
        task.checklist = res.raw;
        this.saveTasks();
      },
      removeSubtask(task, id) {
        if (!task) return;
        const res = Tasks.checklistRemove(task, id);
        if (!res.ok) { this.flashErr(res.error || "删除子任务失败"); return; }
        task.checklist = res.raw;
        this.saveTasks();
      },
      /* 勾 / 取消勾子任务：周期任务先过「今天能不能完成」闸门；勾上最后一项 → 自动完成父任务（走既有完成口径发分）。
       * 取消勾选不回退父任务（只奖不罚）；已完成的父任务再改子项不重复发分、不改 completedAt。 */
      toggleSubtask(task, id) {
        if (!task) return;
        const today = E.today();
        const rec = Tasks.isRecurring(task);
        if (rec) {
          const block = Tasks.recurringCompleteBlock(task, (this.taskLogs || {})[task.id] || {}, today);
          if (block) {
            if (block.code === "archived") this.flashErr("已归档的周期任务不能勾选子任务，请先恢复：" + task.title);
            else if (block.code === "paused") this.flashErr("已暂停的周期任务不能勾选子任务，请先启用：" + task.title);
            else if (block.code === "ended") this.flashErr("已结束重复的周期任务不能勾选子任务：" + task.title);
            else if (block.code === "skipped") this.flashErr("这一次已跳过/改期，不能勾选子任务；先在抽屉里取消例外：" + task.title);
            else this.flash("今天无需做：" + task.title + (block.next ? "（下次 " + (block.next.slice(0, 4) === today.slice(0, 4) ? block.next.slice(5) : block.next) + "）" : ""));
            return;
          }
        }
        const res = Tasks.checklistToggle(task, id, today);
        if (!res.ok) { this.flashErr(res.error || "操作子任务失败"); return; }
        task.checklist = res.raw;
        this.saveTasks();
        if (res.checked && res.allDone) {
          const alreadyDone = rec ? Tasks.isDoneVal((this.taskLogs[task.id] || {})[today]) : task.status === "done";
          if (!alreadyDone && task.status !== "archived") this.completeAction(task);
        }
      },
      /* ---- 习惯子任务清单（方案 B）：按天勾选的轻量项，不进统计 / 积分，全勾也不自动打卡习惯 ---- */
      habitChecklistItems(h) { return Tasks.habitChecklistItems(h, E.today()); },
      habitChecklistSummary(h) { return Tasks.habitChecklistSummary(h, E.today()); },
      habitChecklistPct(h) {
        const s = Tasks.habitChecklistSummary(h, E.today());
        return s.total ? Math.round((s.done / s.total) * 100) : 0;
      },
      /* 今日习惯胶囊：点名字展开 / 收起详情面板（排程 / 归档 / 子任务都在里面）；切换习惯时收起上一条的子任务输入框 */
      toggleHabitDock(h) {
        if (!h) return;
        if (this.habitDockOpen === h.id) {
          this.habitDockOpen = "";
          this.cancelHabitSubtask();
          return;
        }
        this.habitDockOpen = h.id;
        this.cancelHabitSubtask();
      },
      /* 展开 / 收起某习惯的内联添加框：再点同一个习惯 = 收起并清草稿 */
      openHabitSubtask(h) {
        if (!h) return;
        if (this.habitSubtaskFor === h.id) { this.cancelHabitSubtask(); return; }
        this.habitSubtaskFor = h.id;
        this.habitSubtaskDraft = "";
      },
      cancelHabitSubtask() {
        this.habitSubtaskFor = "";
        this.habitSubtaskDraft = "";
      },
      addHabitSubtask(h) {
        if (!h) return;
        const text = String(this.habitSubtaskDraft || "").trim();
        if (!text) { this.flashErr("子任务内容不能为空"); return; }
        const res = Tasks.habitChecklistAdd(h, text, S.uid(), E.today());
        if (!res.ok) { this.flashErr(res.error || "添加子任务失败"); return; }
        h.checklist = res.raw;
        this.saveHabits();
        /* 输入框保持打开，方便连续添加下一条 */
        this.habitSubtaskDraft = "";
      },
      toggleHabitSubtask(h, id) {
        if (!h) return;
        const res = Tasks.habitChecklistToggle(h, id, E.today());
        if (!res.ok) { this.flashErr(res.error || "操作子任务失败"); return; }
        h.checklist = res.raw;
        this.saveHabits();
      },
      renameHabitSubtask(h, id, event) {
        if (!h || !event || !event.target) return;
        const input = event.target;
        const res = Tasks.habitChecklistRename(h, id, input.value);
        if (!res.ok) {
          this.flashErr(res.error || "保存子任务失败");
          const item = Tasks.habitChecklistItems(h, E.today()).find((it) => it.id === id);
          input.value = item ? item.text : "";
          return;
        }
        if (res.raw === h.checklist) return;
        h.checklist = res.raw;
        this.saveHabits();
      },
      removeHabitSubtask(h, id) {
        if (!h) return;
        const res = Tasks.habitChecklistRemove(h, id);
        if (!res.ok) { this.flashErr(res.error || "删除子任务失败"); return; }
        h.checklist = res.raw;
        this.saveHabits();
      },
      /* ---- P1① 结束重复 / 单次例外 / 错过留痕：UI 只转发纯函数结果与守卫，规则全在 js/domain/tasks.js ---- */
      taskEndLabel(t) { return Tasks.endDateLabel(t, E.today()); },
      taskUpcoming(t, n) { return Tasks.upcomingOccurrences(t, (this.taskLogs || {})[t && t.id] || {}, E.today(), n || 4); },
      taskExceptions(t) { return Tasks.exceptionsOf(t, (this.taskLogs || {})[t && t.id] || {}); },
      taskMissed(t) { return Tasks.missedOccurrences(t, (this.taskLogs || {})[t && t.id] || {}, E.today()); },
      taskDayMark(t, date) { return Tasks.occurrenceMark(t, (this.taskLogs || {})[t && t.id] || {}, date, E.today()); },
      /* 抽屉「完成历史」：只读转发 completionHistory（默认最近 12 条；传大 limit 取总次数） */
      taskHistory(t, limit) { return Tasks.completionHistory(t, (this.taskLogs || {})[t && t.id] || {}, limit); },
      /* 抽屉未来排程日期文案：MM-DD 周日 */
      taskDateLabel(d) {
        if (!d) return "";
        const wd = Tasks.weekdayName(Tasks.weekdayOf(d));
        return d.slice(5) + (wd ? " " + wd : "");
      },
      /* 固定日排程（everyN / weeklyOn / monthly）才记录错过；daily / weekly 滚动型不留痕 */
      isFixedDayTask(t) {
        const ty = Tasks.taskSchedule(t).type;
        return ty === "everyN" || ty === "weeklyOn" || ty === "monthly";
      },
      /* 抽屉「结束重复」日期：必须走守卫，拒绝时复原输入框、不落库（不能 v-model 直写 endDate） */
      setTaskEnd(task, event) {
        if (!task || !event || !event.target) return;
        const val = String(event.target.value || "");
        const block = Tasks.endDateChangeBlock(task, val, E.today());
        if (block) {
          if (block.code === "invalid") this.flashErr("结束重复日期格式不正确");
          else if (block.code === "before_anchor") this.flashErr("结束重复日期不能早于周期起始日，请重新选择");
          else if (block.code === "single") this.flashErr("单次任务没有重复，不能设置结束日期");
          else this.flashErr("结束重复日期不合法");
          event.target.value = task.endDate || "";
          return;
        }
        task.endDate = val;
        this.saveTasks();
        this.flash(val ? "已设置结束重复：" + val + "：" + task.title : "已设为永不结束：" + task.title);
      },
      clearTaskEnd(task) {
        if (!task) return;
        task.endDate = "";
        this.saveTasks();
        this.flash("已设为永不结束：" + task.title);
      },
      /* P2-B 任务提醒：行内时间标签转发 domain 归一（非法 / 空 → ""） */
      taskRemindLabel(t) { return Tasks.remindTimeOf(t); },
      /* 抽屉「提醒」时间：合法 HH:MM 落库；空串清除；非法 flashErr 并复原输入框（提醒不是排程变化，不动 taskLogs） */
      setTaskRemindTime(task, event) {
        if (!task || !event || !event.target) return;
        const val = String(event.target.value || "").trim();
        if (val === "") {
          task.remindTime = "";
          this.saveTasks();
          this.flash("已清除提醒时间：" + task.title);
          return;
        }
        if (!Tasks.remindTimeOf({ remindTime: val })) {
          this.flashErr("提醒时间需为 HH:MM（24 小时制，如 09:30）");
          event.target.value = task.remindTime || "";
          return;
        }
        task.remindTime = val;
        this.saveTasks();
        this.flash("已设置提醒 " + val + "：" + task.title + "（到点由本机服务弹 Windows 通知，页面打开时也会提示）");
      },
      clearTaskRemindTime(task) {
        if (!task) return;
        task.remindTime = "";
        this.saveTasks();
        this.flash("已清除提醒时间：" + task.title);
      },
      /* 本地当前 HH:MM（补零），用于到点字符串比较 */
      nowHHMM() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, "0");
        return p(d.getHours()) + ":" + p(d.getMinutes());
      },
      /* 到点提醒轮询：domain 派生 → 会话内 id@today@time 去重 → 页面内 flash 提示 + 会话内去重；桌面系统通知由服务端定时任务统一发送（server.js），前端不再调浏览器 Notification；返回本轮触发项便于验收 */
      checkReminders() {
        if (!this._remindedKeys) this._remindedKeys = {};
        const today = E.today();
        const now = this.nowHHMM();
        let items = [];
        try {
          items = Tasks.dueReminders(this.tasks || [], this.taskLogs || {}, today, now);
        } catch (e) { items = []; }
        const fired = [];
        for (const r of items) {
          const key = r.id + "@" + today + "@" + r.remindTime;
          if (this._remindedKeys[key]) continue;
          this._remindedKeys[key] = true;
          fired.push(r);
          this.flash("⏰ " + r.title + " 提醒时间到了（" + r.remindTime + "）");
        }
        return fired;
      },
      startRemindTimer() {
        if (this._remindTimer) clearInterval(this._remindTimer);
        if (!this._remindedKeys) this._remindedKeys = {};
        try { this.checkReminders(); } catch (e) { /* 首次检查异常不阻断启动 */ }
        this._remindTimer = setInterval(() => { try { this.checkReminders(); } catch (e) { /* 轮询异常不炸定时器 */ } }, 30000);
      },
      /* 已结束重复池「恢复重复」：清空 endDate；若任务仍暂停，提示去已暂停池启用 */
      resumeEndedRecurring(t) {
        if (!t) return;
        t.endDate = "";
        this.saveTasks();
        this.flash("已恢复重复：" + t.title + (t.active === false ? "（当前为暂停，可在「已暂停」里启用）" : ""));
      },
      /* 例外守卫返回码 → 中文提示（skip / move 共用，action 为「跳过」或「改期」） */
      occurrenceBlockText(block, action) {
        const map = {
          not_recurring: "只有周期任务才能" + action + "单次排程",
          archived: "已归档的周期任务不能" + action + "，请先恢复",
          paused: "已暂停的周期任务不能" + action + "，请先启用",
          invalid_date: "日期格式应为 YYYY-MM-DD",
          past: "不能" + action + "今天之前的排程",
          invalid_target: "改期目标不能早于今天",
          same_date: "改期目标不能与原日期相同",
          after_end: "该日期超出结束重复日期",
          done: "这一次已完成，不能" + action,
          already: "这一次已经是跳过状态",
          moved_in: "这一天是改期移入的目标日，请先取消源日期的改期",
          not_scheduled: "这一天不是排程日",
          target_done: "目标日期已完成，不能再改期进去"
        };
        return map[block.code] || ("当前不能" + action + "这一次");
      },
      skipTaskOccurrence(t, date) {
        if (!t) return;
        const logs = (this.taskLogs || {})[t.id] || {};
        const block = Tasks.skipOccurrenceBlock(t, logs, date, E.today());
        if (block) { this.flashErr(this.occurrenceBlockText(block, "跳过")); return; }
        if (!this.taskLogs[t.id]) this.taskLogs[t.id] = {};
        this.taskLogs[t.id][date] = "skip";
        this.saveTaskLogs();
        this.flash("已跳过 " + date.slice(5) + " 这一次：" + t.title);
      },
      async moveTaskOccurrence(t, date) {
        if (!t) return;
        const to = await this.askPrompt("把 " + date.slice(5) + " 这一次改期到哪一天？（YYYY-MM-DD）", { placeholder: "YYYY-MM-DD", value: date, confirmText: "改期" });
        if (!to) return;
        const val = String(to).trim();
        const logs = (this.taskLogs || {})[t.id] || {};
        const block = Tasks.moveOccurrenceBlock(t, logs, date, val, E.today());
        if (block) { this.flashErr(this.occurrenceBlockText(block, "改期")); return; }
        if (!this.taskLogs[t.id]) this.taskLogs[t.id] = {};
        this.taskLogs[t.id][date] = "moved:" + val;
        this.saveTaskLogs();
        this.flash("已把 " + date.slice(5) + " 这一次改期到 " + val + "：" + t.title);
      },
      clearTaskOccurrenceException(t, date) {
        if (!t) return;
        const logs = (this.taskLogs || {})[t.id] || {};
        const block = Tasks.clearExceptionBlock(t, logs, date);
        if (block) {
          if (block.code === "none") this.flashErr("该日期没有可清除的例外");
          else if (block.code === "invalid_date") this.flashErr("日期不合法");
          else this.flashErr("无法清除该例外");
          return;
        }
        if (this.taskLogs[t.id]) {
          delete this.taskLogs[t.id][date];
          if (!Object.keys(this.taskLogs[t.id]).length) delete this.taskLogs[t.id];
        }
        this.saveTaskLogs();
        this.flash("已取消例外：" + date.slice(5) + "：" + t.title);
      },
      /* 周期任务行上的状态短句：已过期 N 天 / 今天 / 下次 MM-DD / 本周 1/3 / 今日已完成 */
      taskRecurStateText(t) {
        const st = this.taskRecurState(t);
        /* 已结束重复：today > endDate，recurState 返回 ended + state:"none"（不自动改 status） */
        if (st.ended) return "已结束重复（" + st.endDate + "）";
        if (st.state === "overdue") {
          const days = Math.max(1, Tasks.daysBetween(st.dueSince, E.today()));
          return "已过期 " + days + " 天";
        }
        if (st.state === "due") {
          if (st.type === "weekly") return "本周 " + st.weekDone + "/" + st.weekTarget;
          return "今天";
        }
        if (st.state === "done") {
          if (st.type === "weekly" && st.weekDone < st.weekTarget) return "今日已完成 · 本周 " + st.weekDone + "/" + st.weekTarget;
          return "今日已完成";
        }
        /* 今天被跳过 / 改期移出：不进今日任务，抽屉与看板显示「本次已跳过 · 下次 …」 */
        if (st.state === "skip") {
          return "本次已跳过" + (st.next ? " · 下次 " + (st.next.slice(0, 4) === E.today().slice(0, 4) ? st.next.slice(5) : st.next) : "");
        }
        if (st.state === "rest") {
          if (st.type === "weekly" && st.weekTarget) return "本周已达成 " + st.weekDone + "/" + st.weekTarget;
          if (st.next) {
            const today = E.today();
            return "下次 " + (st.next.slice(0, 4) === today.slice(0, 4) ? st.next.slice(5) : st.next);
          }
        }
        return "";
      },
      /* 模板排程参数输入框的动态 min/max（唯一来源 domain/tasks.js → rules-config.TASK_SCHEDULE_LIMITS） */
      schedLimit(type) { return Tasks.scheduleLimit(type); },
      schedMin(type) { const l = Tasks.scheduleLimit(type); return l ? l.min : 1; },
      schedMax(type) { const l = Tasks.scheduleLimit(type); return l ? l.max : 365; },
      onActionSchedTypeChange() {
        this.actionDraft.schedN = Tasks.scheduleDefaultN(this.actionDraft.schedType);
        /* 换类型同步默认 extra（weeklyDays "1,3,5" / monthlyWeekday "3" / lunarYearly 按起始日农历推导） */
        this.actionDraft.schedExtra = Tasks.scheduleDefaultExtra(this.actionDraft.schedType, this.actionDraft.dueDate || E.today());
        /* 切回单次：结束重复日期无意义，一并清空（单次恒为 ""） */
        if (this.actionDraft.schedType === "none") this.actionDraft.schedEnd = "";
      },
      /* 改周期排程：换类型用该类型默认 N（避免「每周 1 次」悄悄变成「每 1 天」），同类型只改次数。
       * 写入口先过 Tasks.scheduleParamBlock 严格校验（与 MCP / 导入同源）：非法值 flashErr、
       * 不改模型 / 不落库 / 不清 taskLogs，并把输入框复原为原值（:value 绑定在不重渲染时不会自动回退）。
       * 完成记录 taskLogs 属于「当前这套有效排程（type+n）」：有效排程实际变化时整桶清除旧记录，
       * 否则改完当天仍显示已完成、weekly 本周名额被旧日志占用；同值重复设置（含 daily 下 N 被归一为 1）不清。 */
      setTaskSchedule(id, type, n, event) {
        const t = (this.tasks || []).find((x) => x.id === id);
        if (!t) return;
        const cur = Tasks.taskSchedule(t);
        const typeChanged = type !== cur.type;
        /* 换类型：n 用新类型默认值；同类型：校验本次传入的 n */
        const nextN = typeChanged ? Tasks.scheduleDefaultN(type) : n;
        const block = Tasks.scheduleParamBlock(type, typeChanged ? undefined : n);
        if (block) {
          this.flashErr("排程参数不合法：" + block.message);
          if (event && event.target) event.target.value = typeChanged ? t.schedType : t.schedN;
          return;
        }
        /* extra：换类型用新类型默认（weeklyDays "1,3,5" / monthlyWeekday "3" / lunarYearly 按锚点推导）；
         * 同类型保留原 extra（如 monthlyWeekday 的星期、weeklyDays 的集合），交给 taskSchedule 归一。 */
        const nextExtra = typeChanged
          ? Tasks.scheduleDefaultExtra(type, t.dueDate || E.today())
          : (t.schedExtra || "");
        const sc = Tasks.taskSchedule({ schedType: type, schedN: nextN, schedExtra: nextExtra });
        const changed = cur.type !== sc.type || cur.n !== sc.n || cur.extra !== sc.extra;
        let cleared = false;
        if (changed && this.taskLogs && this.taskLogs[t.id] && Object.keys(this.taskLogs[t.id]).length) {
          delete this.taskLogs[t.id];
          this.saveTaskLogs();
          cleared = true;
        }
        t.schedType = sc.type;
        t.schedN = sc.n;
        t.schedExtra = sc.extra;
        if (sc.type !== "none") {
          if (t.active === undefined) t.active = true;
          if (!E.isValidDate(String(t.dueDate || ""))) t.dueDate = E.today();
          /* 单次任务（完成 / 收集箱 / 进行中）改成周期：回到待办态，从今天/锚点重新开始 */
          if (!Tasks.isRecurringStatusValid(t)) { t.status = "todo"; t.completedAt = ""; }
        } else {
          /* 周期切回单次：结束重复日无意义，清空；锚点 / endDate 之外的字段不动 */
          t.endDate = "";
          if (t.status === "archived") {
            t.active = true;
          }
        }
        this.saveTasks();
        this.flash("排程已改为「" + Tasks.scheduleLabel(t, E.today()) + "」：" + t.title + (cleared ? "（旧完成记录已清空）" : ""));
      },
      /* 抽屉：仅改 schedExtra（weeklyDays 星期集合 / monthlyWeekday 星期 / lunarYearly 农历月日）。
       * 走 scheduleExtraBlock 严格校验：非法 flashErr + 复原输入框，不改模型 / 不落库 / 不清 taskLogs；
       * 归一后 extra 实际变化才整桶清 taskLogs（P0⑤，与 type/n 同语义）。 */
      setTaskScheduleExtra(id, extra, event) {
        const t = (this.tasks || []).find((x) => x.id === id);
        if (!t) return;
        const cur = Tasks.taskSchedule(t);
        const block = Tasks.scheduleExtraBlock(cur.type, extra);
        if (block) {
          this.flashErr("排程附加参数不合法：" + block.message);
          if (event && event.target) event.target.value = t.schedExtra || "";
          return;
        }
        const sc = Tasks.taskSchedule({ schedType: cur.type, schedN: cur.n, schedExtra: extra });
        const changed = cur.extra !== sc.extra;
        let cleared = false;
        if (changed && this.taskLogs && this.taskLogs[t.id] && Object.keys(this.taskLogs[t.id]).length) {
          delete this.taskLogs[t.id];
          this.saveTaskLogs();
          cleared = true;
        }
        t.schedExtra = sc.extra;
        this.saveTasks();
        this.flash("排程已改为「" + Tasks.scheduleLabel(t, E.today()) + "」：" + t.title + (cleared ? "（旧完成记录已清空）" : ""));
      },
      /* weeklyDays 抽屉 7 个切换按钮：至少保留 1 天；取消最后一天时拒绝（按钮态由 schedExtra 驱动，无需复原） */
      toggleTaskWeekday(t, d) {
        if (!t) return;
        const set = String(t.schedExtra || "").split(",").map((s) => Number(s)).filter((n) => n >= 1 && n <= 7);
        const idx = set.indexOf(d);
        if (idx >= 0) {
          if (set.length <= 1) { this.flashErr("每周多选至少保留 1 天"); return; }
          set.splice(idx, 1);
        } else {
          set.push(d);
        }
        set.sort((a, b) => a - b);
        this.setTaskScheduleExtra(t.id, set.join(","), null);
      },
      /* lunarYearly 抽屉农历月 / 日下拉：拼 "M-D" 后走 setTaskScheduleExtra */
      setTaskLunarPart(t, part, value, event) {
        if (!t) return;
        const m = /^(\d{1,2})-(\d{1,2})$/.exec(t.schedExtra || "");
        let mo = m ? +m[1] : 1;
        let da = m ? +m[2] : 1;
        if (part === "m") mo = Number(value); else da = Number(value);
        this.setTaskScheduleExtra(t.id, mo + "-" + da, event);
      },
      /* 添加表单（今日页 / 行动中心）：weeklyDays 多选切换，仅改草稿，保存时才落库 */
      toggleActionWeekday(d) {
        const set = String(this.actionDraft.schedExtra || "").split(",").map((s) => Number(s)).filter((n) => n >= 1 && n <= 7);
        const idx = set.indexOf(d);
        if (idx >= 0) {
          if (set.length <= 1) { this.flashErr("每周多选至少保留 1 天"); return; }
          set.splice(idx, 1);
        } else {
          set.push(d);
        }
        set.sort((a, b) => a - b);
        this.actionDraft.schedExtra = set.join(",");
      },
      /* 添加表单 lunarYearly 农历月 / 日下拉：拼 "M-D" 写入草稿 */
      onActionLunarPart(part, value) {
        const m = /^(\d{1,2})-(\d{1,2})$/.exec(this.actionDraft.schedExtra || "");
        let mo = m ? +m[1] : 1;
        let da = m ? +m[2] : 1;
        if (part === "m") mo = Number(value); else da = Number(value);
        this.actionDraft.schedExtra = mo + "-" + da;
      },
      lunarMonthName(m) {
        const L = (typeof window !== "undefined" && window.Lunar) || (typeof globalThis !== "undefined" && globalThis.Lunar);
        return L && typeof L.chinaMonth === "function" ? L.chinaMonth(Number(m)) : (m + "月");
      },
      lunarDayName(d) {
        const L = (typeof window !== "undefined" && window.Lunar) || (typeof globalThis !== "undefined" && globalThis.Lunar);
        return L && typeof L.chinaDay === "function" ? L.chinaDay(Number(d)) : (d + "日");
      },
      /* 抽屉「周期起始日 / 日期」编辑：不再用 v-model 直写 selectedTask.dueDate。
       * 周期任务的起始日是排程锚点：清空会让锚点静默回退 createdAt（每月 19 日变每月 5 日），
       * 固定日类型（everyN / weeklyOn / monthly）改到过去会按新锚点重算历史排程——
       * 拦截时复原输入框、不改模型、不 saveTasks、不落库；放行时只改 dueDate 并保存，绝不清空 taskLogs。
       * 单次任务保持原行为：合法日期保存，空串清空日期。 */
      setTaskAnchor(task, event) {
        if (!task || !event || !event.target) return;
        const val = String(event.target.value || "");
        if (Tasks.isRecurring(task)) {
          const block = Tasks.anchorChangeBlock(task, val, E.today());
          if (block && block.code === "empty") {
            this.flashErr("周期任务的「周期起始日」不能为空（清空后会退回创建日作为锚点，排程日会漂移）");
            event.target.value = task.dueDate || E.today();
            return;
          }
          if (block && block.code === "past") {
            this.flashErr("固定日排程（每 N 天 / 每周几 / 每月几号）的起始日不能改到过去，否则会按新锚点改写历史排程；请选今天或之后的日期");
            event.target.value = task.dueDate || E.today();
            return;
          }
          if (block && block.code === "past_end") {
            this.flashErr("周期起始日不能晚于「结束重复」日期，请先改结束日期或设为永不结束");
            event.target.value = task.dueDate || E.today();
            return;
          }
          task.dueDate = val;
          this.saveTasks();
          this.flash("已更新周期起始日：" + task.title);
          return;
        }
        /* 单次任务：空串允许清空；非空必须是合法日期（type=date 已约束，这里再兜一层） */
        if (val && !E.isValidDate(val)) {
          this.flashErr("日期格式不正确");
          event.target.value = task.dueDate || "";
          return;
        }
        task.dueDate = val;
        this.saveTasks();
      },
      /* 周期任务生命周期：启用 ↔ 暂停（停用）；归档的在这里恢复并启用 */
      toggleRecurringActive(t) {
        if (!t) return;
        const enabling = t.status === "archived" || t.active === false;
        t.active = enabling;
        if (enabling && t.status === "archived") t.status = "todo";
        this.saveTasks();
        this.flash(enabling ? "已启用周期任务：" + t.title : "已暂停周期任务：" + t.title);
      },
      pauseRecurringTask(t) {
        if (!t) return;
        t.active = false;
        this.saveTasks();
        this.flash("已暂停周期任务：" + t.title + "（可在「已暂停」里启用）");
      },
      /* 归档区恢复：先回到「暂停」态（与习惯归档恢复一致）；要直接用就点「启用」 */
      restoreRecurringTask(t) {
        if (!t) return;
        t.status = "todo"; t.active = false;
        this.saveTasks();
        this.flash("已恢复：" + t.title + "（当前为暂停，可在「已暂停」里启用）");
      },
      restoreAndEnableRecurringTask(t) {
        if (!t) return;
        t.status = "todo"; t.active = true;
        this.saveTasks();
        this.flash("已恢复并启用：" + t.title);
      },
      /* P2-C 周期任务总览页：包装既有生命周期方法，只做页面跳转 / 转发，不重复造逻辑。
       * 详情：切回行动中心并打开该任务抽屉（selectedTask 由 selectedTaskId 派生）。 */
      openTaskFromOverview(t) {
        if (!t) return;
        this.goPage("action-center");
        this.selectedTaskId = t.id;
      },
      pauseRecurringFromOverview(t) { this.pauseRecurringTask(t); },
      resumeRecurringFromOverview(t) {
        if (!t) return;
        /* 已结束重复：复用「恢复重复」（清 endDate、保留 active；若仍暂停则自然落回已暂停组） */
        if (Tasks.isRecurringEnded(t, E.today())) { this.resumeEndedRecurring(t); return; }
        /* 已暂停：启用（toggleRecurringActive 处理 active=false → true） */
        this.toggleRecurringActive(t);
      },
      archiveRecurringFromOverview(t) { this.archiveTask(t); },
      /* 已归档「恢复」：取消归档并直接回到启用中（restoreAndEnableRecurringTask：status=todo、active=true） */
      restoreRecurringFromOverview(t) { this.restoreAndEnableRecurringTask(t); },
      /* ---- 行动中心三视图：列表 / 看板 / 日历 ---- */
      setTaskMode(mode) {
        if (mode !== "list" && mode !== "board" && mode !== "calendar") return;
        if (this.taskMode !== mode) this.selectedTaskId = "";
        this.taskMode = mode;
        this.boardAdding = ""; this.boardDraftTitle = "";
        this.boardDragId = ""; this.boardOverCol = "";
        this.cancelHabitSubtask();
        if (mode === "calendar" && !this.taskCreateDate) this.taskCreateDate = E.today();
      },
      openActionForm() {
        this.actionFormOpen = true;
        this.$nextTick(() => { const el = document.querySelector(".action-form input"); if (el) el.focus(); });
      },
      taskListName(task) { return (this.taskListRows.find(l => l.id === (task && task.listId)) || {}).name || "我的任务"; },
      createTask(title, options) {
        title = String(title || "").trim(); if (!title) { this.flashErr("任务内容不能为空"); return null; }
        options = options || {};
        /* 写入口严格校验（与 MCP life_create_task / store.validateDump 同源）：
         * 周期类型显式传了 schedN（非空）时先过 scheduleParamBlock，非法直接拒绝，不 push、不落库；
         * 空串 / 缺省视为未传，交给 taskSchedule 取该类型 def，避免 NaN 落库。 */
        const rawSchedN = options.schedN;
        const hasSchedN = rawSchedN !== undefined && rawSchedN !== null && String(rawSchedN).trim() !== "";
        if (options.schedType && options.schedType !== "none" && hasSchedN) {
          const nBlock = Tasks.scheduleParamBlock(options.schedType, rawSchedN);
          if (nBlock) { this.flashErr("排程参数不合法：" + nBlock.message); return null; }
        }
        /* schedExtra 写入口严格校验（weeklyDays / monthlyWeekday / lunarYearly；其余类型必须为空） */
        const rawSchedExtra = options.schedExtra;
        if (rawSchedExtra !== undefined && rawSchedExtra !== null) {
          const eBlock = Tasks.scheduleExtraBlock(options.schedType || "none", rawSchedExtra);
          if (eBlock) { this.flashErr("排程附加参数不合法：" + eBlock.message); return null; }
        }
        const sc = Tasks.taskSchedule({ schedType: options.schedType, schedN: hasSchedN ? rawSchedN : undefined, schedExtra: rawSchedExtra });
        /* 周期任务没填日期时以今天为锚点（今天 = 首次 / 固定日，如每月 19 日）；单次任务保持可无日期 */
        let dueDate = options.dueDate || "";
        if (sc.type !== "none" && !E.isValidDate(dueDate)) dueDate = E.today();
        /* 结束重复：仅周期任务可带；单次恒为 ""。非空先过守卫（早于锚点 / 非法 → 拒绝，不 push 不保存） */
        let endDate = "";
        if (sc.type !== "none") {
          const end = String(options.endDate || "");
          if (end) {
            const probe = { schedType: sc.type, schedN: sc.n, dueDate, createdAt: E.today(), endDate: "" };
            const block = Tasks.endDateChangeBlock(probe, end, E.today());
            if (block) {
              if (block.code === "before_anchor") this.flashErr("结束重复日期不能早于周期起始日");
              else if (block.code === "invalid") this.flashErr("结束重复日期格式不正确");
              else this.flashErr("结束重复日期不合法");
              return null;
            }
            endDate = end;
          }
        }
        const task = { id: S.uid(), title, listId: options.listId || "default", status: sc.type !== "none" ? "todo" : (options.status || "todo"), dueDate, endDate, priority: options.priority || "none", note: options.note || "", source: options.source || "manual", sourceId: options.sourceId || "", createdAt: E.today(), completedAt: "", sortOrder: this.tasks.length, schedType: sc.type, schedN: sc.n, schedExtra: sc.extra, remindTime: options.remindTime || "", active: true, checklist: "" };
        this.tasks.push(task); this.saveTasks(); return task;
      },
      addTask() {
        const title = String(this.taskDraftTitle || "").trim();
        if (!title) { this.flashErr("任务内容不能为空"); return; }
        const t = this.createTask(title, { listId: "default", dueDate: this.taskCreateDate || "", status: "todo" });
        if (t) { this.taskDraftTitle = ""; this.flash("已添加任务"); }
      },
      toggleTask(task) {
        if (!task) return;
        /* 周期任务：完成 = 记今天一笔（taskLogs），不改 status，明天/下个周期自动回来 */
        if (Tasks.isRecurring(task)) {
          const today = E.today();
          const done = E.isDoneVal((this.taskLogs[task.id] || {})[today]);
          if (done) this.undoAction(task); else this.completeAction(task);
          return;
        }
        /* 单次任务：切到 done 补齐 completedAt 并尝试发任务积分（幂等）；切回 todo 不撤分（只奖不罚） */
        const toDone = task.status !== "done";
        task.status = toDone ? "done" : "todo";
        task.completedAt = toDone ? (task.completedAt || E.today()) : "";
        this.saveTasks();
        if (toDone) this.awardTaskDone(task, task.completedAt);
      },
      archiveTask(task) { if(!task)return;task.status="archived";this.saveTasks();this.selectedTaskId=""; },
      /* ---- 看板交互：列内快捷添加、卡片拖拽改状态/排序 ---- */
      startBoardAdd(colKey) {
        this.boardAdding = colKey; this.boardDraftTitle = "";
        this.$nextTick(() => { const el = document.querySelector(".kb-add-input"); if (el) el.focus(); });
      },
      addBoardTask(colKey) {
        const col = colKey || this.boardAdding;
        const title = String(this.boardDraftTitle || "").trim();
        if (!title) { this.boardAdding = ""; this.boardDraftTitle = ""; return; }
        const listId = "default";
        const status = col === "doing" ? "doing" : col === "done" ? "done" : "todo";
        const t = this.createTask(title, { listId, status });
        if (t) {
          if (status === "done") {
            t.completedAt = E.today();
            this.saveTasks();
            /* 看板列内直接建到「已完成」：补齐完成时间后发分（幂等，重复进入不重发） */
            this.awardTaskDone(t, t.completedAt);
          }
          this.flash("已添加任务");
        }
        this.boardAdding = ""; this.boardDraftTitle = "";
      },
      moveTaskToStatus(task, colKey, beforeTaskId) {
        if (!task || ["todo", "doing", "done"].indexOf(colKey) < 0) return;
        if (Tasks.isRecurring(task)) { if (colKey === "done") this.completeAction(task); return; }
        task.status = colKey;
        task.completedAt = colKey === "done" ? (task.completedAt || E.today()) : "";
        /* 同列其它任务重排：插到 beforeTaskId 前面（空则排到列尾），并重写 sortOrder */
        const members = this.tasks.filter((t) => t && t.status !== "archived" && Tasks.boardColumnOf(t) === colKey && t.id !== task.id);
        const ordered = Tasks.sortBoardColumn(members, colKey);
        let idx = beforeTaskId ? ordered.findIndex((t) => t.id === beforeTaskId) : -1;
        if (idx < 0) idx = ordered.length;
        ordered.splice(idx, 0, task);
        ordered.forEach((t, i) => { t.sortOrder = i; });
        this.saveTasks();
        /* 单次任务拖到「已完成」列：发分（幂等，同 ref 不重复）；周期任务已在上方走 completeAction */
        if (colKey === "done") this.awardTaskDone(task, task.completedAt);
      },
      onTaskStatusChange(task) {
        if (!task) return;
        task.completedAt = task.status === "done" ? (task.completedAt || E.today()) : "";
        this.saveTasks();
        /* 抽屉状态下拉切到 done：单次任务发分（幂等）；周期任务完成只认 taskLogs，不在此发分 */
        if (task.status === "done" && !Tasks.isRecurring(task)) this.awardTaskDone(task, task.completedAt);
      },
      onBoardDragStart(task, e) {
        if (!task || Tasks.isRecurring(task) || !e || !e.dataTransfer) return;
        this.boardDragId = task.id;
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", task.id); } catch (err) { /* 个别浏览器限制写入，退回 boardDragId */ }
      },
      onBoardDragEnd() { this.boardDragId = ""; this.boardOverCol = ""; },
      onBoardDragOver(colKey, e) { if (e && e.dataTransfer) e.dataTransfer.dropEffect = "move"; this.boardOverCol = colKey; },
      onBoardDrop(colKey, e) {
        const id = (e && e.dataTransfer && (e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("Text"))) || this.boardDragId;
        const task = this.tasks.find((t) => t.id === id);
        if (task) this.moveTaskToStatus(task, colKey, "");
        this.boardDragId = ""; this.boardOverCol = "";
      },
      onBoardDropOnCard(colKey, targetTask, e) {
        const id = (e && e.dataTransfer && (e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("Text"))) || this.boardDragId;
        const task = this.tasks.find((t) => t.id === id);
        if (task && targetTask && task.id !== targetTask.id) this.moveTaskToStatus(task, colKey, targetTask.id);
        this.boardDragId = ""; this.boardOverCol = "";
      },
      kbDueLabel(task) {
        const due = task && task.dueDate;
        if (!due) return "";
        if (task.status !== "done" && due < E.today()) return "逾期 " + due.slice(5);
        if (due === E.today() && task.status !== "done") return "今天";
        return due.slice(5);
      },
      kbDueClass(task) {
        const due = task && task.dueDate;
        if (!due || task.status === "done") return "";
        if (due < E.today()) return "overdue";
        if (due === E.today()) return "due-today";
        return "";
      },
      /* 详情抽屉里新建清单：建完直接把当前选中的任务归到新清单 */
      newTaskList() {
        this.askPrompt("新清单名称", { placeholder: "例如：毕业论文" }).then((name) => {
          if (!name) return;
          const list = { id: S.uid(), name, sortOrder: this.taskLists.length, archived: false };
          this.taskLists.push(list);
          S.save("taskLists", this.taskLists);
          if (this.selectedTask) { this.selectedTask.listId = list.id; this.saveTasks(); }
          this.flash("已新建清单：" + name);
        });
      },
      shiftCalendarMonth(amount) {
        const [y, m] = String(this.calMonth).split("-").map(Number);
        this.calMonth = E.ymd(new Date(y, m - 1 + Number(amount || 0), 1)).slice(0, 7);
      },
      resetCalendar() { this.calMonth = E.today().slice(0, 7); },
      /* 年度目标展开：新展开的内容在右栏折叠线以下，主动滚进视野（只滚右栏，block:'nearest' 最小滚动） */
      toggleAcYear() {
        this.acYearOpen = !this.acYearOpen;
        if (this.acYearOpen) {
          this.$nextTick(() => {
            const el = document.querySelector(".ac-deck-col-right .ac-goal-stack");
            if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
          });
        }
      },
      createTaskOnDate(date) { this.taskCreateDate = date; this.taskDraftTitle = ""; this.$nextTick(() => { const el = document.querySelector(".task-add-input"); if (el) el.focus(); }); },
      findAction(id) { return (this.tasks || []).find((a) => a.id === id); },
      createAction(title, options) {
        title = String(title || "").trim();
        if (!title) { this.flashErr("任务内容不能为空"); return; }
        options = options || {};
        return this.createTask(title, { dueDate: options.dueDate, status: options.status === "inbox" ? "inbox" : "todo", source: options.source, sourceId: options.sourceId, schedType: options.schedType, schedN: options.schedN, schedExtra: options.schedExtra, endDate: options.endDate, remindTime: options.remindTime || "" });
      },
      addAction() {
        const title = String(this.actionDraft.title || "").trim();
        const task = this.createAction(title, { dueDate: this.actionDraft.dueDate, status: this.actionDraft.status, schedType: this.actionDraft.schedType, schedN: this.actionDraft.schedN, schedExtra: this.actionDraft.schedExtra, endDate: this.actionDraft.schedEnd, remindTime: this.actionDraft.remindTime });
        if (!task) return;
        this.actionDraft = { title: "", dueDate: "", status: "next", schedType: "none", schedN: 1, schedExtra: "", schedEnd: "", remindTime: "" };
        this.actionFormOpen = false;
        const endInfo = Tasks.isRecurring(task)
          ? "（" + Tasks.scheduleLabel(task, E.today()) + (task.endDate ? " · 至 " + task.endDate : "") + "）"
          : "";
        this.flash("已添加任务：" + title + endInfo);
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
      addReviewActions() {
        if (!this.weekDraft) return;
        const lines = String(this.weekDraft.nextPlan || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) { this.flashErr("先在下周计划中每行写一条任务"); return; }
        let added = 0;
        lines.forEach((title) => { if (this.createTask(title, { source: "review", sourceId: this.wKey })) added++; });
        this.flash("已转成 " + added + " 条任务");
      },
      completeAction(action) {
        if (!action) return;
        if (Tasks.isRecurring(action)) {
          const today = E.today();
          const block = Tasks.recurringCompleteBlock(action, (this.taskLogs || {})[action.id] || {}, today);
          /* 已归档 / 已暂停的周期任务不接受新的完成记录（要先恢复 / 启用）；固定日任务非排程日 / 每周 N 次已打满：今天无需 */
          if (block) {
            if (block.code === "archived") this.flashErr("已归档的周期任务不能记完成，请先恢复：" + action.title);
            else if (block.code === "paused") this.flashErr("已暂停的周期任务不能记完成，请先启用：" + action.title);
            else if (block.code === "ended") this.flashErr("已结束重复的周期任务不能记完成：" + action.title);
            else if (block.code === "skipped") this.flashErr("这一次已跳过/改期，不能记完成；先在抽屉里取消例外：" + action.title);
            else this.flash("今天无需做：" + action.title + (block.next ? "（下次 " + (block.next.slice(0, 4) === today.slice(0, 4) ? block.next.slice(5) : block.next) + "）" : ""));
            return;
          }
          this.actionUndoRef = action;
          if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
          this.actionUndoTimer = setTimeout(() => { this.actionUndoRef = null; this.actionUndoTimer = null; }, 5000);
          if (!this.taskLogs[action.id]) this.taskLogs[action.id] = {};
          this.taskLogs[action.id][today] = true;
          this.saveTaskLogs();
          /* 任务积分（P1②）：周期每完成 1 次 +1；「每周 N 次」达标再 +5。
           * 两个 award 各自幂等（source+ref），撤销完成不撤分；flash 仅在本次确有新增时附积分 */
          const ptsDone = this.awardTaskDone(action, today);
          const ptsWeek = this.awardTaskWeek(action, today);
          const pts = ptsDone + ptsWeek;
          const st = Tasks.recurState(action, this.taskLogs[action.id], today);
          const extra = st.type === "weekly" && st.weekTarget > 1 ? "（本周 " + st.weekDone + "/" + st.weekTarget + "）" : "";
          this.flash("已完成：" + action.title + extra + (pts ? "，+" + pts + " 积分" : ""));
          return;
        }
        this.actionUndoRef = action;
        if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
        this.actionUndoTimer = setTimeout(() => { this.actionUndoRef = null; this.actionUndoTimer = null; }, 5000);
        action.status = "done";
        action.completedAt = E.today();
        this.saveActions();
        /* 单次任务完成 +1（幂等）；撤销 / 归档 / 恢复 / 提升待办均不撤分 */
        const pts = this.awardTaskDone(action, action.completedAt);
        this.flash("已完成任务：" + action.title + (pts ? "，+" + pts + " 积分" : ""));
      },
      undoAction(action) {
        if (!action) return;
        if (Tasks.isRecurring(action)) {
          const today = E.today();
          if (this.taskLogs[action.id]) delete this.taskLogs[action.id][today];
          this.saveTaskLogs();
          if (this.actionUndoRef && this.actionUndoRef.id === action.id) {
            this.actionUndoRef = null;
            if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
            this.actionUndoTimer = null;
          }
          this.flash("已恢复周期任务：" + action.title);
          return;
        }
        action.status = "todo";
        action.completedAt = "";
        this.saveActions();
        if (this.actionUndoRef && this.actionUndoRef.id === action.id) {
          this.actionUndoRef = null;
          if (this.actionUndoTimer) clearTimeout(this.actionUndoTimer);
          this.actionUndoTimer = null;
        }
        this.flash("已恢复任务：" + action.title);
      },
      archiveAction(action) {
        if (!action) return;
        action.status = "archived";
        this.saveActions();
        this.flash("已归档任务：" + action.title);
      },
      /* 单次任务归档池恢复：回到待办、清完成时间，重新进入今日行动（周期任务走 restoreRecurringTask） */
      restoreArchivedTask(task) {
        if (!task) return;
        task.status = "todo";
        task.completedAt = "";
        this.saveTasks();
        this.flash("已恢复任务：" + task.title);
      },
      /* 删除任务（单次 / 周期通用）：先危险确认，确认后走 removeAction 同步删除 */
      async confirmRemoveAction(task) {
        if (!task) return;
        if (!(await this.askConfirm("删除任务 [" + task.title + "]？", "删除后任务及其完成记录将被移除，无法恢复。", { confirmText: "删除", danger: true }))) return;
        this.removeAction(task);
      },
      removeAction(action) {
        if (!action) return;
        this.tasks = (this.tasks || []).filter((a) => a.id !== action.id);
        if (this.taskLogs && this.taskLogs[action.id]) { delete this.taskLogs[action.id]; this.saveTaskLogs(); }
        if (this.selectedTaskId === action.id) this.selectedTaskId = "";
        this.saveActions();
        this.flash("已删除任务");
      },
      normalizeGoals() {
        let changed = false;
        let yearChanged = false;
        /* 年度目标老数据：旧版「勾选即完成」时 rating 留空（按默认 80 分计），
         * 现在档位即状态，补成「良好」，保持分数与完成数跟原来一致。 */
        (this.yearGoals || []).forEach((g) => {
          if (g.ratedAt === undefined) { g.ratedAt = 0; yearChanged = true; }
          if (g.done && !g.rating) { g.rating = "good"; yearChanged = true; }
        });
        if (yearChanged) this.saveYearGoals();
        Object.keys(this.goals || {}).forEach((ym) => {
          (this.goals[ym] || []).forEach((g) => {
            const hasProgress = g.progress && typeof g.progress === "object";
            let current, target;
            if (hasProgress) {
              current = Number(g.progress.current);
              target = Number(g.progress.target);
              if (!Number.isFinite(current) || current < 0 || !Number.isFinite(target) || target <= 0) {
                current = 0; target = 1;
              }
            } else {
              /* db 的 goals 是 mapList 扁平列（progress_current/target），不持久化嵌套 progress；
               * 这里先按扁平字段 / 状态推导出运行时 progress 对象供 UI 渲染。 */
              const targetValue = Number(g.progress_target);
              const currentValue = Number(g.progress_current);
              target = Number.isFinite(targetValue) && targetValue > 0 ? targetValue : 1;
              current = Number.isFinite(currentValue) && currentValue >= 0
                ? Math.min(currentValue, target)
                : g.status === "done" ? target : g.status === "partial" ? target * 0.5 : 0;
            }
            /* 运行时对象每次启动重建，db 不存它，不能因此触发整表写库 */
            g.progress = { kind: "count", current, target };
            /* 只有持久化列（progress_current/target/dueDate）真的缺失或不一致时才落库，
             * 否则每次启动都 POST /api/db/goals 且嵌套 progress 永远写不进去、永不收敛 */
            if (Number(g.progress_current) !== current) { g.progress_current = current; changed = true; }
            if (Number(g.progress_target) !== target) { g.progress_target = target; changed = true; }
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
      flash(m) { this.msg = m; this.err = null; setTimeout(() => (this.msg = null), 2600); },
      flashErr(e) { this.err = e; this.msg = null; setTimeout(() => (this.err = null), 4000); },
      /* 并发保护：别的标签页 / 外部写入改过库时，存储层拒绝覆盖并同步最新值，这里刷新界面并提示 */
      onStoreStale(keys) {
        const list = S.consumeStale();
        if (!list.length) return;
        this.reloadAll();
        const names = list.map((k) => COLLECTION_LABELS[k] || k).join("、");
        this.flashErr("「" + names + "」在另一个页面被修改，已刷新为最新内容，请重试刚才的操作");
      },
      retrySave() { return S.retrySave(); },
      askConfirm(title, message, options) {
        return new Promise((resolve) => {
          this.rememberModalFocus();
          this.confirmDialog = Object.assign({
            title, message, confirmText: "继续", cancelText: "取消", danger: true, resolve
          }, options || {});
        });
      },
      resolveConfirm(value) {
        const dialog = this.confirmDialog;
        this.confirmDialog = null;
        this.restoreModalFocus();
        if (dialog && dialog.resolve) dialog.resolve(!!value);
      },
      /* 文本输入弹层：替代 window.prompt（样式统一、可 ESC、可归还焦点）。返回 trim 后的字符串或 null */
      askPrompt(title, options) {
        return new Promise((resolve) => {
          this.rememberModalFocus();
          this.promptDialog = Object.assign({
            title, placeholder: "", value: "", confirmText: "添加", cancelText: "取消", resolve
          }, options || {});
          this.$nextTick(() => {
            const el = document.querySelector(".prompt-modal .prompt-input");
            if (el) { el.focus(); if (el.select) el.select(); }
          });
        });
      },
      resolvePrompt(ok) {
        const dialog = this.promptDialog;
        if (!dialog) return;
        const value = ok ? String(dialog.value || "").trim() : "";
        this.promptDialog = null;
        this.restoreModalFocus();
        if (dialog.resolve) dialog.resolve(value || null);
      },
      rememberModalFocus() {
        const active = document.activeElement;
        this.modalReturnEl = active && active !== document.body ? active : null;
      },
      restoreModalFocus() {
        const el = this.modalReturnEl;
        this.modalReturnEl = null;
        if (el && typeof el.focus === "function" && document.contains(el)) {
          try { el.focus(); } catch (e) { /* 元素已不可聚焦就忽略 */ }
        }
      },
      /* 全局键盘：ESC 关最上层弹层；弹层内 Tab 循环（焦点陷阱） */
      onGlobalKeydown(e) {
        if (!e) return;
        if (e.key === "Escape") {
          if (this.promptDialog) { e.preventDefault(); this.resolvePrompt(false); return; }
          if (this.confirmDialog) { e.preventDefault(); this.resolveConfirm(false); return; }
          /* 任务详情抽屉（右侧滑出）：ESC 关闭；仅在抽屉确实可见（selectedTask 非空）时处理 */
          if (this.selectedTask) { e.preventDefault(); this.selectedTaskId = ""; return; }
          if (this.navOpen) { this.navOpen = false; }
          return;
        }
        if (e.key !== "Tab") return;
        const target = e.target;
        const modal = target && target.closest ? target.closest('[role="dialog"]') : null;
        if (!modal) return;
        const nodes = Array.from(modal.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )).filter((n) => n.offsetParent !== null || n === document.activeElement);
        if (!nodes.length) return;
        const first = nodes[0], last = nodes[nodes.length - 1];
        /* 焦点在弹层容器本身（如抽屉打开后聚焦 tabindex="-1" 容器）时，Tab/Shift+Tab 也循环到首尾控件，
           避免焦点从容器逃逸到遮罩后的背景页 */
        if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === modal)) { e.preventDefault(); first.focus(); }
      },
      normalizeTheme(theme) { return THEME_META[theme] ? theme : "light"; },
      applyTheme(theme) {
        const next = this.normalizeTheme(theme);
        const root = document.documentElement;
        /* 石墨终端：data-theme 仍写 dark（所有 [data-theme="dark"] 结构规则照常生效），配色由 data-palette="graphite" 接管 */
        root.dataset.theme = next === "graphite" ? "dark" : next;
        if (next === "graphite") root.dataset.palette = "graphite";
        else delete root.dataset.palette;
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
      },
      setTheme(theme) {
        const next = this.normalizeTheme(theme);
        this.settings.theme = next;
        this.applyTheme(next);
        this.saveSettings();
      },
      /* 侧栏底部一键循环：日间 → 午夜 → 石墨 → 日间 */
      cycleTheme() { this.setTheme(this.themeNext); },
      saveHabits() { S.save("habits", this.habits); },
      saveLogs() { S.save("habitLogs", this.habitLogs); },
      saveSettings() { S.save("settings", this.settings); },

      goPage(key) {
        if (window.Logger) Logger.debug("切换页面:", key);
        if (key === "tasks") key = "action-center"; /* 旧入口兼容：任务工作台已并入行动中心 */
        this.page = key;
        this.navOpen = false;
        /* 离开行动中心时收起任务详情抽屉，避免 selectedTaskId 残留导致抽屉状态/滚动锁泄漏 */
        if (key !== "action-center") this.selectedTaskId = "";
        if (key === "mine" && S.mode() === "db") { this.loadDbStats(); this.loadBackups(); }
        /* 同步地址栏 hash（replaceState 不新增历史栈、不触发 hashchange，避免循环） */
        writeHashPage(key);
      },
      openSettings() {
        /* 设置是嵌入主区的普通页面（page='mine'），不再是弹层；统计刷新在 goPage 里做 */
        this.goPage("mine");
      },
      /* 浏览器前进/后退或手动改 hash：hashchange 时按 hash 切页（goPage 内 replaceState 不会再触发） */
      onHashChange() {
        const key = readHashPage();
        if (key && key !== this.page) this.goPage(key);
      },

      /* 时间戳 → 本地「MM-DD HH:MM」：备份 mtime / lastDbBackup 都是 UTC ISO，必须走 Date 转本地时区 */
      fmtStamp(v) {
        if (typeof v !== "string" || !v) return "—";
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) return String(v).replace("T", " ").slice(0, 16);
        const p = (n) => String(n).padStart(2, "0");
        return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
      },
      /* 数据库状态：各集合存活 / 软删条数 */
      loadDbStats() {
        fetch("/api/db/stats")
          .then((r) => r.json())
          .then((d) => {
            if (d && d.ok) {
              this.dbStats = d.stats.collections;
              this.dbFile = d.stats.file || "";
              this.dbVersion = d.stats.version || null;
              this.dbLoadedAt = this.fmtStamp(new Date().toISOString()).slice(6);
            }
          })
          .catch((e) => { if (window.Logger) Logger.warn("数据库状态读取失败:", e.message); });
      },
      /* 备份列表（快照 + 恢复前保护备份），设置页「从备份恢复」用 */
      loadBackups() {
        if (this.dbMode !== "db") return;
        fetch("/api/db/backups")
          .then((r) => r.json())
          .then((d) => {
            this.backups = (d && d.ok && d.backups) || [];
            /* 服务端已按 mtime 倒序：把最新一份的 mtime 当作「最近备份」，
             * 这样首次打开设置页也能显示真实时间，而不是只有本地点过备份才有值 */
            const newest = this.backups[0];
            if (newest && newest.mtime && (!this.lastDbBackup || new Date(newest.mtime) > new Date(this.lastDbBackup))) {
              this.lastDbBackup = newest.mtime;
            }
          })
          .catch((e) => { this.flashErr("读取备份列表失败：" + e.message); });
      },
      /* 从备份恢复：服务端先给当前库留一份保护备份再覆盖；恢复后整页重载（内存镜像已过期） */
      restoreFromBackup(backup) {
        if (!backup || !backup.file) return;
        const when = this.fmtStamp(backup.mtime);   /* 与备份列表同一口径：本地 MM-DD HH:MM（以前直接截 UTC 串） */
        this.askConfirm("从备份恢复？", "当前数据库会先自动留一份保护备份，然后被「" + when + "」这份备份覆盖。\n\n恢复后页面会重新载入，这期间不要操作。", { confirmText: "恢复", danger: true })
          .then((ok) => {
            if (!ok) return null;
            return fetch("/api/db/restore-file", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ file: backup.file })
            })
              .then((r) => r.json())
              .then((d) => {
                if (!d || !d.ok) throw new Error((d && d.msg) || "恢复失败");
                this.flash("已从备份恢复，正在重新载入…");
                setTimeout(() => location.reload(), 800);
              });
          })
          .catch((e) => this.flashErr("恢复失败：" + e.message));
      },
      runDbDiagnosis() {
        if (this.dbMode !== "db") return;
        fetch("/api/db/diagnose")
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.msg) || "诊断失败");
            this.dbDiagnosis = d.report;
            this.dbDiagnosisAt = this.fmtStamp(new Date().toISOString()).slice(6);
            const n = d.report.errors.length + d.report.warnings.length;
            this.flash(n ? "诊断完成：发现 " + n + " 项需要关注" : "诊断完成：未发现问题");
          })
          .catch((e) => this.flashErr("诊断失败：" + e.message));
      },
      backupDbNow() {
        if (this.dbMode !== "db") { this.flashErr("当前是浏览器降级模式，请先导出 JSON"); return Promise.resolve(null); }
        if (this.backupBusy) return Promise.resolve(null);   /* 请求中：忽略连点，避免并发打出多份备份 */
        this.backupBusy = true;
        return fetch("/api/db/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keep: 5 }) })
          .then((r) => r.json())
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.msg) || "备份失败");
            /* d.backup 是 { file, removed, integrity } 对象（无 mtime）——
             * 以前把对象直接塞给 lastDbBackup，旧模板调 .replace() 会抛 TypeError。
             * 这里先记当前时刻，等 loadBackups 回来再按最新备份文件的 mtime 校准。 */
            this.lastDbBackup = new Date().toISOString();
            try { localStorage.setItem("ls_lastDbBackup", this.lastDbBackup); } catch (e) { /* ignore */ }
            this.flash("SQLite 备份已创建");
            this.loadBackups();
            return d.backup;
          })
          .catch((e) => { this.flashErr("SQLite 备份失败：" + e.message); return null; })
          .then((v) => { this.backupBusy = false; return v; });
      },
      /* 生命周期终态：物理清除 30 天前软删的记录（不可逆，先确认；取消则不发请求） */
      async purgeDb() {
        const ok = await this.askConfirm(
          "清理 30 天前已删记录？",
          "将物理删除 30 天前软删的记录，删除后无法恢复。建议先点「备份 SQLite」留一份快照。",
          { confirmText: "清理", danger: true }
        );
        if (!ok) return;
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
      /* 某个习惯的强度分（0-100）与应做日判定在 LifeMixin 里（habitStrengthPct / habitDueOn），
       * 连续天数已从界面撤掉，只留给积分里程碑（Engine.calcStreak）。 */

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

      /* 健康月提醒：本月一条健康数据都没有就提示。记忆放 localStorage（纯本机偏好，不进数据库、不进备份） */
      goHealthRecord() {
        this.goPage("health");
        this.toggleHForm("bm");
      },
      snoozeHealthTip() {
        try { localStorage.setItem("ls_healthTipSnoozed", E.currentMonthKey()); } catch (e) { /* ignore */ }
        this.healthTipTick++;
      },
      offHealthTip() {
        try { localStorage.setItem("ls_healthTipOff", "1"); } catch (e) { /* ignore */ }
        this.healthTipTick++;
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
        this.askPrompt("新维度名称", { placeholder: "例如：睡眠" }).then((name) => {
          if (!name) return;
          if (this.settings.weekDims.includes(name)) { this.flashErr("维度已存在"); return; }
          this.settings.weekDims.push(name);
          this.saveSettings();
          this.flash("已添加维度");
        });
      },
      removeDim(i) {
        if (this.settings.weekDims.length <= 1) { this.flashErr("至少保留一个评分维度"); return; }
        this.settings.weekDims.splice(i, 1);
        this.saveSettings();
      },
      addCat() {
        this.askPrompt("新支出分类", { placeholder: "例如：宠物" }).then((name) => {
          if (!name) return;
          if (this.settings.outCats.includes(name)) { this.flashErr("分类已存在"); return; }
          this.settings.outCats.push(name);
          this.saveSettings();
          this.flash("已添加分类");
        });
      },
      removeCat(i) { this.settings.outCats.splice(i, 1); this.saveSettings(); },
      addInCat() {
        this.askPrompt("新收入分类", { placeholder: "例如：奖学金" }).then((name) => {
          if (!name) return;
          if (this.settings.inCats.includes(name)) { this.flashErr("分类已存在"); return; }
          this.settings.inCats.push(name);
          this.saveSettings();
          this.flash("已添加分类");
        });
      },
      removeInCat(i) { this.settings.inCats.splice(i, 1); this.saveSettings(); },
      saveWeights() {
        if (!this.settings.weights) this.settings.weights = { week: 0, goal: 0, habit: 0 };
        const w = this.settings.weights;
        const nums = { week: +w.week, goal: +w.goal, habit: +w.habit };
        /* 空输入按 0 处理；拒绝 NaN / 负数（负数会让月评分反向，且能凑出和=100 绕过旧校验） */
        for (const k of ["week", "goal", "habit"]) {
          if (!Number.isFinite(nums[k]) || nums[k] < 0) {
            this.flashErr("权重必须是不小于 0 的数字");
            return;
          }
        }
        const sum = nums.week + nums.goal + nums.habit;
        if (sum !== 100) { this.flashErr("三项权重之和必须为 100，当前 " + sum); return; }
        w.week = nums.week; w.goal = nums.goal; w.habit = nums.habit;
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
          /* 备份里没有的集合导入时保持原样（不清空），必须说清楚，否则用户会以为「恢复到了备份那一刻」 */
          const missing = preview.missing || [];
          const missingText = missing.length
            ? "\n\n这份备份缺少 " + missing.length + " 个集合（" + missing.map((k) => COLLECTION_LABELS[k] || k).join("、") + "），导入后这些数据保持现状、不会被清空。"
            : "";
          const versionText = preview.schemaVersion ? "\n备份结构版本：" + preview.schemaVersion : "";
          if (!(await this.askConfirm("确认导入备份？", "这会覆盖当前数据。文件包含：" + countText + "。" + versionText + missingText + "\n\n导入前会自动创建 SQLite 保护备份。", { confirmText: "导入", danger: true }))) return;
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
      /* 生成月度复盘报告：ym 可传入指定月份（复盘页用 dashYM），缺省用复盘填写页的 mYM */
      genMonthReport(ym) {
        if (this.reportBusy) return;
        const target = ym || this.mYM;
        const store = {
          habits: this.habits, habitLogs: this.habitLogs, goals: this.goals,
          yearGoals: this.yearGoals, weekScores: this.weekScores,
          weekSummaries: this.weekSummaries, monthSummaries: this.monthSummaries,
          transactions: this.transactions,
          financeSummaries: this.financeSummaries,
          financeReviews: this.financeReviews,
          budgets: this.budgets, settings: this.settings,
          tasks: this.tasks, taskLogs: this.taskLogs
        };
        const md = window.Report.build(store, target);
        if (!md) { this.flashErr("月份格式不正确"); return; }
        const filename = target + "月度复盘报告.md";
        const done = (path) => this.flash("已生成：" + path + "。打开豆包 → 上传该文件 → 让 AI 评判");
        if (this.hasServer) {
          this.reportBusy = true;
          fetch("/api/report/" + target, {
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
        this.taskLogs = S.load("taskLogs");
        this.goals = S.load("goals");
        this.normalizeGoals();
        this.yearGoals = S.load("yearGoals");
        this.weekScores = S.load("weekScores");
        this.weekSummaries = S.load("weekSummaries");
        this.monthSummaries = S.load("monthSummaries");
        this.actions = S.load("actions");
        this.tasks = S.load("tasks");
        this.taskLists = S.load("taskLists");
        this.tasks = S.load("tasks"); this.taskLists = S.load("taskLists");
        this.normalizeTaskStatuses();
        this.transactions = S.load("transactions");
        this.financeSummaries = S.load("financeSummaries");
        this.financeReviews = S.load("financeReviews");
        this.budgets = S.load("budgets");
        this.pointLogs = S.load("pointLogs");
        this.shopItems = S.load("shopItems");
        this.redemptions = S.load("redemptions");
        this.anniversaries = S.load("anniversaries");
        this.bodyMetrics = S.load("bodyMetrics");
        this.workouts = S.load("workouts");
        this.bodyChecks = S.load("bodyChecks");
        this.injuries = S.load("injuries");
        this.bodyReports = S.load("bodyReports");
        this.settings = S.load("settings");
        this.hHeight = +((this.settings.health || {}).heightCm || 0);
        this.hGoal = +((this.settings.health || {}).weightGoal || 0);
        if (this.weekDraft) this.loadWeekDraft();
        this.loadMonthDraft();
      }
    },

    mounted() {
      this.saveStateUnsubscribe = S.onSaveStateChange((state) => {
        this.saveState = state;
        if (state && state.stale && state.stale.length) this.onStoreStale(state.stale);
      });
      /* local 模式：其它标签写 localStorage 后，Store 已刷新内存镜像，这里整表重载 Vue 字段。
         db 模式走 BroadcastChannel + onStoreStale，onExternalChange 在 db 下不会触发，不重复。 */
      if (typeof S.onExternalChange === "function") {
        this.externalUnsubscribe = S.onExternalChange(() => { this.reloadAll(); });
      }
      window.addEventListener("keydown", this.onGlobalKeydown);
      window.addEventListener("hashchange", this.onHashChange);
      /* 捕获阶段记录最近点击的任务触发行（列表行 / 池行 / 看板卡 / 日历任务钮），
         供抽屉关闭时把焦点还给触发元素；行本身无 tabindex，鼠标点击时 activeElement 为 BODY。 */
      this._onDrawerTriggerClick = (e) => {
        const t = e.target && e.target.closest ? e.target.closest(".ac-task-row,.ac-pool-row,.kb-card,.ac-cal-task") : null;
        if (t) this._lastTaskTrigger = t;
      };
      document.addEventListener("click", this._onDrawerTriggerClick, true);
      this.applyTheme(this.settings.theme);
      try {
        const saved = localStorage.getItem("ls_obsDir");
        if (saved) this.obsDir = saved;
        this.lastDbBackup = localStorage.getItem("ls_lastDbBackup") || null;
      } catch (e) { /* ignore */ }
      this.loadWeekDraft();
      this.loadFinanceTotalInput();
      this.normalizeGoals();
      const fixedTasks = this.normalizeTaskStatuses();
      if (fixedTasks.length) this.flash("已自动修复 " + fixedTasks.length + " 条周期任务的状态（完成记录不受影响）");
      this.checkBackup();
      this.startRemindTimer();
      /* 首次进入按地址栏 #/page 深链恢复（如刷新停在理财页）；无 hash 则保持默认行动中心 */
      const initialPage = readHashPage();
      if (initialPage && initialPage !== this.page) this.goPage(initialPage);
    },

    beforeUnmount() {
      if (this.saveStateUnsubscribe) this.saveStateUnsubscribe();
      if (this.externalUnsubscribe) this.externalUnsubscribe();
      window.removeEventListener("keydown", this.onGlobalKeydown);
      window.removeEventListener("hashchange", this.onHashChange);
      if (this._onDrawerTriggerClick) document.removeEventListener("click", this._onDrawerTriggerClick, true);
      if (this._remindTimer) { clearInterval(this._remindTimer); this._remindTimer = null; }
      if (this._drawerPrevOverflow !== undefined) {
        document.body.style.overflow = this._drawerPrevOverflow.body;
        document.documentElement.style.overflow = this._drawerPrevOverflow.html;
        this._drawerPrevOverflow = undefined;
      }
    },

    template: window.TPL.full
  };

  /* 依赖自检：加载顺序写错时，这里是唯一能给出可读提示的地方 */
  const depState = window.LS && window.LS.check ? window.LS.check() : null;
  if (depState && !depState.ok) console.error("[modules] 依赖自检失败", depState.errors, depState.unknown);
  else if (depState && window.Logger) window.Logger.info("模块依赖自检通过，已注册 " + depState.count + " 个模块");

  /* 数据先落地再挂载：db 模式要等数据库灌进内存镜像，file:// 模式立即返回 */
  S.boot()
    .catch(() => "local")
    .then((m) => S.migrateActionsToTasks().then(() => m).catch(e => { if(window.Logger)Logger.error("行动迁移失败",e.message);return m; }))
    .then((m) => {
      if (window.Logger) Logger.info("存储模式:", m);
      const app = Vue.createApp(App);
      app.component("ui-icon", window.Icons.component());
      app.mount("#app");
    })
    .catch((e) => {
      if (window.Logger) Logger.error("启动失败:", e && e.message);
      document.body.innerHTML =
        '<div style="padding:40px;font:14px/1.8 system-ui">启动失败：' +
        (e && e.message ? e.message : e) + '</div>';
    });
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.app", ["core.rules", "domain.engine", "data.store", "domain.report", "domain.holiday", "ui.templates", "ui.icons", "ui.wealth", "ui.mixin.life", "ui.mixin.review", "ui.mixin.finance", "ui.mixin.shop", "ui.mixin.anniversary", "ui.mixin.dashboard", "ui.mixin.health"], App);
})();

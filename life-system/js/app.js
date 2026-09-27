/* app.js — 生活系统应用层 v2.1（Vue 3 options API，双分页：生活 / 财务）
 * 依赖：vue.global.prod.js / rules-config.js / engine.js / store.js
 * 财务可经本机 node 服务（server.js）一键同步到 Obsidian 月度收支文件
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;

  const App = {
    data() {
      const today = E.today();
      return {
        page: "life",
        pages: [
          { key: "life", name: "生活", ico: "🏠" },
          { key: "finance", name: "财务", ico: "💰" },
          { key: "wealth", name: "理财", ico: "📈" }
        ],
        wealthLoaded: false,   // 理财分页懒加载（首次进入才载入 iframe）
        wdH: 900,              // 理财 iframe 高度（fitWd 自适应）
        showSettings: false,
        MAX_HABITS: R.MAX_HABITS,
        MAX_GOALS: R.MAX_GOALS,
        groups: R.DEFAULT_GROUPS,
        weekDays: ["一", "二", "三", "四", "五", "六", "日"],
        hasServer: location.protocol === "http:",
        obsDir: "D:\\桌面\\个人体系笔记\\1-Life&Wealth\\B20复盘\\收支记录&复盘\\月度记录",

        // 浏览位置
        cYM: E.currentMonthKey(),
        gYM: E.currentMonthKey(),
        wKey: E.currentWeekKey(),
        mYM: E.currentMonthKey(),
        fYM: E.currentMonthKey(),
        yYM: String(new Date().getFullYear()),
        yearOpen: false,       // 年度打卡大图默认折叠，低频回顾再展开
        selDate: today,

        // 数据
        habits: S.load("habits"),
        habitLogs: S.load("habitLogs"),
        goals: S.load("goals"),
        weekScores: S.load("weekScores"),
        weekSummaries: S.load("weekSummaries"),
        monthSummaries: S.load("monthSummaries"),
        funEvents: S.load("funEvents"),
        transactions: S.load("transactions"),
        budgets: S.load("budgets"),
        settings: S.load("settings"),

        // 表单
        hf: { name: "", group: "健康" },
        gf: { text: "", prio: "中" },
        ff: { date: today, content: "", tags: "" },
        tf: { date: today, type: "out", category: "餐饮", amount: null, note: "" },
        budgetInput: "",
        funFilter: "",
        weekDraft: null,
        monthDraft: { h: "", s: "", p: "" },
        showBackupTip: false,
        backupDays: 0,
        syncState: null,   // {ok, msg}
        syncBusy: false,
        msg: null,
        err: null
      };
    },

    computed: {
      activeHabits() { return this.habits.filter((h) => h.active); },
      activeCount() { return E.activeHabitCount({ habits: this.habits }); },
      canAddHabit() { return E.canAddHabit({ habits: this.habits }); },
      canAddGoal() { return E.canAddGoal({ goals: this.goals }, this.gYM); },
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
        return [...list.filter((g) => g.status !== "done"), ...list.filter((g) => g.status === "done")];
      },
      goalStats() {
        const gs = this.goalsOfMonth;
        const done = gs.filter((g) => g.status === "done").length;
        return { done, total: gs.length, pct: gs.length ? done / gs.length : 0 };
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
      /* 完成度类指标 → 圆环百分比（0-100） */
      ringStats() {
        const o = this.overview;
        const p = (v) => Math.max(0, Math.min(100, v * 10)); // 0-10 分制 → %
        return [
          { k: "周评分平均", val: o.a.toFixed(1), pct: p(o.a) },
          { k: "目标完成度", val: o.g.toFixed(1), pct: p(o.g) },
          { k: "习惯培养度", val: o.h.toFixed(1), pct: p(o.h) },
          { k: "打卡完成率", val: o.rate.toFixed(0) + "%", pct: o.rate }
        ];
      },
      finStats() { return E.financeStats({ transactions: this.transactions }, this.fYM); },
      budgetLeft() {
        return E.budgetLeft({ transactions: this.transactions, budgets: this.budgets }, this.fYM);
      },
      funList() {
        let list = this.funEvents.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
        if (this.funFilter) list = list.filter((e) => e.date.slice(0, 7) === this.funFilter);
        return list.slice(0, 30);
      },
      txList() {
        return this.transactions
          .filter((t) => t.date && t.date.slice(0, 7) === this.fYM)
          .sort((a, b) => (a.date < b.date ? 1 : -1))
          .slice(0, 50);
      },
      todayStr() { return E.today(); }
    },

    methods: {
      /* ---- 通用 ---- */
      flash(m) { this.msg = m; this.err = null; setTimeout(() => (this.msg = null), 2600); },
      flashErr(e) { this.err = e; this.msg = null; setTimeout(() => (this.err = null), 4000); },
      saveHabits() { S.save("habits", this.habits); },
      saveLogs() { S.save("habitLogs", this.habitLogs); },
      saveGoals() { S.save("goals", this.goals); },
      saveWeeks() { S.save("weekScores", this.weekScores); S.save("weekSummaries", this.weekSummaries); },
      saveMonths() { S.save("monthSummaries", this.monthSummaries); },
      saveFuns() { S.save("funEvents", this.funEvents); },
      saveTxs() { S.save("transactions", this.transactions); S.save("budgets", this.budgets); },
      saveSettings() { S.save("settings", this.settings); },

      /* ---- 打卡 ---- */
      selectDate(d) { this.selDate = d; },
      shiftC(d) { this.cYM = E.shiftMonth(this.cYM, d); },
      isDone(id) { return E.isDoneVal(this.habitLogs[id] && this.habitLogs[id][this.selDate]); },
      isMissHabit(id) { return E.isMissVal(this.habitLogs[id] && this.habitLogs[id][this.selDate]); },
      // ✓ 按钮：已完成再点取消，否则记完成（同时清掉 ×）
      toggleHabit(id) {
        if (!this.habitLogs[id]) this.habitLogs[id] = {};
        if (this.isDone(id)) delete this.habitLogs[id][this.selDate];
        else this.habitLogs[id][this.selDate] = true;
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
        else this.habitLogs[id][date] = true;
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
      removeHabit(id) {
        if (!confirm("删除习惯 [" + (this.habits.find((x) => x.id === id) || {}).name + "] 及其打卡记录？")) return;
        this.habits = this.habits.filter((x) => x.id !== id);
        delete this.habitLogs[id];
        this.saveHabits(); this.saveLogs();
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
        if (!E.canAddGoal({ goals: this.goals }, this.gYM)) {
          this.flashErr("每月最多 " + this.MAX_GOALS + " 个目标，请先删除一个");
          return;
        }
        if (!this.goals[this.gYM]) this.goals[this.gYM] = [];
        this.goals[this.gYM].push({ id: S.uid(), text, prio: this.gf.prio, status: "", note: "" });
        this.gf.text = "";
        this.saveGoals();
        this.flash("已添加目标：" + text);
      },
      toggleGoal(g) {
        g.status = g.status === "done" ? "" : "done";
        this.saveGoals();
      },
      clearGoalState(g) { g.status = ""; this.saveGoals(); },
      removeGoal(id) {
        if (!confirm("删除该目标？")) return;
        this.goals[this.gYM] = (this.goals[this.gYM] || []).filter((x) => x.id !== id);
        this.saveGoals();
      },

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
        this.flash("已保存 " + this.wKey + " 周复盘");
      },
      clearOverride() { this.weekDraft.override = false; this.weekDraft.total = null; },

      /* ---- 分页 ---- */
      goPage(p) {
        if (window.Logger) Logger.debug("切换分页:", p.key);
        this.page = p.key;
        if (p.key === "wealth") {
          this.wealthLoaded = true;   // 懒加载：首次进入理财页才挂载 iframe
          if (!this._wdTimer) this._wdTimer = setInterval(this.fitWd, 500); // 高度自适应轮询
        } else if (this._wdTimer) {
          clearInterval(this._wdTimer);  // 离开理财页停止轮询，省资源
          this._wdTimer = null;
        }
      },
      fmtMoney(v) {
        if (v === null || v === undefined || isNaN(v)) return "—";
        return Number(Math.round(v * 100) / 100).toLocaleString("zh-CN");
      },
      /* 理财 iframe 高度自适应（同源可直接测量内容高度；file:// 打开时受限则保持默认高度） */
      fitWd() {
        try {
          const f = this.$refs.wdFrame;
          if (f && f.contentDocument && f.contentDocument.body) {
            const h = f.contentDocument.body.scrollHeight;
            if (h > 100 && Math.abs(h - this.wdH) > 20) this.wdH = h + 30;
          }
        } catch (e) { /* 非关键，忽略 */ }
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
      shiftY(d) { this.yYM = String((+this.yYM || new Date().getFullYear()) + d); },

      /* ---- 备份提醒 ---- */
      doBackupNow() {
        this.doExport();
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

      /* ---- 月复盘 ---- */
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

      /* ---- 财务 ---- */
      shiftF(d) { this.fYM = E.shiftMonth(this.fYM, d); },
      // 空态「记第一笔」：滚动到记一笔并聚焦金额框
      focusAdd() {
        const el = document.getElementById("amountInput");
        if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => el.focus(), 300); }
      },
      // 当前收支类型对应的分类列表
      txCats() { return this.tf.type === "in" ? this.settings.inCats : this.settings.outCats; },
      // 切换「收入/支出」时，把分类下拉重置为该类型的第一项
      onTxTypeChange() {
        const cats = this.txCats();
        this.tf.category = cats[0] || "其他";
      },
      addTx() {
        const amount = +this.tf.amount;
        if (!amount || amount <= 0) { this.flashErr("金额必须大于 0"); return; }
        const cats = this.txCats();
        const category = cats.includes(this.tf.category) ? this.tf.category : (cats[0] || "其他");
        this.transactions.push({
          id: S.uid(),
          date: E.isValidDate(this.tf.date) ? this.tf.date : E.today(),
          type: this.tf.type,
          category,
          amount,
          note: this.tf.note.trim()
        });
        this.tf.amount = null; this.tf.note = "";
        this.saveTxs();
        this.flash("已记账");
      },
      removeTx(id) {
        if (!confirm("删除这笔记录？")) return;
        this.transactions = this.transactions.filter((t) => t.id !== id);
        this.saveTxs();
      },
      setBudget() {
        const v = +this.budgetInput;
        if (v > 0) this.budgets[this.fYM] = v;
        else delete this.budgets[this.fYM];
        this.budgetInput = "";
        this.saveTxs();
        this.flash(v > 0 ? "预算已设置" : "预算已清除");
      },

      /* ---- Obsidian 同步 ---- */
      async syncToObsidian() {
        if (!this.hasServer) {
          this.syncState = { ok: false, msg: "当前以文件方式打开，同步需用 run.bat 启动（自动打开本地服务）" };
          return;
        }
        if (this.syncBusy) return;
        this.syncBusy = true;
        this.syncState = { ok: null, msg: "同步中…" };
        try {
          const res = await fetch("/api/finance/" + this.fYM, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transactions: this.transactions,
              budgets: this.budgets,
              dir: this.obsDir
            })
          });
          const data = await res.json();
          if (window.Logger) Logger.info("Obsidian 同步返回:", data.ok, data.msg || "");
          this.syncState = data.ok
            ? { ok: true, msg: data.msg }
            : { ok: false, msg: data.msg || "同步失败" };
        } catch (e) {
          if (window.Logger) Logger.error("Obsidian 同步异常:", e.message);
          this.syncState = { ok: false, msg: "无法连接本地服务：" + e.message };
        }
        this.syncBusy = false;
      },

      /* ---- 设置 ---- */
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
        reader.onload = () => {
          try {
            S.importAll(JSON.parse(reader.result));
            this.reloadAll();
            this.flash("导入完成");
          } catch (e) { this.flashErr("导入失败：" + e.message); }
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
        S.save("obsDir", this.obsDir);
        this.flash("财务目录已保存");
      },
      reloadAll() {
        this.habits = S.load("habits");
        this.habitLogs = S.load("habitLogs");
        this.goals = S.load("goals");
        this.weekScores = S.load("weekScores");
        this.weekSummaries = S.load("weekSummaries");
        this.monthSummaries = S.load("monthSummaries");
        this.funEvents = S.load("funEvents");
        this.transactions = S.load("transactions");
        this.budgets = S.load("budgets");
        this.settings = S.load("settings");
        if (this.weekDraft) this.loadWeekDraft();
        this.loadMonthDraft();
      }
    },

    mounted() {
      // 恢复财务目录配置
      try {
        const saved = localStorage.getItem("ls_obsDir");
        if (saved) this.obsDir = saved;
      } catch (e) { /* ignore */ }
      this.loadWeekDraft();
      this.checkBackup();
    },
    beforeUnmount() { /* 无定时器 */ },

    template: `
<div>
  <!-- ===== 顶栏 ===== -->
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark">🌱</div>
      <div>
        <div class="brand-name">生活系统</div>
        <div class="brand-sub">Life OS · 本地个人管理</div>
      </div>
    </div>
    <div class="top-right">
      <span class="date-pill">{{ todayStr }}</span>
      <button class="icon-btn" title="设置" @click="showSettings = !showSettings">⚙</button>
    </div>
  </header>

  <!-- ===== 分页导航 ===== -->
  <nav class="page-nav">
    <button v-for="p in pages" :key="p.key" :class="['page-btn', {active: page===p.key}]" @click="goPage(p)">
      <span class="ico">{{ p.ico }}</span>{{ p.name }}
    </button>
  </nav>

  <div v-if="msg" class="msg msg-ok">{{ msg }}</div>
  <div v-if="err" class="msg msg-err">{{ err }}</div>

  <!-- ===== 备份提醒条 ===== -->
  <div v-if="showBackupTip" class="backup-tip">
    <span class="bt-ico">📦</span>
    <span class="grow">距上次备份{{ backupDays ? ' ' + backupDays + ' 天' : '' }}，建议导出备份以防数据丢失</span>
    <button class="btn btn-primary btn-sm" @click="doBackupNow">立即备份</button>
    <button class="btn btn-sm" @click="snoozeBackup">今天稍后</button>
    <button class="btn btn-sm btn-ghost" @click="offBackup">不再提醒</button>
  </div>

  <!-- ==================== 生活页 ==================== -->
  <section v-if="page==='life'">
    <!-- 本月概览：紧凑横条；无数据时走浅色引导 -->
    <div class="hero hero-bar" :class="{empty: monthEmpty}">
      <template v-if="monthEmpty">
        <span class="hb-empty-emoji">🌙</span>
        <div class="hb-empty-txt">
          <b>本月还没有评分</b>
          <span>添加习惯或目标、开始打卡后，这里会自动汇总本月表现</span>
        </div>
        <span class="hb-empty-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯培养度×权重">
          权重 {{ overview.w.week }}:{{ overview.w.goal }}:{{ overview.w.habit }}
        </span>
      </template>
      <template v-else>
        <div class="hb-score">
          <svg class="ring ring-on-dark" viewBox="0 0 80 80">
            <circle class="ring-bg" cx="40" cy="40" r="34.5"></circle>
            <circle class="ring-fg" cx="40" cy="40" r="34.5"
              :stroke-dasharray="(overview.score/10*216.8).toFixed(1) + ' 216.8'"></circle>
          </svg>
          <div class="hb-score-txt"><b>{{ overview.score.toFixed(1) }}</b><span>月评分 /10</span></div>
        </div>
        <div class="hb-stats">
          <div class="hb-item"><b>{{ overview.a.toFixed(1) }}</b><span>周评分平均</span></div>
          <div class="hb-item"><b>{{ overview.g.toFixed(1) }}</b><span>目标完成度</span></div>
          <div class="hb-item"><b>{{ overview.h.toFixed(1) }}</b><span>习惯培养度</span></div>
          <div class="hb-item"><b>🔥 {{ overview.streak }}</b><span>连续天数</span></div>
        </div>
        <div class="hb-meta">
          <span class="m-pill">{{ mYM }}</span>
          <span class="hb-goal">目标 {{ overview.goalDone }}/{{ overview.goalTotal }}</span>
          <span class="hb-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯培养度×权重">权重 {{ overview.w.week }}:{{ overview.w.goal }}:{{ overview.w.habit }}</span>
        </div>
      </template>
    </div>

    <!-- 打卡 -->
    <div class="card">
      <div class="card-title">
        <h3><span class="t-ico t-teal">✅</span>每日打卡</h3>
        <div class="month-nav" style="display:flex;align-items:center;gap:6px">
          <button class="btn btn-sm" @click="shiftC(-1)">‹</button>
          <span style="font-weight:700;min-width:64px;text-align:center">{{ cYM }}</span>
          <button class="btn btn-sm" @click="shiftC(1)">›</button>
        </div>
      </div>
      <div class="hm-head"><span v-for="w in weekDays" :key="w">{{ w }}</span></div>
      <div class="heatmap-wrap">
        <div v-for="c in heatmapCells" :key="c.blank ? 'b'+c.i : c.date"
             :class="['hm-cell', c.blank ? 'blank' : 'd' + Math.min(c.done,3), {today:c.isToday, sel:c.date===selDate}]"
             :title="!c.blank ? cellTip(c) : ''"
             @click="!c.blank && selectDate(c.date)">
          <template v-if="!c.blank">
            <span class="hm-day">{{ c.day }}</span>
            <span v-if="c.marks && c.marks.length" class="hm-marks">
              <b v-for="m in c.marks" :key="m.idx"
                 :class="['hm-mark', {on:m.done, x:m.miss && !m.done, auto:m.auto}]"
                 :title="m.idx + ' ' + m.name + (m.done?' ✓':m.miss?' ×':'')"
                 @click="setHabitDay(m.id, c.date, $event)">{{ m.miss && !m.done ? '×' : m.idx }}</b>
            </span>
          </template>
        </div>
      </div>
      <div class="hm-legend">
        <span><span class="sw" style="background:#f0efe9"></span>无</span>
        <span><span class="sw" style="background:#d5ece5"></span>部分</span>
        <span><span class="sw" style="background:#9fd8c9"></span>过半</span>
        <span><span class="sw" style="background:#0f9d8f"></span>全完成</span>
        <span class="hm-legend-sep">｜</span>
        <span v-for="(h, hi) in activeHabits" :key="'lg'+h.id">
          <span class="hm-mk" style="display:inline-flex;width:14px;height:14px;border-radius:4px;align-items:center;justify-content:center;font-size:9px;margin-right:4px;vertical-align:-2px">{{ hi + 1 }}</span>{{ h.name }}
        </span>
        <span class="tip">点格子里的 1/2/3 循环 ✓→×→空 · 过期没打自动显示 ×</span>
      </div>

      <div style="margin-top:16px">
        <div v-if="!activeHabits.length" class="empty-state">
          <span class="es-emoji">🌱</span>
          <span class="es-title">还没有启用习惯</span>
          <span class="es-text">在下面添加第一个习惯，每天坚持打卡，连续天数和月度评分会自动累计</span>
        </div>
        <div v-for="h in activeHabits" :key="h.id" class="habit-row">
          <button :class="['check-btn', {on:isDone(h.id)}]" title="完成 ✓" @click="toggleHabit(h.id)">{{ isDone(h.id) ? '✓' : '' }}</button>
          <button :class="['miss-btn', {on:isMissHabit(h.id)}]" title="未完成 ×" @click="toggleMissHabit(h.id)">{{ isMissHabit(h.id) ? '×' : '' }}</button>
          <span class="habit-name">{{ h.name }}</span>
          <span class="habit-group">{{ h.group }}</span>
          <div class="habit-dots">{{ monthDots(h.id) }}</div>
          <button class="btn btn-sm btn-danger habit-del" title="删除习惯" @click="removeHabit(h.id)">✕</button>
        </div>
        <div class="form-row" style="margin-top:12px">
          <input v-model="hf.name" placeholder="习惯名称，如：每天阅读 20 分钟" style="flex:1;min-width:160px" @keyup.enter="addHabit">
          <select v-model="hf.group" style="width:104px">
            <option v-for="g in groups" :key="g" :value="g">{{ g }}</option>
          </select>
          <button class="btn btn-primary btn-sm" @click="addHabit" :disabled="!canAddHabit">+ 添加习惯</button>
        </div>
        <div v-if="!canAddHabit" class="small" style="color:var(--rose)">最多同时启用 {{ MAX_HABITS }} 个习惯，先停用或删除一个。</div>
      </div>
    </div>

    <div class="grid-2">
      <!-- 目标 -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-amber">🎯</span>本月目标</h3>
          <div class="month-nav" style="display:flex;align-items:center;gap:6px">
            <button class="btn btn-sm" @click="shiftG(-1)">‹</button>
            <span style="font-weight:700;min-width:64px;text-align:center">{{ gYM }}</span>
            <button class="btn btn-sm" @click="shiftG(1)">›</button>
          </div>
        </div>
        <div v-if="goalsOfMonth.length" class="bar-row">
          <span class="lbl">完成度</span>
          <svg class="ring ring-sm" viewBox="0 0 36 36">
            <circle class="ring-bg" cx="18" cy="18" r="15.9"></circle>
            <circle class="ring-fg" cx="18" cy="18" r="15.9"
              :style="{strokeDasharray: (goalStats.pct*100).toFixed(1) + ' 100'}"></circle>
          </svg>
          <span class="val">{{ (goalStats.pct*100).toFixed(0) }}%</span>
        </div>
        <div v-if="!goalsOfMonth.length" class="empty-state">
          <span class="es-emoji es-warm">🎯</span>
          <span class="es-title">本月还没有目标</span>
          <span class="es-text">设定 1-3 个本月想完成的目标，完成后会自动计入月度评分</span>
        </div>
        <div v-for="g in goalsOfMonth" :key="g.id" class="goal-row">
          <button class="goal-check" :class="{on: g.status==='done'}" @click="toggleGoal(g)"
                  :title="g.status==='done' ? '标记为未完成' : '标记完成'">
            <span v-if="g.status==='done'" class="goal-check-ic">✓</span>
          </button>
          <div class="goal-main">
            <div class="goal-line">
              <span class="goal-dot" :class="'d-'+g.prio"></span>
              <span class="goal-text" :class="{done: g.status==='done'}">{{ g.text }}</span>
              <span v-if="g.status==='partial'" class="goal-state st-partial" title="点击恢复为未标记" @click="clearGoalState(g)">部分</span>
              <span v-else-if="g.status==='undone'" class="goal-state st-undone" title="点击恢复为未标记" @click="clearGoalState(g)">未达成</span>
            </div>
            <div v-if="g.status==='done'" class="goal-note">
              <input v-model="g.note" placeholder="记录完成说明 · 结果与收获…" @change="saveGoals" @blur="saveGoals">
            </div>
          </div>
          <button class="btn btn-sm btn-danger goal-del" @click="removeGoal(g.id)">✕</button>
        </div>
        <div class="form-row" style="margin-top:10px">
          <input v-model="gf.text" placeholder="目标内容" style="flex:1;min-width:120px" @keyup.enter="addGoal">
          <select v-model="gf.prio" style="width:64px"><option value="高">高</option><option value="中">中</option><option value="低">低</option></select>
          <button class="btn btn-primary btn-sm" @click="addGoal" :disabled="!canAddGoal">添加</button>
        </div>
        <div v-if="!canAddGoal" class="small" style="color:var(--rose)">每月最多 {{ MAX_GOALS }} 个目标，先删除一个。</div>
      </div>

      <!-- 本周复盘 -->
      <div class="card" v-if="weekDraft">
        <div class="card-title">
          <h3><span class="t-ico t-sky">📋</span>本周复盘</h3>
          <div class="month-nav" style="display:flex;align-items:center;gap:6px">
            <button class="btn btn-sm" @click="shiftW(-1)">‹</button>
            <span style="font-weight:700;min-width:74px;text-align:center">{{ wKey }}</span>
            <button class="btn btn-sm" @click="shiftW(1)">›</button>
          </div>
        </div>
        <div class="small" style="margin-bottom:8px">{{ weekRange }} 起 · 自动得分 <b style="color:var(--accent-deep)">{{ weekAuto === null ? '—' : '★ ' + weekAuto + ' / 5' }}</b></div>
        <div v-for="d in weekDims" :key="d" class="form-row" style="margin-bottom:8px">
          <label style="width:84px">{{ d }}</label>
          <div class="stars">
            <span v-for="n in 5" :key="n" class="star" :class="{on: (+weekDraft.dims[d]||0) >= n}" @click="setDim(d, n)">★</span>
          </div>
          <span class="small" style="width:26px;text-align:right;color:var(--muted)">{{ +weekDraft.dims[d] || '—' }}</span>
        </div>
        <div class="form-row"><label>亮点</label><textarea v-model="weekDraft.highlights" placeholder="本周亮点" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>不足</label><textarea v-model="weekDraft.shortcomings" placeholder="本周不足" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>下周</label><textarea v-model="weekDraft.nextPlan" placeholder="下周计划" style="min-height:38px"></textarea></div>
        <div class="form-row">
          <label>总结分</label>
          <input type="checkbox" v-model="weekDraft.override" style="width:auto">
          <span class="small">手动覆盖</span>
          <input v-if="weekDraft.override" type="number" min="0" max="5" step="0.1" v-model.number="weekDraft.total" style="width:70px">
          <button v-if="weekDraft.override" class="btn btn-sm btn-ghost" @click="clearOverride">清除</button>
          <button class="btn btn-primary btn-sm" style="margin-left:auto" @click="saveWeek">保存</button>
        </div>
        <div v-if="recentWeeks.length" style="margin-top:10px">
          <div class="small" style="margin-bottom:4px">近 {{ recentWeeks.length }} 周趋势（星）</div>
          <div v-for="r in recentWeeks" :key="r.wk" class="bar-row" style="margin-bottom:3px">
            <span class="lbl" style="width:64px;font-size:11.5px">{{ r.wk }}</span>
            <div class="progress"><i :style="{width:(r.score*10)+'%'}"></i></div>
            <span class="val" style="width:40px;font-size:11.5px">★{{ (r.score/2).toFixed(1) }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 趣事 -->
    <div class="card">
      <div class="card-title">
        <h3><span class="t-ico t-rose">💖</span>生活趣事</h3>
        <div class="form-row" style="margin:0;gap:6px">
          <input v-model="ff.content" placeholder="记一件今天值得记住的事…" style="width:260px;max-width:40vw" @keyup.enter="addFun">
          <input v-model="ff.tags" placeholder="标签" style="width:100px">
          <button class="btn btn-primary btn-sm" @click="addFun">记下</button>
        </div>
      </div>
      <div v-if="!funList.length" class="empty-state">
        <span class="es-emoji es-rose">💖</span>
        <span class="es-title">还没有趣事</span>
        <span class="es-text">遇到开心、值得回味的小事，随手记下来</span>
      </div>
      <div v-for="e in funList" :key="e.id" class="tl-item">
        <span class="tl-date">{{ e.date }}</span>
        <span class="tl-content">{{ e.content }}<template v-for="t in e.tags.split(',')" :key="t"><span v-if="t.trim()" class="tag">{{ t.trim() }}</span></template></span>
        <button class="btn btn-sm btn-danger" @click="removeFun(e.id)">✕</button>
      </div>
    </div>

    <!-- 月总结 -->
    <div class="card">
      <div class="card-title">
        <h3><span class="t-ico t-gold">📝</span>本月总结</h3>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="btn btn-sm" @click="shiftM(-1)">‹</button>
          <span style="font-weight:700;min-width:64px;text-align:center">{{ mYM }}</span>
          <button class="btn btn-sm" @click="shiftM(1)">›</button>
        </div>
      </div>
      <div class="sum-grid">
        <div class="sum-col">
          <label class="sum-label">本月亮点</label>
          <textarea v-model="monthDraft.h" rows="4" placeholder="这个月做得好、值得记下来的…"></textarea>
        </div>
        <div class="sum-col">
          <label class="sum-label">不足与反思</label>
          <textarea v-model="monthDraft.s" rows="4" placeholder="哪里没做好、原因是什么…"></textarea>
        </div>
        <div class="sum-col">
          <label class="sum-label">下月计划</label>
          <textarea v-model="monthDraft.p" rows="4" placeholder="下个月要重点做什么…"></textarea>
        </div>
      </div>
      <div class="sum-foot">
        <button class="btn btn-primary" @click="saveMonthSummary">保存月总结</button>
        <span class="sum-hint">当月评分：<b style="color:var(--accent-deep)">{{ overview.score.toFixed(1) }}</b> / 10</span>
      </div>
    </div>

    <!-- 年度打卡总览（低频回顾，默认折叠） -->
    <div class="card">
      <div class="card-title">
        <h3><span class="t-ico t-teal">📅</span>年度打卡总览</h3>
        <div style="display:flex;align-items:center;gap:6px">
          <div v-show="yearOpen" style="display:flex;align-items:center;gap:6px">
            <button class="btn btn-sm" @click="shiftY(-1)">‹</button>
            <span style="font-weight:700;min-width:52px;text-align:center">{{ yYM }}</span>
            <button class="btn btn-sm" @click="shiftY(1)">›</button>
          </div>
          <button class="btn btn-sm" @click="yearOpen=!yearOpen">{{ yearOpen ? '收起 ▴' : '展开 ▾' }}</button>
        </div>
      </div>

      <!-- 折叠态：一句引导，点击即展开 -->
      <div v-if="!yearOpen" class="year-collapsed" @click="yearOpen=true">
        <span>📊 展开查看 {{ yYM }} 全年打卡热力图与连续天数</span>
      </div>

      <div v-show="yearOpen">
        <div class="y-stats">
          <div class="y-stat"><b>{{ yearData.stats.doneDays }}</b><span>打卡天数</span></div>
          <div class="y-stat"><b>{{ yearData.stats.totalDone }}</b><span>完成次数</span></div>
          <div class="y-stat"><b>{{ yearData.stats.rate }}%</b><span>完成率</span></div>
          <div class="y-stat"><b>{{ yearData.stats.curStreak }}</b><span>当前连续</span></div>
          <div class="y-stat"><b>{{ yearData.stats.bestStreak }}</b><span>最长连续</span></div>
        </div>
        <div class="yheat">
          <div class="yh-months">
            <span v-for="p in yearData.monthPos" :key="p.m" :style="{left: (15 + p.i * 16) + 'px'}">{{ p.m }}月</span>
          </div>
          <div class="yh-body">
            <div class="yh-weekdays">
              <span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span>
            </div>
            <div class="yh-cols">
              <div v-for="(c, ci) in yearData.cols" :key="ci" class="yh-col">
                <span v-for="(cell, ri) in c" :key="ri"
                      :class="['yh-cell', cell ? 'l' + cellLevel(cell) : 'blank', {today: cell && cell.isToday}]"
                      :title="cell ? (cell.date + ' · 完成 ' + cell.done + '/' + cell.total + (cell.isFuture ? '（未到）' : '')) : ''"></span>
              </div>
            </div>
          </div>
        </div>
        <div class="yheat-legend">
          <span class="small">少</span>
          <span class="yh-cell l0"></span><span class="yh-cell l1"></span><span class="yh-cell l2"></span><span class="yh-cell l3"></span><span class="yh-cell l4"></span>
          <span class="small">多</span>
          <span class="yheat-hint">全年 {{ yearData.y }} · 颜色按当日完成习惯数着色 · 悬停看明细</span>
        </div>
      </div>
    </div>
  </section>

  <!-- ==================== 财务页 ==================== -->
  <section v-if="page==='finance'">
    <div class="card" style="padding:14px 18px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
        <h3 style="font-size:15.5px;font-weight:700;display:flex;align-items:center;gap:8px"><span class="t-ico t-green">💰</span>{{ fYM }} 财务</h3>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="btn btn-sm" @click="shiftF(-1)">‹ 上月</button>
          <span style="font-weight:700">{{ fYM }}</span>
          <button class="btn btn-sm" @click="shiftF(1)">下月 ›</button>
        </div>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat-card s-in"><div class="k">收入</div><div class="v v-green">¥{{ finStats.inc.toFixed(2) }}</div></div>
      <div class="stat-card s-out"><div class="k">支出</div><div class="v v-red">¥{{ finStats.out.toFixed(2) }}</div></div>
      <div class="stat-card s-bal"><div class="k">结余</div><div class="v" :class="finStats.bal>=0?'v-accent':'v-red'">¥{{ finStats.bal.toFixed(2) }}</div></div>
      <div class="stat-card s-bud"><div class="k">预算剩余</div><div class="v v-amber">{{ budgetLeft === null ? '未设' : '¥' + budgetLeft.toFixed(2) }}</div></div>
    </div>

    <div class="card">
      <div class="card-title"><h3><span class="t-ico t-teal">➕</span>记一笔</h3></div>
      <div class="form-row">
        <input v-model="tf.date" placeholder="YYYY-MM-DD" style="width:120px">
        <select v-model="tf.type" style="width:76px" @change="onTxTypeChange"><option value="out">支出</option><option value="in">收入</option></select>
        <select v-model="tf.category" style="width:110px">
          <option v-for="c in txCats()" :key="c" :value="c">{{ c }}</option>
        </select>
        <input id="amountInput" v-model.number="tf.amount" type="number" step="0.01" placeholder="金额" style="width:90px">
        <input v-model="tf.note" placeholder="备注" style="width:150px">
        <button class="btn btn-primary" @click="addTx">记一笔</button>
      </div>
      <div class="small">日常零散支出可不记，只记录大额消费（聚餐 / 礼物 / 旅行等）与收入。</div>
    </div>

    <!-- 本月明细（记完即看，上提） -->
    <div class="card">
      <div class="card-title"><h3><span class="t-ico t-green">🧾</span>本月明细</h3><span class="small">{{ txList.length }} 笔</span></div>
      <div v-if="!txList.length" class="empty-state">
        <span class="es-emoji es-green">🧾</span>
        <span class="es-title">本月还没有大额记录</span>
        <span class="es-text">只记录大额消费（聚餐、礼物、旅行等）和收入，日常零散支出可忽略</span>
        <button class="btn btn-primary btn-sm es-btn" @click="focusAdd">＋ 记第一笔</button>
      </div>
      <div v-for="t in txList" :key="t.id" class="tx-row">
        <span class="tx-date">{{ t.date }}</span>
        <span class="badge" :class="t.type==='in'?'badge-done':'badge-undone'">{{ t.type==='in'?'收':'支' }}</span>
        <span class="grow">{{ t.category }} <span class="small">{{ t.note }}</span></span>
        <span class="tx-amt" :class="t.type==='in'?'in':'out'">{{ t.type==='in'?'+':'-' }}¥{{ t.amount.toFixed(2) }}</span>
        <button class="btn btn-sm btn-danger" @click="removeTx(t.id)">✕</button>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-amber">🍽️</span>支出分类</h3></div>
        <div v-if="!Object.keys(finStats.cats).length" class="empty-mini">🍜 还没有支出分类</div>
        <div v-for="(v,k) in finStats.cats" :key="k" class="bar-row">
          <span class="lbl">{{ k }}</span>
          <div class="progress"><i :style="{width:(finStats.out?v/finStats.out*100:0)+'%', background:'linear-gradient(90deg,#d97706,#f0b255)'}"></i></div>
          <span class="val">¥{{ v.toFixed(2) }}</span>
        </div>
      </div>
      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-green">💵</span>收入来源</h3></div>
        <div v-if="!Object.keys(finStats.incCats).length" class="empty-mini">💰 还没有收入来源</div>
        <div v-for="(v,k) in finStats.incCats" :key="k" class="bar-row">
          <span class="lbl">{{ k }}</span>
          <div class="progress"><i :style="{width:(finStats.inc?v/finStats.inc*100:0)+'%', background:'linear-gradient(90deg,#0f9d8f,#46bda7)'}"></i></div>
          <span class="val">¥{{ v.toFixed(2) }}</span>
        </div>
      </div>
    </div>

    <!-- 低频：月预算 ｜ Obsidian 同步，并排沉底 -->
    <div class="grid-2">
      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-sky">💹</span>月预算</h3></div>
        <div class="form-row">
          <input v-model="budgetInput" type="number" step="0.01" placeholder="预算金额" style="width:120px">
          <button class="btn btn-primary btn-sm" @click="setBudget">设置</button>
          <span class="small">当前预算 ¥{{ (budgets[fYM] !== undefined ? budgets[fYM] : '未设') }}</span>
        </div>
        <div class="small">输入 0 清除预算</div>
      </div>

      <!-- Obsidian 联动 -->
      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-teal">🔄</span>同步到 Obsidian</h3></div>
        <div class="sync-box">
          <div class="sync-row">
            <span class="sync-path">📁 {{ obsDir }}</span>
            <button class="btn btn-primary btn-sm" @click="syncToObsidian" :disabled="syncBusy || !hasServer">
              {{ syncBusy ? '同步中…' : '一键同步本月' }}
            </button>
          </div>
          <div v-if="!hasServer" class="sync-state" style="color:var(--rose)">以文件方式打开时无法同步：请用 run.bat 启动（会打开本地服务）。</div>
          <div v-else-if="syncState" class="sync-state" :style="{color: syncState.ok===false ? 'var(--rose)' : 'var(--accent-deep)'}">
            {{ syncState.msg }}
          </div>
          <div class="small" style="margin-top:8px">
            只把当月「收入」和「大额消费」明细追加到「月度记录/{{ fYM }}月度收支.md」文末，供你月度总结；<b>不自动改动</b>正文合计、结余与储蓄率（你自己月底填）。原文件先备份到「.备份」文件夹。
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ==================== 理财页（iframe 嵌入 wealth/ 完整版，同源 localhost） ==================== -->
  <section v-if="page==='wealth'" class="wd-page">
    <div class="card" style="padding:6px">
      <iframe v-if="wealthLoaded" ref="wdFrame" src="wealth/index.html"
              title="理财模块" scrolling="no"
              style="width:100%;border:0;display:block;border-radius:10px"
              :style="{height: wdH + 'px'}"></iframe>
      <div v-else class="empty">加载理财模块…</div>
    </div>
    <div class="small" style="margin-top:8px;color:var(--muted)">
      理财为完整版嵌入（数据 wd_* 与独立版共用）；以 file:// 打开时高度为默认值，建议用 run.bat 启动服务获得自适应高度。
    </div>
  </section>

  <!-- ==================== 设置弹层 ==================== -->
  <div v-if="showSettings" class="overlay" @click.self="showSettings=false">
    <div class="modal">
      <div class="modal-head">
        <h3>⚙ 设置</h3>
        <button class="close-x" @click="showSettings=false">✕</button>
      </div>

      <div class="setting-block">
        <h4>周评分维度</h4>
        <div class="chip-list">
          <span v-for="(d,i) in settings.weekDims" :key="d" class="chip">{{ d }}<button class="x" @click="removeDim(i)">✕</button></span>
          <button class="btn btn-sm btn-ghost" @click="addDim">+ 添加</button>
        </div>
      </div>

      <div class="setting-block">
        <h4>支出分类（与 Obsidian 月度收支模板对齐）</h4>
        <div class="chip-list">
          <span v-for="(c,i) in settings.outCats" :key="c" class="chip">{{ c }}<button class="x" @click="removeCat(i)">✕</button></span>
          <button class="btn btn-sm btn-ghost" @click="addCat">+ 添加</button>
        </div>
      </div>

      <div class="setting-block">
        <h4>收入分类</h4>
        <div class="chip-list">
          <span v-for="(c,i) in settings.inCats" :key="'in'+c" class="chip">{{ c }}<button class="x" @click="removeInCat(i)">✕</button></span>
          <button class="btn btn-sm btn-ghost" @click="addInCat">+ 添加</button>
        </div>
      </div>

      <div class="setting-block">
        <h4>月评分权重（和须为 100）</h4>
        <div class="form-row"><label>周评分平均 %</label><input type="number" v-model.number="settings.weights.week" style="width:80px"></div>
        <div class="form-row"><label>目标完成度 %</label><input type="number" v-model.number="settings.weights.goal" style="width:80px"></div>
        <div class="form-row"><label>习惯培养度 %</label><input type="number" v-model.number="settings.weights.habit" style="width:80px"></div>
        <button class="btn btn-primary btn-sm" @click="saveWeights">保存权重</button>
      </div>

      <div class="setting-block">
        <h4>Obsidian 财务目录</h4>
        <div class="form-row">
          <input v-model="obsDir" style="flex:1;min-width:200px;font-family:var(--mono);font-size:12px">
          <button class="btn btn-primary btn-sm" @click="saveObsDir">保存</button>
        </div>
        <div class="small">存放「YYYY-MM月度收支.md」的文件夹，默认指向你的 Obsidian 库。</div>
      </div>

      <div class="setting-block">
        <h4>数据备份</h4>
        <div class="form-row">
          <button class="btn btn-primary btn-sm" @click="doExport">导出备份 JSON</button>
          <label class="btn btn-sm" style="cursor:pointer">导入备份 <input type="file" accept=".json" style="display:none" @change="onImportFile"></label>
        </div>
        <div class="form-row">
          <button class="btn btn-sm" @click="doMigrate">从旧网页版迁移</button>
          <span class="small">读取旧版 localStorage（lifeSystem_v1）</span>
        </div>
        <div class="small">数据保存在浏览器本地，换浏览器/清缓存前先导出备份。</div>
      </div>
    </div>
  </div>

  <div class="footer-note">生活系统 v2.1 · 数据全部留在本机</div>
</div>
`
  };

  Vue.createApp(App).mount("#app");
})();

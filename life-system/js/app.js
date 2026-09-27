/* app.js — 生活系统应用层 v2.1（Vue 3 options API，双分页：生活 / 财务）
 * 依赖：vue.global.prod.js / rules-config.js / engine.js / store.js
 *       app-life.mixin.js（生活页）/ app-finance.mixin.js（财务页）
 * 本文件保留：基础壳（顶栏 / 分页 / 设置 / 备份 / 通用计算与保存）与全部模板
 * 财务可经本机 node 服务（server.js）一键同步到 Obsidian 月度收支文件
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store;

  const App = {
    mixins: [window.LifeMixin, window.FinanceMixin],

    data() {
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
        MAX_YEAR_GOALS: R.MAX_YEAR_GOALS,
        groups: R.DEFAULT_GROUPS,
        weekDays: ["一", "二", "三", "四", "五", "六", "日"],
        hasServer: location.protocol === "http:",
        obsDir: "D:\\桌面\\个人体系笔记\\1-Life&Wealth\\B20复盘\\收支记录&复盘\\月度记录",

        // 数据
        habits: S.load("habits"),
        habitLogs: S.load("habitLogs"),
        goals: S.load("goals"),
        yearGoals: S.load("yearGoals"),
        weekScores: S.load("weekScores"),
        weekSummaries: S.load("weekSummaries"),
        monthSummaries: S.load("monthSummaries"),
        funEvents: S.load("funEvents"),
        transactions: S.load("transactions"),
        budgets: S.load("budgets"),
        settings: S.load("settings"),

        showBackupTip: false,
        backupDays: 0,
        msg: null,
        err: null,
        reportBusy: false
      };
    },

    computed: {
      activeHabits() { return this.habits.filter((h) => h.active); },
      activeCount() { return E.activeHabitCount({ habits: this.habits }); },
      canAddHabit() { return E.canAddHabit({ habits: this.habits }); },
      canAddGoal() { return E.canAddGoal({ goals: this.goals }, this.gYM); },
      todayStr() { return E.today(); },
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
      }
    },

    methods: {
      /* ---- 通用 ---- */
      flash(m) { this.msg = m; this.err = null; setTimeout(() => (this.msg = null), 2600); },
      flashErr(e) { this.err = e; this.msg = null; setTimeout(() => (this.err = null), 4000); },
      saveHabits() { S.save("habits", this.habits); },
      saveLogs() { S.save("habitLogs", this.habitLogs); },
      saveSettings() { S.save("settings", this.settings); },

      /* ---- 分页 ---- */
      goPage(p) {
        if (window.Logger) Logger.debug("切换分页:", p.key);
        this.page = p.key;
        if (p.key === "wealth") {
          this.wealthLoaded = true;   // 懒加载：首次进入理财页才挂载 iframe
          this._ensureWdFit();        // 高度自适应：优先 ResizeObserver，降级轮询
        } else {
          this._stopWdFit();          // 离开理财页停止，省资源
        }
      },
      fmtMoney(v) {
        if (v === null || v === undefined || isNaN(v)) return "—";
        return Number(Math.round(v * 100) / 100).toLocaleString("zh-CN");
      },
      /* 理财 iframe 高度自适应（同源可直接测量内容高度；file:// 打开时受限则保持默认高度）
       * 优先 ResizeObserver（内容变化即时响应、无空转）；不支持/不可用时降级 500ms 轮询 */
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
          } catch (e) { return false; }   // file:// 跨域等场景 → 降级轮询
        };
        if (tryObserver()) return;
        if (!this._wdTimer) this._wdTimer = setInterval(this.fitWd, 500);
      },
      _stopWdFit() {
        if (this._wdRO) { try { this._wdRO.disconnect(); } catch (e) { /* ignore */ } this._wdRO = null; }
        if (this._wdTimer) { clearInterval(this._wdTimer); this._wdTimer = null; }
        this._wdFitOn = false;
      },
      /* 轮询降级实现；iframe 就绪后自动升级为 ResizeObserver（停轮询，省资源） */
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
            } catch (e) { /* file:// 跨域等 → 保持轮询 */ }
          }
          const h = f.contentDocument.body.scrollHeight;
          if (h > 100 && Math.abs(h - this.wdH) > 20) this.wdH = h + 30;
        } catch (e) { /* 非关键，忽略 */ }
      },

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
      /* 月度复盘报告：前端生成 Markdown（Report 纯函数），有服务则写盘到 Obsidian 月度记录目录，
       * 无服务则浏览器下载 .md 兜底；用户拿到文件后上传豆包即可让 AI 评判 */
      genMonthReport() {
        if (this.reportBusy) return;
        const store = {
          habits: this.habits, habitLogs: this.habitLogs, goals: this.goals,
          yearGoals: this.yearGoals, weekScores: this.weekScores,
          weekSummaries: this.weekSummaries, monthSummaries: this.monthSummaries,
          funEvents: this.funEvents, transactions: this.transactions,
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
        this.yearGoals = S.load("yearGoals");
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

      <!-- 年度目标（供月度 AI 复盘报告引用） -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-amber">🎯</span>{{ yYM }} 年度目标</h3>
          <span class="small">进展 {{ yearGoalStats.done }}/{{ yearGoalStats.total }}</span>
        </div>
        <div v-if="yearGoals.length" class="bar-row">
          <span class="lbl">完成度</span>
          <svg class="ring ring-sm" viewBox="0 0 36 36">
            <circle class="ring-bg" cx="18" cy="18" r="15.9"></circle>
            <circle class="ring-fg" cx="18" cy="18" r="15.9"
              :style="{strokeDasharray: (yearGoalStats.pct*100).toFixed(1) + ' 100'}"></circle>
          </svg>
          <span class="val">{{ (yearGoalStats.pct*100).toFixed(0) }}%</span>
        </div>
        <div v-if="!yearGoals.length" class="empty-state">
          <span class="es-emoji es-warm">🌱</span>
          <span class="es-title">还没有年度目标</span>
          <span class="es-text">设定 1-5 条今年想完成的目标，月度 AI 复盘会把它们作为评判基准</span>
        </div>
        <div v-for="g in yearGoals" :key="g.id" class="goal-row">
          <button class="goal-check" :class="{on: g.done}" @click="toggleYearGoal(g)"
                  :title="g.done ? '标记为未完成' : '标记完成'">
            <span v-if="g.done" class="goal-check-ic">✓</span>
          </button>
          <div class="goal-main">
            <div class="goal-line">
              <span class="goal-text" :class="{done: g.done}">{{ g.text }}</span>
            </div>
          </div>
          <button class="btn btn-sm btn-danger goal-del" @click="removeYearGoal(g.id)">✕</button>
        </div>
        <div class="form-row" style="margin-top:10px">
          <input v-model="ygf.text" placeholder="年度目标内容" style="flex:1;min-width:120px" @keyup.enter="addYearGoal">
          <button class="btn btn-primary btn-sm" @click="addYearGoal">添加</button>
        </div>
        <div v-if="yearGoals.length >= MAX_YEAR_GOALS" class="small" style="color:var(--rose)">年度目标最多 {{ MAX_YEAR_GOALS }} 条，先删除一条。</div>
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
        <button class="btn btn-ghost" @click="genMonthReport" :disabled="reportBusy">
          {{ reportBusy ? '生成中…' : '生成月度复盘报告（给 AI 评判）' }}
        </button>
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

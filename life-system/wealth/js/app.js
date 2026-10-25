/* wealth-dashboard 应用层 — Vue 3（options API，直观直白）
 * 依赖：vue.global.prod.js / rules-config.js / engine.js / store.js / data-loader.js / data.js / seed-data.js
 */
(function () {
  "use strict";
  const E = window.WDEngine, R = window.RULES, S = window.WDStore, D = window.WDData;
  const THEME_KEY = "ls_theme";
  const THEME_MESSAGE = "life-system-theme";
  function normalizeTheme(theme) { return theme === "dark" ? "dark" : "light"; }
  function applyTheme(theme) { document.documentElement.dataset.theme = normalizeTheme(theme); }
  try { applyTheme(localStorage.getItem(THEME_KEY)); } catch (e) { applyTheme("light"); }
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) applyTheme(event.newValue);
  });
  window.addEventListener("message", (event) => {
    if (event.data && event.data.type === THEME_MESSAGE) applyTheme(event.data.theme);
  });

  const app = Vue.createApp({
    data() {
      const hash = (location.hash || "").replace("#", "");
      // 同步：首次打开若未载入 seed，则在这里直接载入（不依赖 mounted 后回调）
      if (window.SEED_DATA && !S.load("meta").seedLoaded) {
        try { S.loadSeed(window.SEED_DATA); } catch (e) { console.warn("seed 同步载入失败：", e); }
      }
      return {
        tab: hash && ["dash", "positions", "score", "trades", "settings"].includes(hash) ? hash : "dash",
        tabs: [
          { key: "dash", name: "仪表盘" },
          { key: "positions", name: "仓位" },
          { key: "score", name: "评分" },
          { key: "trades", name: "台账" },
          { key: "settings", name: "设置" }
        ],
        envs: R.envs,
        settings: S.load("settings"),
        positions: S.load("positions"),
        trades: S.load("trades"),
        scores: S.load("scores"),
        meta: S.load("meta"),
        manual: S.load("manual"),
        marketData: window.MARKET_DATA || null,
        msg: null,
        err: null,
        confirmDialog: null,
        sectorOptions: ["半导体", "半导体设备", "CPO", "PCB", "存储", "科技", "MLCC", "创新药", "航空航天", "红利低波", "纳指", "海外科技", "全球产业", "全球成长"],
        chainOptions: ["AI硬件链"],
        // 六维绿灯（出处：基金交易手册.md 每日绿灯原则）
        greenList: [
          { key: "env", name: "环境", hint: "当前象限允许操作", on: true },
          { key: "rr", name: "盈亏比", hint: "≥2:1或1.5:1", on: false },
          { key: "score", name: "评分", hint: "≥75 基本合格以上", on: false },
          { key: "list", name: "清单", hint: "买前检查逐项过", on: false },
          { key: "emotion", name: "情绪", hint: "无手痒/怕踏空/摊平", on: true },
          { key: "position", name: "仓位", hint: "未超单板块1w上限", on: false }
        ],
        showPosForm: false,
        posForm: { name: "", code: "", sector: "", chain: "", book: "trade", shares: null, manualAmount: null },
        tf: { date: new Date().toISOString().slice(0, 10), op: "买入", name: "", amount: null, sector: "", sellReason: "", bySystem: "", errorType: "" },
        scoreMode: "buy",
        sellReasons: R.sellReasons,
        sf: {
          name: "", sector: "", tradeType: "trend", amount: null,
          entryPrice: null, target: null, stop: null,
          logic: 8, anchor: 10, entry: 8,
          exitMa20: false, exitFront: false, exitMoney: false,
          averaging: false, fomo: false, profitAdd: false, qdiiEmotion: false
        },
        sfS: {
          name: "", sector: "", sellReason: "", bySystem: "",
          anchor: 10, targetPos: 10, rebuyCond: 8,
          cooldownOk: false,
          panicClear: false, fastRebuy: false, lossToLong: false, qdiiEmotion: false
        },
        sellHardFlags: R.score.sellHard,
        sellSubjectiveDims: [
          { key: "anchor", name: "卖出锚点", max: 20, hint: "20/60日线、量价、情绪、位置依据（无锚点只能暂评）" },
          { key: "targetPos", name: "卖后目标仓位", max: 20, hint: "这笔降到多少，写清才算数" },
          { key: "rebuyCond", name: "再买回条件", max: 15, hint: "什么情况买回来（卖飞锁定前先想清楚）" }
        ],
        subjectiveDims: [
          { key: "logic", name: "主逻辑", max: 15, hint: "赚什么钱、是否主线、不是因为跌了或怕踏空" },
          { key: "anchor", name: "盘面锚点", max: 20, hint: "是否看了ETF/指数/龙头，有日期/均线/平台/量价" },
          { key: "entry", name: "买卖点质量", max: 20, hint: "平台突破/缩量回踩再起/二次启动，是否右侧确认" }
        ],
        hardFlags: [
          { key: "averaging", label: "因下跌补仓摊平（禁止）" },
          { key: "fomo", label: "因怕踏空追高" },
          { key: "profitAdd", label: "只因为有浮盈就加仓" },
          { key: "qdiiEmotion", label: "把QDII/长期仓按交易仓情绪处理" }
        ]
      };
    },

    computed: {
      /* ---- 数据层 ---- */
      view() { return D.market(this.marketData, this.manual); },
      navMap() { return this.view.navMap; },
      dataTime() { return (this.marketData && this.marketData.fetchedAt) || null; },
      stale() { return D.staleCheck(this.view, this.meta); },
      staleCount() { return this.stale.count; },

      /* ---- 仪表盘 ---- */
      dividend() { return E.dividendTier(this.view.dividend.price, this.view.dividend.ma250, this.settings.dividendRoll); },
      nasdaq() { return E.nasdaqTier(this.view.nasdaq.peNtm, this.view.nasdaq.pe10y, this.view.nasdaq.treasury, this.view.nasdaq.drawdown, this.settings.baseB); },
      /* 纳指卡行情区：PE 缺失时仍显示已自动抓到的点位/回撤/美债 */
      nasdaqQuote() {
        const v = this.view.nasdaq;
        return {
          index: v.index,
          high1y: v.high1y,
          drawdown: v.drawdown,
          treasuryPct: v.treasury !== null ? Math.round(v.treasury * 10000) / 100 : null
        };
      },
      greenAll() {
        if (this.staleCount > 0) return false;
        const g = this.greenList.map((x) => ({ ...x }));
        g.find((x) => x.key === "env").on = this.settings.env !== "red";
        if (this.scoreResult) g.find((x) => x.key === "score").on = this.scoreResult.gradeKey !== "fail";
        return g.every((x) => x.on);
      },
      wealthInsight() {
        if (this.staleCount > 0) {
          const affected = [];
          if (this.stale.dividend) affected.push("红利低波年线档位");
          if (this.stale.nasdaq) affected.push("纳指估值定投");
          if (this.stale.positions) affected.push("仓位比例");
          return { tone: "warning", title: "数据需要更新，当前建议观察", text: "受影响：" + (affected.join("、") || "部分行情") + "。历史台账仍可查看和记录。" };
        }
        if (!this.dividend.hasData || !this.nasdaq.hasData) {
          return { tone: "warning", title: "关键估值数据还不完整", text: "补全缺失数据后，仪表盘才能给出完整档位和定投金额。" };
        }
        if (this.violations.length) {
          return { tone: "danger", title: "仓位存在风控问题", text: "先处理仓位违规，再进入交易评分。" };
        }
        if (this.greenAll) {
          return { tone: "positive", title: "六维绿灯已全亮", text: "可以进入评分页完成下单前检查，仍需按规则记录交易。" };
        }
        return { tone: "neutral", title: "今日先观察，不急于操作", text: "六维绿灯尚未全部满足；补齐条件后再进入评分。" };
      },

      /* ---- 仓位 ---- */
      posResult() { return E.positionCheck(this.positions, this.settings.env, this.navMap, this.settings.tradeFunds); },
      totalAssets() { return this.posResult.total; },
      longTotal() { return this.posResult.longTotal; },
      tradeTotal() { return this.posResult.tradeTotal; },
      longPct() { return this.totalAssets ? Math.round((this.longTotal / this.totalAssets) * 100) : 50; },
      tradePct() { return this.totalAssets ? Math.round((this.tradeTotal / this.totalAssets) * 100) : 50; },
      ratioOK() { return this.posResult.ratioOK; },
      violations() { return this.posResult.violations; },
      bySector() { return this.posResult.bySector; },
      byChain() { return this.posResult.byChain; },
      envCapPct() { return Math.round(R.position.envCap[this.settings.env] * 100); },
      envCapAmount() { return this.posResult.envCapAmount; },
      fundEstimated() { return this.posResult.fundEstimated; },
      envLabel() { return E.envLabel(this.settings.env); },

      /* ---- 评分 ---- */
      rr() { return E.rrCheck(this.sf.entryPrice, this.sf.target, this.sf.stop, this.sf.tradeType === "long" ? null : this.sf.tradeType); },
      scoreResult() {
        const form = {
          tradeType: this.sf.tradeType, logic: this.sf.logic, anchor: this.sf.anchor, entry: this.sf.entry,
          entryPrice: this.sf.entryPrice, target: this.sf.target, stop: this.sf.stop,
          amount: this.sf.amount, sector: this.sf.sector,
          currentPositions: this.positions.map((p) => ({ ...p, nav: this.navMap[p.code] })),
          exitMa20: this.sf.exitMa20, exitFront: this.sf.exitFront, exitMoney: this.sf.exitMoney,
          averaging: this.sf.averaging, fomo: this.sf.fomo, profitAdd: this.sf.profitAdd, qdiiEmotion: this.sf.qdiiEmotion
        };
        return E.scoreTrade(form);
      },
      sellResult() {
        return E.scoreSell({
          sellReason: this.sfS.sellReason, anchor: this.sfS.anchor,
          targetPos: this.sfS.targetPos, rebuyCond: this.sfS.rebuyCond,
          cooldownOk: this.sfS.cooldownOk, bySystem: this.sfS.bySystem,
          panicClear: this.sfS.panicClear, fastRebuy: this.sfS.fastRebuy,
          lossToLong: this.sfS.lossToLong, qdiiEmotion: this.sfS.qdiiEmotion
        });
      },

      /* ---- 台账 ---- */
      visibleTrades() {
        const f = this.settings.filter;
        return this.trades.filter((t) => {
          if (f.lt500 && t.amount < 500) return false;
          if (f.dingtou && /定投/i.test(t.name)) return false;
          if (f.qdii && /QDII|全球|纳指|标普/i.test(t.name) && t.sector !== "纳指") return false;
          return true;
        }).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
      },
      stats() {
        const sells = this.trades.filter((t) => /卖|清/.test(t.op));
        const okSells = sells.filter((t) => t.bySystem === "ok");
        const mistakes = sells.filter((t) => t.errorType || t.bySystem === "no");
        return {
          count: this.trades.length,
          sellCount: sells.length,
          discipline: sells.length ? Math.round((okSells.length / sells.length) * 100) : 100,
          mistakes: mistakes.length
        };
      },
      cooldownHit() {
        const buys = this.trades.filter((t) => /买|加/.test(t.op)).sort((a, b) => (a.date < b.date ? 1 : -1));
        if (!buys.length) return null;
        return E.cooldownCheck(this.trades, buys[0].sector, buys[0].date);
      },
      seedLoaded() { return this.meta.seedLoaded; },
      seedDate() { return window.SEED_DATA && window.SEED_DATA.snapshotDate; },
      rulesView() {
        const out = {};
        Object.entries(R).forEach(([grp, val]) => {
          out[grp] = [];
          if (val && typeof val === "object" && !Array.isArray(val)) {
            Object.entries(val).forEach(([k, v]) => {
              if (v && typeof v === "object" && !Array.isArray(v)) return; // 嵌套对象跳过（内部展开在其它组）
              out[grp].push({ key: k, value: v, src: "" });
            });
          }
        });
        return out;
      }
    },

    methods: {
      flash(message) {
        this.msg = message;
        this.err = null;
        clearTimeout(this._flashTimer);
        this._flashTimer = setTimeout(() => { this.msg = null; }, 3200);
      },
      flashErr(message) {
        this.err = message;
        this.msg = null;
        clearTimeout(this._flashTimer);
        this._flashTimer = setTimeout(() => { this.err = null; }, 5200);
      },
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
      fmt(n) { return n === null || n === undefined || isNaN(n) ? "—" : Math.round(n).toLocaleString(); },
      pctClass(v) { return v === null || v === undefined || v === 0 ? "" : v > 0 ? "text-up" : "text-down"; },
      badgeClass(type) {
        return type === "buy" ? "badge-ok" : type === "sell" ? "badge-danger" : "badge-wait";
      },
      typeLabel(t) { return ({ trend: "趋势仓", swing: "波段仓", observe: "观察仓", long: "长期仓" })[t] || t; },
      errorLabel(t) { return ({ cog: "认知错", disc: "纪律错", info: "信息错" })[t] || t; },

      posAmount(p) {
        if (p.shares && p.code && this.navMap[p.code]) return p.shares * this.navMap[p.code];
        return p.manualAmount || 0;
      },

      addPosition() {
        if (!this.posForm.sector) return;
        this.positions.push({
          id: S.uid(), name: this.posForm.name || this.posForm.sector,
          code: this.posForm.code, sector: this.posForm.sector,
          chain: this.posForm.chain, book: this.posForm.book,
          shares: this.posForm.shares || null, manualAmount: this.posForm.manualAmount || null
        });
        S.save("positions", this.positions);
        this.posForm = { name: "", code: "", sector: "", chain: "", book: "trade", shares: null, manualAmount: null };
        this.showPosForm = false;
        this.flash("持仓已添加");
      },
      async delPosition(id) {
        const position = this.positions.find((p) => p.id === id);
        if (!position || !(await this.askConfirm("删除这条持仓？", `将删除「${position.name || position.sector}」的持仓记录，不影响交易台账。`, { confirmText: "删除", danger: true }))) return;
        this.positions = this.positions.filter((p) => p.id !== id);
        S.save("positions", this.positions);
        this.flash("持仓已删除");
      },

      addTrade() {
        if (!this.tf.name || !this.tf.amount) return;
        this.trades.push({ id: S.uid(), ...this.tf });
        S.save("trades", this.trades);
        const hit = E.cooldownCheck(this.trades, this.tf.sector, this.tf.date);
        this.tf = { date: new Date().toISOString().slice(0, 10), op: "买入", name: "", amount: null, sector: "", sellReason: "", bySystem: "", errorType: "" };
        this.flash("交易流水已记录");
        if (hit) this.flashErr("⚠ " + hit);
      },
      async delTrade(id) {
        const trade = this.trades.find((t) => t.id === id);
        if (!trade || !(await this.askConfirm("删除这条流水？", `将删除 ${trade.date}「${trade.name}」的${trade.op}记录，统计结果会随之变化。`, { confirmText: "删除", danger: true }))) return;
        this.trades = this.trades.filter((t) => t.id !== id);
        S.save("trades", this.trades);
        this.flash("交易流水已删除");
      },

      saveScore() {
        const r = this.scoreResult;
        this.scores.push({ id: S.uid(), mode: "buy", date: new Date().toISOString().slice(0, 10), form: { ...this.sf }, total: r.total, grade: r.grade, advice: r.advice, deductions: r.deductions });
        S.save("scores", this.scores);
        this.flash(`买入评分已保存：${r.total} 分 / ${r.grade}`);
      },
      saveSellScore() {
        const r = this.sellResult;
        this.scores.push({ id: S.uid(), mode: "sell", date: new Date().toISOString().slice(0, 10), form: { ...this.sfS }, total: r.total, grade: r.grade, advice: r.advice, deductions: r.deductions });
        S.save("scores", this.scores);
        this.flash(`卖出评分已保存：${r.total} 分 / ${r.grade}`);
      },
      bySystemLabel(v) { return { ok: "✅ 完全", partial: "⚠️ 部分", no: "❌ 未按" }[v] || v; },

      exportJSON() {
        const name = `wealth-backup-${new Date().toISOString().slice(0, 10)}.json`;
        S.downloadJSON(S.exportAll(), name);
        this.meta.backupExportedAt = new Date().toISOString().slice(0, 10);
        S.save("meta", this.meta);
        this.flash(`备份已导出：${name}`);
      },
      exportPosConfig() {
        S.downloadJSON(S.exportPositionsConfig(), "wd-export.json");
        this.flash("持仓配置已导出为 wd-export.json，可放回程序目录抓取净值");
      },
      importJSON(ev) {
        const file = ev.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            S.importAll(JSON.parse(reader.result));
            this.reloadAll();
            this.flash("备份导入成功");
          } catch (e) {
            this.flashErr("导入失败：" + e.message);
          }
        };
        reader.readAsText(file, "utf-8");
        ev.target.value = "";
      },
      loadSeed() {
        if (!window.SEED_DATA) { this.flashErr("未找到快照数据 seed-data.js"); return; }
        const n = S.loadSeed(window.SEED_DATA);
        this.reloadAll();
        this.flash(`已导入 ${n} 条持仓（含 2 条历史卖出流水）`);
      },
      async resetSeed() {
        if (!(await this.askConfirm("重置到 8-21 快照？", "这会清空当前所有持仓和流水，再载入 2026-08-21 快照。此操作不可撤销，建议先导出备份。", { confirmText: "重置", danger: true }))) return;
        S.save("positions", []);
        S.save("trades", []);
        const meta = S.load("meta");
        meta.seedLoaded = false;
        S.save("meta", meta);
        if (window.SEED_DATA) S.loadSeed(window.SEED_DATA);
        this.reloadAll();
        this.flash("已重置并载入最新快照");
      },
      reloadAll() {
        this.settings = S.load("settings");
        this.positions = S.load("positions");
        this.trades = S.load("trades");
        this.scores = S.load("scores");
        this.meta = S.load("meta");
        this.manual = S.load("manual");
      }
    },

    watch: {
      settings: { handler(v) { S.save("settings", v); }, deep: true },
      manual: { handler(v) { S.save("manual", v); }, deep: true }
    }
  });

  app.mount("#app");

  // 首次打开自动载入 2026-08-21 持仓快照（仅一次；data() 初始化前已完成）
  // 这里是兜底：若 data() 阶段已经载入（同步），这里不会重复执行
  try {
    if (window.SEED_DATA && !S.load("meta").seedLoaded) {
      S.loadSeed(window.SEED_DATA);
      app._instance.ctx.reloadAll();
      console.log("已自动载入 2026-08-21 持仓快照");
    }
  } catch (e) {
    console.warn("seed 兜底载入失败：", e);
  }
})();

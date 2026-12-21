/* wealth-panel.js — 理财面板组件（理财页 UI 的唯一实现，主壳内的子组件）
 * 依赖（由 index.html 先行加载）：vue / TPL / WDRULES / WDEngine / WDStore / WDData / MARKET_DATA / SEED_DATA
 * 数据口径不变：仍读写 wd_* localStorage，不写主 SQLite。
 * 与主壳的关系：一个 Vue 实例内的子组件，字段独立作用域（settings/positions/trades 等不与主壳同名冲突）
 */
(function () {
  "use strict";
  const E = window.WDEngine, R = window.WDRULES, S = window.WDStore, D = window.WDData;

  /* 本地时区日期 YYYY-MM-DD：toISOString 取 UTC，UTC+8 凌晨 0–8 点会错成前一天；
     交易/评分/定投/备份日期统一用本地日期，与主壳 E.today() 口径一致。 */
  function wdToday() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  /* 原 app.js 的 options 原样迁入：data / computed / methods / watch 一字未改（仅去掉 hash 路由） */
  const OPTIONS = {
    data() {
      // 同步：首次打开若未载入 seed，则在这里直接载入（不依赖 mounted 后回调）
      if (window.SEED_DATA && !S.load("meta").seedLoaded) {
        try { S.loadSeed(window.SEED_DATA); } catch (e) { console.warn("seed 同步载入失败：", e); }
      }
      /* 旧数据 / 畸形 localStorage 兜底：WDStore 对数组集合不做规范化，settings.dripPlan
         若被存成 null 会覆盖默认对象，模板直接读 .enabled/.target 会整页崩溃。 */
      const settings = S.load("settings");
      if (!settings || typeof settings !== "object") {
        settings = { dripPlan: { enabled: false, target: "纳指100", daily: null } };
      } else if (!settings.dripPlan || typeof settings.dripPlan !== "object") {
        settings.dripPlan = { enabled: false, target: "纳指100", daily: null };
      }
      const asArray = (key) => { const v = S.load(key); return Array.isArray(v) ? v : []; };
      return {
        tab: "dash",
        tabs: [
          { key: "dash", name: "仪表盘" },
          { key: "records", name: "评分台账" },
          { key: "settings", name: "设置" }
        ],
        envs: R.envs,
        settings,
        positions: asArray("positions"),
        trades: asArray("trades"),
        scores: asArray("scores"),
        meta: S.load("meta"),
        manual: S.load("manual"),
        marketData: window.MARKET_DATA || null,
        msg: null,
        err: null,
        confirmDialog: null,
        targetOptions: ["红利低波", "创业板指", "纳指100"],
        // 六维绿灯（出处：基金交易手册.md 每日绿灯原则）——保留，用于判断红利/创业板买入
        greenList: [
          { key: "env", name: "环境", hint: "当前象限允许操作", on: true },
          { key: "rr", name: "盈亏比", hint: "波段买点由档位锚定，视为达标", on: true },
          { key: "score", name: "档位", hint: "红利或创业板处低估可买", on: false },
          { key: "list", name: "清单", hint: "买前检查逐项过", on: false },
          { key: "emotion", name: "情绪", hint: "无手痒/怕踏空/摊平", on: true },
          { key: "position", name: "仓位", hint: "未超总仓位上限", on: false }
        ],
        posForm: { name: "红利低波", manualAmount: null, costAmount: null },
        tf: { date: wdToday(), op: "买入", name: "红利低波", amount: null, note: "" },
        sellReasons: R.sellReasons,
      }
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
      chinext() { return E.chinextTier(this.view.chinext.peNtm, this.view.chinext.drawdown, this.settings.chinextBaseB); },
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
      /* 创业板卡行情区：PE 缺失时仍显示自动抓到的点位/回撤 */
      chinextQuote() {
        const v = this.view.chinext;
        return {
          index: v.index,
          drawdown: v.drawdown !== null ? Math.round(v.drawdown * 100) / 100 : null
        };
      },
      greenAll() {
        if (this.staleCount > 0) return false;
        const g = this.greenList.map((x) => ({ ...x }));
        g.find((x) => x.key === "env").on = this.settings.env !== "red";
        g.find((x) => x.key === "rr").on = true; // 波段买点由档位锚定，不再单笔盈亏比
        g.find((x) => x.key === "score").on = this.dividend.tierType === "buy" || this.chinext.tierType === "buy";
        return g.every((x) => x.on);
      },
      wealthInsight() {
        if (this.staleCount > 0) {
          const affected = [];
          if (this.stale.dividend) affected.push("红利低波年线档位");
          if (this.stale.nasdaq) affected.push("纳指估值定投");
          if (this.stale.chinext) affected.push("创业板指PE定投");
          if (this.stale.positions) affected.push("仓位比例");
          return { tone: "warning", title: "数据需要更新，当前建议观察", text: "受影响：" + (affected.join("、") || "部分行情") + "。历史台账仍可查看和记录。" };
        }
        if (!this.dividend.hasData || !this.nasdaq.hasData || !this.chinext.hasData) {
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
      /* 总仓位卡明细：每个持仓的金额/占总资产百分比；允许超配，超限标红；有成本则显示盈亏 */
      positionRows() {
        const total = this.totalAssets || 0;
        return this.positions.map((p) => {
          const amount = this.posAmount(p);
          const pct = total && amount ? Math.round((amount / total) * 1000) / 10 : null;
          const cost = p.costAmount != null && !isNaN(p.costAmount) ? p.costAmount : null;
          const gain = cost != null ? amount - cost : null;
          const gainPct = cost ? Math.round((gain / cost) * 1000) / 10 : null;
          return { ...p, amount, pct, cost, gain, gainPct, over1w: amount > 10000 };
        });
      },
      overTotal() { return this.settings.tradeFunds != null && this.envCapAmount != null && this.totalAssets > this.envCapAmount; },
      totalCapPct() {
        if (this.settings.tradeFunds == null || !this.envCapAmount) return null;
        return Math.round((this.totalAssets / this.envCapAmount) * 1000) / 10;
      },
      /* 目标总仓位：设了目标后按 纳指50% / 创红50% 拆额度，显示实际超/欠 */
      targetRows() {
        const t = this.settings.targetCapital;
        if (!t || t <= 0) return null;
        const half = Math.round(t / 2);
        const byName = (keys) => this.positions.filter((p) => keys.some((k) => p.name.includes(k))).reduce((s, p) => s + this.posAmount(p), 0);
        const ndx = byName(["纳指"]);
        const cn = byName(["红利", "创业板"]);
        const mk = (label, target, actual) => ({
          label, target, actual,
          diffPct: target ? Math.round(((actual - target) / target) * 1000) / 10 : null,
          over: target > 0 && actual > target
        });
        return [mk("纳指100（美国）", half, ndx), mk("创业板+红利（中国）", half, cn)];
      },
      targetTotalPct() {
        const t = this.settings.targetCapital;
        const ta = this.totalAssets || 0;
        return t > 0 ? Math.round(((ta - t) / t) * 1000) / 10 : null;
      },

      /* ---- 评分台账页：三标的买入判断 ---- */
      judgeRows() {
        const green = this.greenAll;
        const concl = (tierType) => {
          if (tierType === "buy") return green ? "适合买入" : "档位到位 · 绿灯未全亮，等";
          if (tierType === "hold") return "观望";
          return "暂停 / 不买";
        };
        const rows = [];
        rows.push(this.dividend.hasData
          ? { key: "dividend", name: "红利低波", signal: `年线偏离 ${this.dividend.deviationPct}%`, tier: this.dividend.tier, tierType: this.dividend.tierType, concl: concl(this.dividend.tierType), conclType: this.dividend.tierType }
          : { key: "dividend", name: "红利低波", signal: "行情数据缺", tier: "待数据", tierType: "hold", concl: "看不了", conclType: "hold" });
        rows.push(this.chinext.hasData
          ? { key: "chinext", name: "创业板指", signal: `PE ${this.chinext.pe} / 回撤 ${this.chinextQuote.drawdown}%`, tier: this.chinext.tier, tierType: this.chinext.tierType, concl: concl(this.chinext.tierType), conclType: this.chinext.tierType }
          : { key: "chinext", name: "创业板指", signal: "PE 待手填", tier: "待数据", tierType: "hold", concl: "看不了", conclType: "hold" });
        rows.push(this.nasdaq.hasData
          ? { key: "nasdaq", name: "纳指100", signal: `估值比 ${this.nasdaq.ratio} / 回撤 ${this.nasdaq.drawdown}%`, tier: this.nasdaq.tier, tierType: this.nasdaq.tierType, concl: `每日定投 ≈ ¥${this.fmt(this.nasdaqDaily)}`, conclType: "ok" }
          : { key: "nasdaq", name: "纳指100", signal: "估值待手填", tier: "待数据", tierType: "hold", concl: "补 PE 后出每日额度", conclType: "hold" });
        return rows;
      },
      nasdaqDaily() { return this.nasdaq.hasData ? Math.round(this.nasdaq.amount / 21) : 0; },
      dripOn() { const p = this.settings.dripPlan || {}; return !!p.enabled && p.daily > 0 && !!p.target; },
      dripToday() {
        const p = this.settings.dripPlan || {};
        const today = wdToday();
        return this.trades.some((t) => t.date === today && t.op === "定投" && t.name === p.target);
      },

      /* ---- 评分台账（原评分页已并入台账，买卖判断由三标的档位 + 绿灯承担） ---- */
      scoreResult() { return null; },
      sellResult() { return null; },

      /* ---- 台账 ---- */
      visibleTrades() {
        return this.trades.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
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
      },

      /* ============================================================
         方案 B「交易三栏」新增 computed（2026-12-22）
         只做展示派生，不改既有成员语义；全部复用 WDEngine / 既有 computed。
         ============================================================ */
      /* 页头 kicker 的行情日期（fetchedAt 可能带时间，只取日期部分） */
      wdDataTimeText() {
        return this.dataTime ? String(this.dataTime).slice(0, 10) : "未抓取";
      },
      /* 现金 / 货基行：tradeFunds 是「交易仓可用资金（含持仓+现金）」，
         无该字段时不编造，返回 null 由模板显示「—」；有值时按 可用资金-交易仓持仓 估算剩余现金。 */
      wdCash() {
        const tf = this.settings.tradeFunds;
        if (tf == null || isNaN(tf)) return null;
        return Math.max(0, Math.round(tf - this.tradeTotal));
      },
      wdCashPct() {
        if (this.wdCash === null || !this.totalAssets) return null;
        return Math.round((this.wdCash / this.totalAssets) * 1000) / 10;
      },
      /* 本月收益：现有 wd_* 数据只有持仓成本/当前市值（累计盈亏），没有月度收益字段，
         预留为 null，模板 v-if 隐藏；接入月度净值后在此计算。 */
      wdMonthPct() { return null; },
      /* 六维绿灯（与 greenAll 同一套覆盖口径：env/rr/score 由引擎结果派生，
         list/emotion/position 取台账页可手动点灯的 greenList 状态） */
      wdGreenRows() {
        const find = (k) => this.greenList.find((x) => x.key === k) || { on: false };
        const envOn = this.settings.env !== "red";
        const scoreOn = this.dividend.tierType === "buy" || this.chinext.tierType === "buy";
        return [
          { key: "env", name: "环境", on: envOn, detail: this.envLabel + (envOn ? " ✓" : " ✗") },
          { key: "rr", name: "盈亏比", on: true, detail: "波段买点按档位锚定 ✓" },
          { key: "score", name: "档位", on: scoreOn, detail: this.wdScoreDetail },
          { key: "list", name: "清单", on: !!find("list").on, detail: find("list").on ? "买前检查已核对 ✓" : "买前检查未核对" },
          { key: "emotion", name: "情绪", on: !!find("emotion").on, detail: find("emotion").on ? "冷静 ✓" : "有手痒 / 怕踏空风险" },
          { key: "position", name: "仓位", on: !!find("position").on, detail: this.wdPositionDetail }
        ];
      },
      wdGreenCount() { return this.wdGreenRows.filter((r) => r.on).length; },
      wdGreenGap() {
        const off = this.wdGreenRows.find((r) => !r.on);
        if (!off) return null;
        return { name: off.name, detail: off.detail, kind: off.key === "position" ? "warn" : "muted" };
      },
      /* SVG 环：r=46，周长 ≈ 289.03，按亮灯数给 dasharray */
      wdRingDash() {
        const C = 2 * Math.PI * 46;
        return (C * this.wdGreenCount / 6).toFixed(1) + " " + C.toFixed(1);
      },
      wdScoreDetail() {
        const parts = [];
        if (this.dividend.hasData) parts.push("红利 " + this.dividend.tier);
        else parts.push("红利待数据");
        if (this.chinext.hasData) parts.push("创业板 " + this.chinext.tier + (this.stale.chinext ? "（PE 待更新）" : ""));
        else parts.push("创业板待数据");
        return parts.join(" · ");
      },
      wdPositionDetail() {
        if (this.settings.tradeFunds != null && this.envCapAmount != null) {
          return "交易仓 ¥" + this.fmt(this.tradeTotal) + " / 上限 ¥" + this.fmt(this.envCapAmount) + "（" + this.envCapPct + "%）";
        }
        /* 未填交易仓可用资金时上限为按总资产估算，完整说明在「管理持仓」折叠区 */
        return "交易仓 " + this.tradePct + "% · 上限 " + this.envCapPct + "%（估）";
      },
      /* 三标的信号卡视图模型：固定顺序 纳指 / 红利 / 创业板（引擎不输出排序键，按原型顺序）。
         全部字段取自 dividend/nasdaq/chinext 与 nasdaqQuote/chinextQuote，缺数据走 needData 分支。 */
      wdSignalCards() {
        const pct = (v) => (v === null || v === undefined || isNaN(v) ? "—" : (v > 0 ? "+" : "") + Math.round(v * 100) / 100 + "%");
        const cards = [];

        const n = this.nasdaq, nq = this.nasdaqQuote;
        cards.push({
          key: "nasdaq", name: "纳指 100",
          chipText: n.hasData ? n.tier : "待数据",
          chipKind: n.hasData ? this.wdChipKind(n.tierType) : "wait",
          stale: !!this.stale.nasdaq,
          metricLeft: n.hasData
            ? "NTM PE " + n.pe + " · 估值比 " + n.ratio + " · 回撤 " + pct(n.drawdown)
            : (nq.index ? "NDX " + nq.index + " · 距一年高点 " + (nq.drawdown === null ? "—" : pct(nq.drawdown)) : "行情待更新"),
          metricRight: n.hasData ? "系数 " + n.coefB + "B" : "估值待复核",
          metricKind: n.hasData ? "" : "muted",
          actionValue: n.hasData
            ? "日定投 ≈ ¥" + this.fmt(this.nasdaqDaily) + "（本月 ¥" + this.fmt(n.amount) + "）"
            : "补 NTM P/E 后出每日额度",
          actionKind: n.hasData ? "acc" : "muted",
          log: n.log || [],
          needData: !n.hasData
        });

        const d = this.dividend;
        cards.push({
          key: "dividend", name: "红利低波 100",
          chipText: d.hasData ? d.tier : "待数据",
          chipKind: d.hasData ? this.wdChipKind(d.tierType) : "wait",
          stale: !!this.stale.dividend,
          metricLeft: d.hasData ? "当前 " + d.price + " · 250 日线 " + d.ma250 : "行情待更新",
          metricRight: d.hasData ? "偏离 " + pct(d.deviationPct) : "—",
          metricKind: d.hasData ? this.pctClass(d.deviationPct) : "muted",
          actionValue: d.hasData
            ? d.action + (d.amount > 0 ? "（建议 ¥" + this.fmt(d.amount) + "）" : "")
            : "数据待更新，先刷新行情",
          actionKind: d.hasData ? this.wdActionKind(d.tierType) : "muted",
          log: [],
          needData: !d.hasData
        });

        const c = this.chinext, cq = this.chinextQuote;
        cards.push({
          key: "chinext", name: "创业板指",
          chipText: c.hasData ? c.tier : "待数据",
          chipKind: c.hasData ? this.wdChipKind(c.tierType) : "wait",
          stale: !!this.stale.chinext,
          metricLeft: c.hasData
            ? "PE " + c.pe + " · 点位 " + (cq.index || "—") + " · 回撤 " + (cq.drawdown === null ? "—" : pct(cq.drawdown))
            : (cq.index ? "点位 " + cq.index + " · 距一年高点 " + (cq.drawdown === null ? "—" : pct(cq.drawdown)) : "行情待更新"),
          metricRight: c.hasData ? c.coefficient + "C 系数" : "PE 待手填",
          metricKind: c.hasData ? "" : "muted",
          actionValue: c.hasData
            ? c.action + (c.amount > 0 ? "（建议 ¥" + this.fmt(c.amount) + "）" : "")
            : "补 PE-TTM 后出定投档位",
          actionKind: c.hasData ? this.wdActionKind(c.tierType) : "muted",
          log: c.log || [],
          needData: !c.hasData
        });

        return cards;
      },
      /* 最近台账：visibleTrades 已按日期倒序，取前 5 条 */
      wdRecentTrades() { return this.visibleTrades.slice(0, 5); }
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
          const active = document.activeElement;
          this._modalReturnEl = active && active !== document.body ? active : null;
          this.confirmDialog = Object.assign({
            title, message, confirmText: "继续", cancelText: "取消", danger: true, resolve
          }, options || {});
        });
      },
      resolveConfirm(value) {
        const dialog = this.confirmDialog;
        this.confirmDialog = null;
        const el = this._modalReturnEl;
        this._modalReturnEl = null;
        if (el && typeof el.focus === "function" && document.contains(el)) {
          try { el.focus(); } catch (e) { /* 忽略不可聚焦 */ }
        }
        if (dialog && dialog.resolve) dialog.resolve(!!value);
      },
      /* ESC 关闭确认弹层；弹层内 Tab 循环（焦点陷阱） */
      onPanelKeydown(e) {
        if (!e) return;
        if (e.key === "Escape" && this.confirmDialog) { e.preventDefault(); this.resolveConfirm(false); return; }
        if (e.key !== "Tab" || !this.confirmDialog) return;
        const modal = e.target && e.target.closest ? e.target.closest('[role="dialog"]') : null;
        if (!modal) return;
        const nodes = Array.from(modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'));
        if (!nodes.length) return;
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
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
        if (!this.posForm.name || !this.posForm.manualAmount) return;
        const book = this.posForm.name === "纳指100" ? "long" : "trade"; // 纳指=长期定投，创/红=波段
        this.positions.push({
          id: S.uid(), name: this.posForm.name, sector: this.posForm.name, book,
          manualAmount: this.posForm.manualAmount,
          costAmount: this.posForm.costAmount != null ? this.posForm.costAmount : null
        });
        S.save("positions", this.positions);
        this.posForm.manualAmount = null;
        this.posForm.costAmount = null;
        this.flash("持仓已添加");
      },
      saveCost(p) {
        p.costAmount = (p.cost != null && !isNaN(p.cost)) ? p.cost : null;
        S.save("positions", this.positions);
        this.flash("成本已保存，收益已更新");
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
        this.trades.push({
          id: S.uid(), date: this.tf.date, op: this.tf.op, name: this.tf.name,
          amount: this.tf.amount, note: this.tf.note || ""
        });
        S.save("trades", this.trades);
        const hit = E.cooldownCheck(this.trades, this.tf.name, this.tf.date);
        this.tf = { date: wdToday(), op: "买入", name: "红利低波", amount: null, note: "" };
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
        this.scores.push({ id: S.uid(), mode: "buy", date: wdToday(), form: { ...this.sf }, total: r.total, grade: r.grade, advice: r.advice, deductions: r.deductions });
        S.save("scores", this.scores);
        this.flash(`买入评分已保存：${r.total} 分 / ${r.grade}`);
      },
      saveSellScore() {
        const r = this.sellResult;
        this.scores.push({ id: S.uid(), mode: "sell", date: wdToday(), form: { ...this.sfS }, total: r.total, grade: r.grade, advice: r.advice, deductions: r.deductions });
        S.save("scores", this.scores);
        this.flash(`卖出评分已保存：${r.total} 分 / ${r.grade}`);
      },
      bySystemLabel(v) { return { ok: "✅ 完全", partial: "⚠️ 部分", no: "❌ 未按" }[v] || v; },

      exportJSON() {
        const name = `wealth-backup-${wdToday()}.json`;
        S.downloadJSON(S.exportAll(), name);
        this.meta.backupExportedAt = wdToday();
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
      },

      /* ============================================================
         方案 B「交易三栏」新增 methods（2026-12-22）
         ============================================================ */
      /* 页头环境分段：复用 settings.env 同一字段（watch deep 自动落盘），
         与旧顶栏图标按钮的内联赋值是同一条更新路径。 */
      wdSetEnv(key) { this.settings.env = key; },
      wdEnvShort(key) {
        return ({ green: "上涨", yellow: "震荡", orange: "偏弱", red: "下跌" })[key] || key;
      },
      wdShortDate(d) { return d ? String(d).slice(5) : "—"; },
      /* 台账动作 chip 配色：买/加/定投 = 买入系，卖/减/清 = 卖出系，其余中性 */
      wdTradeOpKind(op) {
        const s = op || "";
        if (/买|加|定投/.test(s)) return "buy";
        if (/卖|减|清/.test(s)) return "sell";
        return "wait";
      },
      /* 台账档位列：流水本身无 tier 字段，仅定投动作可标「定投」，其余不编造 */
      wdTradeTier(t) {
        if (t && t.op === "定投") return "定投";
        return t && t.tier ? t.tier : null;
      },
      wdChipKind(type) {
        return type === "buy" ? "ok" : type === "sell" ? "danger" : type === "hold" ? "warn" : "wait";
      },
      wdActionKind(type) {
        return type === "buy" ? "acc" : type === "sell" ? "danger" : type === "hold" ? "warn" : "muted";
      }
    },

    watch: {
      settings: { handler(v) { S.save("settings", v); }, deep: true },
      manual: { handler(v) { S.save("manual", v); }, deep: true }
    }
  };

  const Panel = Object.assign(
    { name: "WealthPanel", template: window.TPL.wealthPanel },
    OPTIONS
  );

  /* 原来写在独立挂载之后的两段副作用，改成组件首次挂载时执行 */
  Panel.mounted = function () {
    window.addEventListener("keydown", this.onPanelKeydown);
    // 首次打开自动载入 2026-08-21 持仓快照（data() 阶段通常已载入，这里只兜底）
    try {
      if (window.SEED_DATA && !S.load("meta").seedLoaded) {
        S.loadSeed(window.SEED_DATA);
        this.reloadAll();
        console.log("已自动载入 2026-08-21 持仓快照");
      }
    } catch (e) {
      console.warn("seed 兜底载入失败：", e);
    }

    // 每日定投计划：启用后每天首次打开自动记一笔（同日同标的已记则跳过）
    try {
      const st = S.load("settings");
      const plan = st.dripPlan || {};
      if (plan && plan.enabled && plan.daily > 0 && plan.target) {
        const today = wdToday();
        const trades = S.load("trades");
        const dup = trades.some((t) => t.date === today && t.op === "定投" && t.name === plan.target);
        if (!dup) {
          trades.push({ id: S.uid(), date: today, op: "定投", name: plan.target, amount: plan.daily, note: "自动定投" });
          S.save("trades", trades);
          this.reloadAll();
          this.flash("今日定投已自动记录：" + plan.target + " ¥" + Math.round(plan.daily).toLocaleString());
        }
      }
    } catch (e) {
      console.warn("定投自动记录失败：", e);
    }
  };

  Panel.beforeUnmount = function () {
    window.removeEventListener("keydown", this.onPanelKeydown);
    /* flash/flashErr 的延时提示在切走理财页后仍可能触发，卸载时清掉避免写已卸载实例 */
    if (this._flashTimer) { clearTimeout(this._flashTimer); this._flashTimer = null; }
  };

  window.WealthPanel = Panel;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.wealth", ["ui.templates", "data.store", "core.wealth.rules", "domain.wealth.engine", "data.wealth.store", "data.wealth.loader"], Panel);
})();

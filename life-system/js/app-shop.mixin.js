/* app-shop.mixin.js — 积分商城 mixin
 * 归属：积分统计 / 加分包装 / 连续里程碑 / 月度结算 / 商品管理 / 兑换 / 全局搜索
 * 依赖：points.js（纯函数）/ engine.js / store.js；挂到 window.ShopMixin
 * 生活 mixin 在行为完成时调用本 mixin 的 award* 方法（全部幂等，只奖不罚）
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store, P = window.Points;

  window.ShopMixin = {
    data() {
      return {
        pointLogs: S.load("pointLogs"),
        shopItems: S.load("shopItems"),
        redemptions: S.load("redemptions"),
        sf: { name: "", cost: null, cat: "放松", desc: "" },
        shopCats: ["放松", "娱乐", "餐饮", "体验", "实物", "自定义"],
        search: "",
        searchFocus: false
      };
    },

    computed: {
      pointTotals() { return P.totals(this.pointLogs, E.today()); },
      shopGrid() {
        return this.shopItems.map((it) => Object.assign({}, it, {
          affordable: this.pointTotals.balance >= it.cost
        }));
      },
      redemptionList() { return this.redemptions.slice(0, 20); },
      pointLogList() {
        return this.pointLogs.slice()
          .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
          .slice(0, 30);
      },
      /* 轻量全局搜索：目标 / 年度目标 / 趣事 / 月总结 / 记账 / 习惯 / 商品 */
      searchResults() {
        const q = this.search.trim().toLowerCase();
        if (!q) return [];
        const out = [];
        const add = (type, text, sub) => {
          if (text && text.toLowerCase().includes(q)) out.push({ type, text, sub: sub || "" });
        };
        (this.goals[this.mYM] || []).forEach((g) => add("目标", g.text, this.mYM));
        this.yearGoals.forEach((g) => add("年度目标", g.text, ""));
        this.funEvents.forEach((e) => add("趣事", e.content, e.date));
        const ms = this.monthSummaries[this.mYM];
        if (ms) { add("月总结·亮点", ms.highlights, this.mYM); add("月总结·反思", ms.shortcomings, this.mYM); add("月总结·计划", ms.nextPlan, this.mYM); }
        this.transactions.forEach((t) => add("记账", t.note || t.category, t.date));
        this.habits.forEach((h) => { if (h.active) add("习惯", h.name, h.group); });
        this.shopItems.forEach((i) => add("商品", i.name, i.cost + " 分"));
        return out.slice(0, 12);
      }
    },

    methods: {
      blurSearch() { setTimeout(() => { this.searchFocus = false; }, 150); },
      savePointLogs() { S.save("pointLogs", this.pointLogs); },
      saveShopItems() { S.save("shopItems", this.shopItems); },
      saveRedemptions() { S.save("redemptions", this.redemptions); },

      /* 商品为空时预置默认商品（首次进入） */
      ensureDefaultItems() {
        if (!Array.isArray(this.shopItems) || !this.shopItems.length) {
          this.shopItems = JSON.parse(JSON.stringify(P.DEFAULT_ITEMS));
          this.saveShopItems();
        }
      },

      /* ---- 加分包装（供 life mixin 调用，幂等）；返回本次新增总分 ---- */
      /* 打卡：+1/习惯/天，并检查连续里程碑 */
      awardCheckin(habitId, date) {
        let r = P.earnCheckin(this.pointLogs, habitId, date);
        this.pointLogs = r.logs;
        const streak = E.calcStreak({ habits: this.habits, habitLogs: this.habitLogs });
        const sr = P.streakAwards(this.pointLogs, streak, date);
        this.pointLogs = sr.logs;
        this.savePointLogs();
        return (r.added ? r.added.points : 0) + sr.added.reduce((a, b) => a + b.points, 0);
      },
      awardGoal(g) {
        const r = P.award(this.pointLogs, { source: "goal", points: R.POINTS.goal, ref: "goal@" + this.gYM + "@" + g.id, date: E.today(), note: "完成目标：" + g.text });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      awardWeek(wKey) {
        const r = P.award(this.pointLogs, { source: "weekReview", points: R.POINTS.weekReview, ref: "week@" + wKey, date: E.today(), note: "完成 " + wKey + " 周复盘" });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      awardMonthSummary(ym) {
        const r = P.award(this.pointLogs, { source: "monthSummary", points: R.POINTS.monthSummary, ref: "ms@" + ym, date: E.today(), note: "写 " + ym + " 月总结" });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      awardYearGoal(g) {
        const r = P.award(this.pointLogs, { source: "yearGoal", points: R.POINTS.yearGoal, ref: "yg@" + g.id, date: E.today(), note: "完成年度目标：" + g.text });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },

      /* 月度结算：结算上一个完整月（本月数据未定型不结算）；settleMonth 幂等 */
      settleDue() {
        const prev = E.shiftMonth(E.currentMonthKey(), -1);
        const store = {
          habits: this.habits, habitLogs: this.habitLogs, goals: this.goals,
          weekScores: this.weekScores, settings: this.settings, pointLogs: this.pointLogs
        };
        const r = P.settleMonth(store, prev);
        if (r.added.length) {
          this.pointLogs = r.logs; this.savePointLogs();
          const sum = r.added.reduce((a, b) => a + b.points, 0);
          this.flash("上月结算：" + r.added.map((x) => x.note).join("、") + " +" + sum + " 分");
        }
      },

      /* ---- 商城兑换 ---- */
      doRedeem(item) {
        const r = P.redeem(this.pointLogs, this.redemptions, item, E.today());
        if (!r.ok) { this.flashErr(r.msg); return; }
        this.pointLogs = r.logs; this.redemptions = r.redemptions;
        this.savePointLogs(); this.saveRedemptions();
        this.flash(r.msg + "（-" + item.cost + " 分）");
      },
      addShopItem() {
        const name = this.sf.name.trim();
        const cost = +this.sf.cost;
        if (!name) { this.flashErr("商品名称不能为空"); return; }
        if (!cost || cost <= 0) { this.flashErr("积分必须大于 0"); return; }
        this.shopItems.push({ id: S.uid(), name, cost, cat: this.sf.cat || "自定义", desc: this.sf.desc.trim() });
        this.sf = { name: "", cost: null, cat: "放松", desc: "" };
        this.saveShopItems();
        this.flash("已上架：" + name);
      },
      removeShopItem(id) {
        if (!confirm("从商城下架该商品？")) return;
        this.shopItems = this.shopItems.filter((x) => x.id !== id);
        this.saveShopItems();
      }
    },

    mounted() {
      this.ensureDefaultItems();
      this.settleDue();
    }
  };
})();

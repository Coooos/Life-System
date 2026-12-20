/* app-shop.mixin.js — 积分商城 mixin
 * 归属：积分统计 / 加分包装 / 连续里程碑 / 月度结算 / 商品编辑 / 兑换与撤销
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
        shopCats: ["放松", "娱乐", "餐饮", "体验", "实物", "自定义"],
        editingId: null,
        shopTab: "rewards",
        ef: { emoji: "", name: "", cost: null, cat: "放松", desc: "" },
        rulesOpen: false          // 积分规则折叠区：默认收起，点击展开
      };
    },

    computed: {
      pointTotals() { return P.totals(this.pointLogs, E.today()); },
      /* 「用户主动删掉的默认商品 id」账本：直接读写 settings，避免两份状态不同步 */
      shopRetired: {
        get() { return (this.settings && this.settings.shopRetired) || []; },
        set(v) { this.settings.shopRetired = v; this.saveSettings(); }
      },
      canAddItem() { return P.canAddShopItem(this.shopItems); },
      shopLimit() { return P.maxShopItems(); },
      isAddingItem() { return this.editingId === "__new__"; },
      shopGrid() {
        return this.shopItems.map((it) => Object.assign({}, it, {
          affordable: this.pointTotals.balance >= it.cost
        }));
      },
      nextReward() {
        const balance = this.pointTotals.balance;
        return this.shopItems
          .filter((it) => +it.cost > balance)
          .sort((a, b) => (+a.cost - balance) - (+b.cost - balance))[0] || null;
      },
      /* 合并时间线：积分流水（含兑换支出）按日期倒序；兑换项可在右侧一键撤销 */
      feedList() {
        return this.pointLogs.slice()
          .sort((a, b) => {
            const ak = a.at || a.date || "", bk = b.at || b.date || "";
            return ak < bk ? 1 : ak > bk ? -1 : 0;
          })
          .slice(0, 50);
      },
      /* 积分获取规则：分值直接取 RULES.POINTS，改配置后这里自动更新，无需改模板 */
      pointRules() {
        const P = R.POINTS;
        return [
          { ico: "✅", name: "每日打卡", desc: "每完成 1 个习惯 · 当天", pts: "+" + P.checkin },
          { ico: "✅", name: "完成任务", desc: "单次/周期每完成 1 次；跳过、改期不算完成", pts: "+" + P.taskDone },
          { ico: "🎯", name: "每周目标达成", desc: "仅「每周 N 次」排程，自然周内完成达标，每周一次", pts: "+" + P.taskWeek },
          { ico: "🔥", name: "连续 7 天", desc: "连续打卡里程碑", pts: "+" + P.streak[7] },
          { ico: "🔥", name: "连续 30 天", desc: "连续打卡里程碑", pts: "+" + P.streak[30] },
          { ico: "💯", name: "连续 100 天", desc: "连续打卡里程碑", pts: "+" + P.streak[100] },
          { ico: "🏆", name: "月度全勤", desc: "整月所有习惯无缺席", pts: "+" + P.fullMonth },
          { ico: "🎯", name: "完成本月目标", desc: "每完成 1 个", pts: "+" + P.goal },
          { ico: "🌱", name: "完成年度目标", desc: "每勾选 1 个", pts: "+" + P.yearGoal },
          { ico: "📋", name: "完成周复盘", desc: "每周", pts: "+" + P.weekReview },
          { ico: "📝", name: "写月总结", desc: "每月", pts: "+" + P.monthSummary },
          { ico: "💳", name: "评价大额支出", desc: "每笔支出一次", pts: "+" + P.financeExpenseReview },
          { ico: "📊", name: "完成财务月度复盘", desc: "每月", pts: "+" + P.financeMonthReview },
          { ico: "🌟", name: "月评分 ≥ 8", desc: "月度评分达标，月结一次", pts: "+" + P.monthScore[8] },
          { ico: "🌟", name: "月评分 ≥ 9", desc: "取较高档，月结一次", pts: "+" + P.monthScore[9] },
          { ico: "⚖️", name: "记录体重", desc: "每天一次（含体脂与三围）", pts: "+" + P.healthWeigh },
          { ico: "💪", name: "记一次训练", desc: "每次训练", pts: "+" + P.healthWorkout },
          { ico: "💪", name: "周训练达标", desc: "每周 " + R.HEALTH.WEEKLY_WORKOUTS + " 次", pts: "+" + P.healthWeek },
          { ico: "🩺", name: "记录体检", desc: "每年最早一次体检，同日多指标算一次", pts: "+" + P.healthCheckup },
          { ico: "📅", name: "按时复检", desc: "距上次体检 ≤ " + R.HEALTH.CHECKUP.cycleDays + " 天", pts: "+" + P.healthCheckupOnTime }
        ];
      }
    },

    methods: {
      formatPointTime(value) {
        if (!value) return "—";
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return value;
        return d.toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).replace(/\//g, "-");
      },
      savePointLogs() { S.save("pointLogs", this.pointLogs); },
      saveShopItems() { S.save("shopItems", this.shopItems); },
      saveRedemptions() { S.save("redemptions", this.redemptions); },

      /* 商品为空时预置默认清单；已存在则补齐字段 + 追加新上架的默认商品（不覆盖用户编辑，
       * 也不补回用户主动删掉的）。shopRetired 是「用户删过的默认商品 id」账本。 */
      ensureDefaultItems() {
        if (!Array.isArray(this.shopItems) || !this.shopItems.length) {
          this.shopItems = JSON.parse(JSON.stringify(P.DEFAULT_ITEMS));
          this.saveShopItems();
          return;
        }
        const r = P.mergeDefaultItems(this.shopItems, this.shopRetired);
        /* 只在真有变化时落库，避免每次进入商城都产生一次写 */
        if (JSON.stringify(r.items) !== JSON.stringify(this.shopItems)) {
          this.shopItems = r.items;
          this.saveShopItems();
        }
      },

      /* ---- 商品增删（上限 R.MAX_SHOP_ITEMS）。纯函数在 points.js，这里只做落库与提示 ---- */
      openAddItem() {
        if (!P.canAddShopItem(this.shopItems)) {
          this.flashErr("最多 " + P.maxShopItems() + " 个奖励，先删掉一个再添加");
          return;
        }
        this.editingId = "__new__";
        this.ef = { emoji: "", name: "", cost: null, cat: "自定义", desc: "" };
      },
      addShopItem() {
        const r = P.addShopItem(this.shopItems, this.ef);
        if (!r.ok) { this.flashErr(r.msg); return; }
        this.shopItems = r.items;
        this.editingId = null;
        this.saveShopItems();
        this.flash(r.msg);
      },
      async removeShopItem(it) {
        if (!(await this.askConfirm("删除奖励 [" + it.name + "]？", "已有的兑换记录会保留，不受影响。", { confirmText: "删除", danger: true }))) return;
        const r = P.removeShopItem(this.shopItems, it.id, this.shopRetired);
        if (!r.item) return;
        this.shopItems = r.items;
        this.shopRetired = r.retired;   // setter 会写回 settings 并落库
        this.editingId = null;
        this.saveShopItems();
        this.flash("已删除：" + r.item.name);
      },
      /* 恢复默认奖励：清空「删过的账本」再补齐一次（默认 10 个全部回来，自定义保留） */
      async restoreDefaultItems() {
        if (!(await this.askConfirm("恢复默认奖励？", "被删掉的默认奖励会全部补回来，你自定义添加的奖励保留。", { confirmText: "恢复", danger: false }))) return;
        this.shopRetired = [];
        const r = P.mergeDefaultItems(this.shopItems, []);
        this.shopItems = r.items;
        this.saveShopItems();
        this.flash(r.added.length ? "已恢复 " + r.added.length + " 个默认奖励" : "默认奖励已齐，无需恢复");
      },

      /* ---- 加分包装（供 life mixin 调用，幂等）；返回本次新增总分 ---- */
      /* 打卡：+1/习惯/天，并检查连续里程碑 */
      awardCheckin(habitId, date) {
        const r = P.earnCheckin(this.pointLogs, habitId, date);
        this.pointLogs = r.logs;
        const streak = E.calcStreak({ habits: this.habits, habitLogs: this.habitLogs });
        const sr = P.streakAwards(this.pointLogs, streak, date);
        this.pointLogs = sr.logs;
        this.savePointLogs();
        return (r.added ? r.added.points : 0) + sr.added.reduce((a, b) => a + b.points, 0);
      },
      /* 任务完成积分（P1②）：调用 Points 纯函数（source+ref 幂等），有新增才更新内存并落库；
       * 返回本次新增分值（0 表示未发）。不得重复保存：一次调用最多 savePointLogs 一次。 */
      awardTaskDone(task, date) {
        const r = P.earnTaskDone(this.pointLogs, task, date);
        if (r.added) { this.pointLogs = r.logs; this.savePointLogs(); }
        return r.added ? r.added.points : 0;
      },
      /* 每周 N 次目标达标奖：内部用 Tasks.weeklyGoalProgress 判周达标，ref 按自然周幂等 */
      awardTaskWeek(task, date) {
        const r = P.earnTaskWeek(this.pointLogs, task, this.taskLogs || {}, date);
        if (r.added) { this.pointLogs = r.logs; this.savePointLogs(); }
        return r.added ? r.added.points : 0;
      },
      awardGoal(g) {
        const r = P.award(this.pointLogs, { source: "goal", points: R.POINTS.goal, ref: "goal@" + this.gYM + "@" + g.id, date: E.today(), note: "完成目标：" + g.text });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      revokeGoalAward(g) {
        const r = P.revokeGoalAward(this.pointLogs, this.gYM, g.id);
        if (r.reversed) { this.pointLogs = r.logs; this.savePointLogs(); }
        return r.reversed;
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
      awardFinanceExpenseReview(t) {
        const r = P.award(this.pointLogs, { source: "financeExpenseReview", points: R.POINTS.financeExpenseReview, ref: "tx@" + t.id, date: E.today(), note: "评价大额支出：" + (t.category || "未分类") });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      awardFinanceMonthReview(ym) {
        const r = P.award(this.pointLogs, { source: "financeMonthReview", points: R.POINTS.financeMonthReview, ref: "finance-review@" + ym, date: E.today(), note: "完成 " + ym + " 财务月度复盘" });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      awardYearGoal(g) {
        const r = P.award(this.pointLogs, { source: "yearGoal", points: R.POINTS.yearGoal, ref: "yg@" + g.id, date: E.today(), note: "完成年度目标：" + g.text });
        this.pointLogs = r.logs; this.savePointLogs();
        return r.added ? r.added.points : 0;
      },
      revokeYearGoalAward(g) {
        const r = P.revokeYearGoalAward(this.pointLogs, g.id);
        if (r.reversed) { this.pointLogs = r.logs; this.savePointLogs(); }
        return r.reversed;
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

      /* 历史积分补算：扫描打卡/连续/目标/周复盘/月总结/年度目标/历史月结算/任务完成，幂等不重发。
       * 任务积分（P1②）：tasks 单次按 status==="done"+completedAt、周期按 taskLogs done 日志；
       * skip/moved 源日不算完成，不回刷 taskSince 之前的旧账。
       * silent=true 时不弹"无需补算"提示（用于首次进入自动补算） */
      rebuildPoints(silent) {
        const store = {
          habits: this.habits, habitLogs: this.habitLogs, goals: this.goals,
          yearGoals: this.yearGoals, weekScores: this.weekScores,
          monthSummaries: this.monthSummaries, financeReviews: this.financeReviews, transactions: this.transactions, pointLogs: this.pointLogs, settings: this.settings,
          tasks: this.tasks, taskLogs: this.taskLogs
        };
        const r = P.rebuild(store, E.today());
        if (r.added.length) { this.pointLogs = r.logs; this.savePointLogs(); }
        if (!silent) {
          if (r.added.length) this.flash("已补算历史积分：新增 " + r.added.length + " 条，共 +" + r.points + " 分");
          else this.flash("没有需要补算的积分");
        }
        return r;
      },

      /* ---- 商品编辑（固定 10 个，只改不增删） ---- */
      startEditItem(it) {
        this.editingId = it.id;
        this.ef = { emoji: it.emoji || "", name: it.name, cost: it.cost, cat: it.cat || "放松", desc: it.desc || "" };
      },
      cancelEdit() { this.editingId = null; },
      saveEditItem() {
        const name = this.ef.name.trim();
        const cost = +this.ef.cost;
        if (!name) { this.flashErr("奖励名称不能为空"); return; }
        if (!cost || cost <= 0) { this.flashErr("积分必须大于 0"); return; }
        this.shopItems = this.shopItems.map((x) =>
          x.id === this.editingId
            ? Object.assign({}, x, { emoji: this.ef.emoji.trim(), name, cost, cat: this.ef.cat || "放松", desc: this.ef.desc.trim() })
            : x
        );
        this.editingId = null;
        this.saveShopItems();
        this.flash("已保存：" + name);
      },

      /* ---- 兑换与撤销（撤销删除该笔流水、积分自动退回） ---- */
      doRedeem(item) {
        const r = P.redeem(this.pointLogs, this.redemptions, item, E.today());
        if (!r.ok) { this.flashErr(r.msg); return; }
        this.pointLogs = r.logs; this.redemptions = r.redemptions;
        this.savePointLogs(); this.saveRedemptions();
        this.flash(r.msg + "（-" + item.cost + " 分）");
      },
      async revokeRedeem(log) {
        if (!(await this.askConfirm("撤销这次兑换？", log.points + " 分将退回余额。", { confirmText: "撤销", danger: true }))) return;
        const r = P.revokeByLogId(this.pointLogs, this.redemptions, log.id);
        this.pointLogs = r.logs; this.redemptions = r.redemptions;
        this.savePointLogs(); this.saveRedemptions();
        this.flash("已撤销兑换，退回 " + r.refunded + " 分");
      }
    },

    mounted() {
      this.ensureDefaultItems();
      this.settleDue();
      // 首次进入积分版（还没有任何"获得"流水）时，按历史记录自动补算一次；幂等，之后不再自动跑
      if (!this.pointLogs.some((l) => l.kind !== "spend")) {
        const r = this.rebuildPoints(true);
        if (r.added.length) this.flash("已根据历史记录补算积分，共 +" + r.points + " 分");
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.shop", ["domain.points", "domain.engine", "data.store"], window.ShopMixin);
})();

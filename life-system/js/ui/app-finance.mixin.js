/* app-finance.mixin.js — 财务页 mixin
 * 归属：记账 / 大额支出价值评价 / 月度财务复盘 / 预算 / Obsidian 同步
 * 依赖：engine.js / store.js；挂到 window.FinanceMixin，由 app.js 以 mixins 引用
 */
(function () {
  "use strict";
  const E = window.Engine, S = window.Store;

  window.FinanceMixin = {
    data() {
      const today = E.today();
      return {
        fYM: E.currentMonthKey(),
        tf: { date: today, type: "out", category: "餐饮", amount: null, note: "" },
        financeTotalInput: { income: null, expense: null, note: "" },
        financeReviewDraft: { score: null, highlights: "", shortcomings: "", nextPlan: "" },
        txReviewId: null,
        txReviewDraft: { verdict: "", score: null, note: "" },
        budgetInput: ""
      };
    },

    computed: {
      finStats() { return E.financeStats({ transactions: this.transactions, financeSummaries: this.financeSummaries }, this.fYM); },
      financeSummary() { return this.financeSummaries[this.fYM] || null; },
      financeReview() { return this.financeReviews[this.fYM] || null; },
      budgetLeft() {
        return E.budgetLeft({ transactions: this.transactions, financeSummaries: this.financeSummaries, budgets: this.budgets }, this.fYM);
      },
      financeInsight() {
        const s = this.finStats;
        if (!s.inc && !s.out) {
          return { tone: "neutral", title: "本月还没有总账数据", text: "先填写本月总收入与总支出，再用大额明细解释资金流。" };
        }
        if (s.bal < 0) {
          return { tone: "danger", title: "本月支出已超过收入", text: "当前缺口 ¥" + Math.abs(s.bal).toFixed(2) + "，建议检查支出分类。" };
        }
        if (this.budgetLeft !== null && this.budgetLeft < 0) {
          return { tone: "warning", title: "本月已超预算", text: "已超出 ¥" + Math.abs(this.budgetLeft).toFixed(2) + "，可以先查看支出分类。" };
        }
        if (this.budgetLeft !== null) {
          return { tone: "positive", title: "本月结余 ¥" + s.bal.toFixed(2), text: (s.hasSummary ? "总账已填写；" : "当前按明细估算；") + "预算还剩 ¥" + this.budgetLeft.toFixed(2) + "。" };
        }
        return { tone: "positive", title: "本月结余 ¥" + s.bal.toFixed(2), text: (s.hasSummary ? "总账已填写；" : "当前按大额明细估算；") + "还没有设置预算。" };
      },
      txList() {
        return this.transactions
          .filter((t) => t.date && t.date.slice(0, 7) === this.fYM)
          .sort((a, b) => (a.date < b.date ? 1 : -1))
          .slice(0, 50);
      },
      outTxList() { return this.txList.filter((t) => t.type === "out"); },
      inTxList() { return this.txList.filter((t) => t.type === "in"); },
      /* 预算使用进度：支出 / 预算 * 100，未设预算返回 0 */
      finBudgetPct() {
        const budget = this.budgets[this.fYM];
        if (!budget || budget <= 0) return 0;
        return Math.min(999, Math.round(this.finStats.out / budget * 100));
      },
      finBudgetOver() { return this.budgetLeft !== null && this.budgetLeft < 0; }
    },

    methods: {
      /* ---- 保存（财务侧数据） ---- */
      saveTxs() { S.save("transactions", this.transactions); S.save("financeSummaries", this.financeSummaries); S.save("financeReviews", this.financeReviews); S.save("budgets", this.budgets); },

      /* ---- 财务 ---- */
      shiftF(d) { this.shiftAnchorMonth(d); },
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
          note: this.tf.note.trim(),
          review_verdict: "",
          review_score: null,
          review_note: "",
          reviewed_at: ""
        });
        this.tf.amount = null; this.tf.note = "";
        this.saveTxs();
        this.flash("已记账");
      },
      loadFinanceTotalInput() {
        const s = this.financeSummary;
        this.financeTotalInput = { income: s ? s.totalIncome : null, expense: s ? s.totalExpense : null, note: s ? (s.note || "") : "" };
        const r = this.financeReview;
        this.financeReviewDraft = { score: r ? r.score : null, highlights: r ? (r.highlights || "") : "", shortcomings: r ? (r.shortcomings || "") : "", nextPlan: r ? (r.nextPlan || "") : "" };
        this.txReviewId = null;
      },
      saveFinanceTotals() {
        const income = Number(this.financeTotalInput.income), expense = Number(this.financeTotalInput.expense);
        if (!Number.isFinite(income) || income < 0 || !Number.isFinite(expense) || expense < 0) {
          this.flashErr("总收入和总支出必须是大于等于 0 的数字"); return;
        }
        this.financeSummaries[this.fYM] = { totalIncome: income, totalExpense: expense, note: String(this.financeTotalInput.note || "").trim() };
        this.saveTxs();
        this.flash("已保存 " + this.fYM + " 总账，结余 ¥" + (income - expense).toFixed(2));
      },
      async removeTx(id) {
        if (!(await this.askConfirm("删除这笔记录？", "删除后这笔收支记录将从本月统计中移除。", { confirmText: "删除", danger: true }))) return;
        this.transactions = this.transactions.filter((t) => t.id !== id);
        this.saveTxs();
        this.flash("已删除记录");
      },
      saveFinanceReview() {
        const r = this.financeReviewDraft || {};
        const has = String(r.highlights || r.shortcomings || r.nextPlan || "").trim();
        if (!has) { this.flashErr("至少填写一项财务复盘内容"); return; }
        const score = r.score === null || r.score === "" ? 0 : Number(r.score);
        if (!Number.isInteger(score) || score < 0 || score > 10) { this.flashErr("复盘评分请输入 0–10 的整数"); return; }
        this.financeReviews[this.fYM] = { score, highlights: String(r.highlights || "").trim(), shortcomings: String(r.shortcomings || "").trim(), nextPlan: String(r.nextPlan || "").trim(), updatedAt: new Date().toISOString() };
        this.saveTxs();
        const awarded = this.awardFinanceMonthReview(this.fYM);
        this.flash(awarded ? "财务复盘已保存，获得 " + awarded + " 分" : "财务复盘已保存");
      },
      setBudget() {
        const v = +this.budgetInput;
        if (v > 0) this.budgets[this.fYM] = v;
        else delete this.budgets[this.fYM];
        this.budgetInput = "";
        this.saveTxs();
        this.flash(v > 0 ? "预算已设置" : "预算已清除");
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.finance", ["domain.engine", "data.store"], window.FinanceMixin);
})();

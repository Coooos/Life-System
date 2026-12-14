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
      reviewedOutCount() { return this.txList.filter((t) => t.type === "out" && t.review_verdict).length; },
      financeReviewStats() {
        const out = this.txList.filter((t) => t.type === "out");
        const reviewed = out.filter((t) => t.review_verdict);
        const scores = reviewed.map((t) => +t.review_score).filter((n) => Number.isFinite(n) && n > 0);
        return { total: out.length, reviewed: reviewed.length, rate: out.length ? Math.round(reviewed.length / out.length * 100) : 0, avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
      },
      /* 分类占比按金额降序，最大的一类排最前 */
      outCatRows() { return E.sortCatEntries(this.finStats.cats); },
      inCatRows() { return E.sortCatEntries(this.finStats.incCats); },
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
      openTxReview(t) {
        this.txReviewId = t.id;
        this.txReviewDraft = { verdict: t.review_verdict || "", score: t.review_score || null, note: t.review_note || "" };
      },
      cancelTxReview() { this.txReviewId = null; },
      saveTxReview(t) {
        const verdict = String(this.txReviewDraft.verdict || "");
        const score = Number(this.txReviewDraft.score);
        if (!["worth", "mixed", "not_worth", "defer"].includes(verdict)) { this.flashErr("请选择这笔支出的价值判断"); return; }
        if (!Number.isInteger(score) || score < 1 || score > 5) { this.flashErr("请给这笔支出打 1–5 分"); return; }
        t.review_verdict = verdict;
        t.review_score = score;
        t.review_note = String(this.txReviewDraft.note || "").trim();
        t.reviewed_at = new Date().toISOString();
        this.saveTxs();
        const awarded = this.awardFinanceExpenseReview(t);
        this.txReviewId = null;
        this.flash(awarded ? "评价已保存，获得 " + awarded + " 分" : "评价已保存");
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
      downloadFinanceReviewTemplate() {
        const esc = (v) => String(v == null ? "" : v).replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
        const out = this.outTxList;
        const r = this.financeReview || {};
        const lines = ["# " + this.fYM + " 财务复盘（AI 修正模板）", "", "## 本月总账", "- 总收入：¥" + this.finStats.inc.toFixed(2), "- 总支出：¥" + this.finStats.out.toFixed(2), "- 结余：¥" + this.finStats.bal.toFixed(2), "", "## 大额支出价值评价", "| 日期 | 分类 | 金额 | 判断 | 评分 | 原因 |", "| --- | --- | ---: | --- | ---: | --- |"];
        if (!out.length) lines.push("| 暂无 |  |  |  |  |  |");
        out.forEach((t) => lines.push("| " + t.date + " | " + esc(t.category) + " | ¥" + (+t.amount || 0).toFixed(2) + " | " + (t.review_verdict || "未评价") + " | " + (t.review_score || "") + " | " + esc(t.review_note || t.note) + " |"));
        lines.push("", "## 本月复盘", "- 自评分：" + (r.score ? r.score + " / 10" : "未评分"), "- 值得保留：" + esc(r.highlights || "未填写"), "- 需要修正：" + esc(r.shortcomings || "未填写"), "- 下月消费规则：" + esc(r.nextPlan || "未填写"), "", "## 请 AI 输出", "1. 判断每笔大额支出的价值是否合理，并指出依据。", "2. 总结 3 个值得保留、3 个需要修正的消费决策。", "3. 给出下月 3 条具体可执行的消费规则。", "4. 区分事实、推断和建议，不为了省钱牺牲健康与长期价值。", "");
        this.downloadMd(lines.join("\n"), this.fYM + "财务复盘-AI模板.md");
        this.flash("已下载财务复盘 AI 模板");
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

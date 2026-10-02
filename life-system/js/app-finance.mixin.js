/* app-finance.mixin.js — 财务页 mixin（从 app.js 拆出，逻辑逐字未改）
 * 归属：记账 / 预算 / Obsidian 同步 的状态、计算与方法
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
        budgetInput: "",
        syncState: null,   // {ok, msg}
        syncBusy: false,
        syncLastAt: null
      };
    },

    computed: {
      finStats() { return E.financeStats({ transactions: this.transactions }, this.fYM); },
      /* 分类占比按金额降序，最大的一类排最前 */
      outCatRows() { return E.sortCatEntries(this.finStats.cats); },
      inCatRows() { return E.sortCatEntries(this.finStats.incCats); },
      budgetLeft() {
        return E.budgetLeft({ transactions: this.transactions, budgets: this.budgets }, this.fYM);
      },
      syncTarget() {
        return (this.obsDir || "月度记录").replace(/[\\/]$/, "") + "/" + this.fYM + "月度收支.md";
      },
      financeInsight() {
        const s = this.finStats;
        if (!s.inc && !s.out) {
          return { tone: "neutral", title: "本月还没有足够数据", text: "先记录一笔收入或大额支出，月底再看结余和预算。" };
        }
        if (s.bal < 0) {
          return { tone: "danger", title: "本月支出已超过收入", text: "当前缺口 ¥" + Math.abs(s.bal).toFixed(2) + "，建议检查支出分类。" };
        }
        if (this.budgetLeft !== null && this.budgetLeft < 0) {
          return { tone: "warning", title: "本月已超预算", text: "已超出 ¥" + Math.abs(this.budgetLeft).toFixed(2) + "，可以先查看支出分类。" };
        }
        if (this.budgetLeft !== null) {
          return { tone: "positive", title: "本月结余 ¥" + s.bal.toFixed(2), text: "预算还剩 ¥" + this.budgetLeft.toFixed(2) + "，继续保持当前节奏。" };
        }
        return { tone: "positive", title: "本月结余 ¥" + s.bal.toFixed(2), text: "还没有设置预算；如果需要控制支出，可以在下方设置本月预算。" };
      },
      txList() {
        return this.transactions
          .filter((t) => t.date && t.date.slice(0, 7) === this.fYM)
          .sort((a, b) => (a.date < b.date ? 1 : -1))
          .slice(0, 50);
      }
    },

    methods: {
      /* ---- 保存（财务侧数据） ---- */
      saveTxs() { S.save("transactions", this.transactions); S.save("budgets", this.budgets); },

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
      async removeTx(id) {
        if (!(await this.askConfirm("删除这笔记录？", "删除后这笔收支记录将从本月统计中移除。", { confirmText: "删除", danger: true }))) return;
        this.transactions = this.transactions.filter((t) => t.id !== id);
        this.saveTxs();
        this.flash("已删除记录");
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
          if (data.ok) this.syncLastAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } catch (e) {
          if (window.Logger) Logger.error("Obsidian 同步异常:", e.message);
          this.syncState = { ok: false, msg: "无法连接本地服务：" + e.message };
        }
        this.syncBusy = false;
      }
    }
  };
})();

/* report.js — 月度复盘报告生成器（纯函数，可 node 单测）
 * 输入：store 形状对象（habits/habitLogs/goals/yearGoals/weekScores/weekSummaries/
 *       monthSummaries/funEvents/transactions/financeReviews/budgets/settings/tasks/taskLogs）+ ym
 * 输出：Markdown 月度报告（五块事实 + 评判指令模板），供用户上传豆包让 AI 评判
 * 依赖：engine.js / rules-config.js / tasks.js（P1② 任务汇总）
 */
(function (global) {
  "use strict";
  const E = global.Engine, R = global.RULES;
  /* 任务汇总依赖 Tasks（浏览器 tasks.js 先加载；node 测试 require 兜底） */
  const Tasks = global.Tasks || (typeof require === "function" ? require("./tasks.js") : null);

  const Report = {
    /* 当月各周复盘（按 ISO 周去重，取有评分或原文的周） */
    monthWeeks(store, ym) {
      const p = E.parseMonth(ym); if (!p) return [];
      const days = E.daysInMonth(p.y, p.m);
      const seen = {}, out = [];
      for (let d = 1; d <= days; d++) {
        const wk = E.isoWeekKey(p.y, p.m, d);
        if (seen[wk]) continue;
        seen[wk] = 1;
        const sm = (store.weekSummaries || {})[wk];
        const has = sm && (sm.highlights || sm.shortcomings || sm.nextPlan);
        if (has || (store.weekScores || {})[wk]) {
          out.push({ wk, score: E.weekAvgScore(store, wk), highlights: sm ? sm.highlights : "", shortcomings: sm ? sm.shortcomings : "", nextPlan: sm ? sm.nextPlan : "" });
        }
      }
      return out;
    },

    /* 生成月度复盘报告（Markdown）；非法 ym 返回 null */
    build(store, ym) {
      const p = E.parseMonth(ym); if (!p || p.m < 1 || p.m > 12) return null;
      const w = (store.settings && store.settings.weights) ? store.settings.weights : R.WEIGHTS;
      const L = [];
      const push = (s) => L.push(s);

      const score = E.monthScore(store, ym);
      const a = E.monthWeekAvg(store, ym);
      const g = E.goalScore(store, ym);
      const h = E.habitScore(store, ym);
      const prevYM = E.shiftMonth(ym, -1);
      const prevScore = E.monthScore(store, prevYM);
      const fin = E.financeStats(store, ym);
      const bud = E.budgetLeft(store, ym);
      const txs = (store.transactions || []).filter((t) => t.date && t.date.slice(0, 7) === ym && t.type === "out");
      const reviewed = txs.filter((t) => t.review_verdict);
      const fr = (store.financeReviews || {})[ym] || {};
      const goals = (store.goals || {})[ym] || [];
      const funs = (store.funEvents || []).filter((e) => e.date && e.date.slice(0, 7) === ym);
      const yearGoals = store.yearGoals || [];
      const habits = (store.habits || []).filter((x) => x.active);

      push("# " + ym + " 月度复盘报告（供 AI 评判）");
      push("");
      push("## 一、评分口径（读懂数字用）");
      push("- 月评分 = 周评分平均×" + w.week + "% + 目标完成度×" + w.goal + "% + 习惯强度×" + w.habit + "%（满分 10）");
      push("- 习惯强度分：指数衰减口径（全勤的每日习惯约 1 个月到 80%），漏一天只小幅下滑、不会清零；")
      push("  排程支持每天 / 每 N 天一次 / 每周 N 次，不该做的日子既不扣强度分也不进打卡率分母");
      push("- 打卡三态：✓=完成，×=主动未完成，空白=未打卡");
      push("- 财务只记录收入与大额消费，日常零散支出不记");
      push("");
      push("## 二、本月事实");
      push("- 月评分：**" + score.toFixed(1) + " / 10**" + (a !== null ? "（周评分平均 " + a.toFixed(1) + "，目标完成度 " + g.toFixed(1) + "，习惯强度 " + h.toFixed(1) + "）" : "（本月还没有周评分，评分仅来自目标/习惯或为 0）"));
      /* 整数百分比用未舍入原始率一次性 toFixed(0)：monthHabitRate 已 r1 到 1 位小数，
       * 再 toFixed(0) 会二次进位（如 64.47→64.5→65，与数据分析页单次四舍五入的 64 不一致）。 */
      push("- 打卡完成率：**" + E.monthHabitRateRaw(store, ym).toFixed(0) + "%**" + (habits.length ? "（习惯：" + habits.map((x) => x.name).join("、") + "）" : "（还没有启用习惯）"));
      push("- 本月目标：" + (goals.length ? goals.map((gg) => {
        const pct = Math.round(E.goalProgress(gg) * 100);
        return (pct >= 100 ? "✓" : "○") + gg.text + "（进度 " + pct + "%）";
      }).join("；") : "未设定"));
      push("- 生活趣事：" + (funs.length ? funs.slice(0, 5).map((f) => f.date + " " + f.content).join("；") : "无"));
      push("- 财务：总收入 ¥" + fin.inc.toFixed(2) + "，总支出 ¥" + fin.out.toFixed(2) + "，结余 ¥" + fin.bal.toFixed(2) + (fin.hasSummary ? "（总账）" : "（按大笔明细估算）") + (bud !== null ? "，预算剩余 ¥" + bud.toFixed(2) : "，未设预算"));
      push("- 大额支出价值评价：已评价 " + reviewed.length + "/" + txs.length + " 笔" + (reviewed.length ? "，平均 " + (reviewed.reduce((a, t) => a + (+t.review_score || 0), 0) / reviewed.length).toFixed(1) + "/5" : ""));

      /* P1② 本月任务汇总（统一口径）：单次按完成态、周期按 taskLogs；skip/moved 绝不计入完成 */
      const taskSum = Tasks.taskCompletionSummary(
        store.tasks, store.taskLogs,
        ym + "-01", ym + "-" + String(E.daysInMonth(p.y, p.m)).padStart(2, "0"), E.today()
      );
      const tc = taskSum.counts;
      const taskOnce = taskSum.done.filter((x) => !x.recurring).length;
      const taskRec = taskSum.done.length - taskOnce;
      push("- 本月任务：已完成 " + tc.done + " 次（单次 " + taskOnce + " · 周期 " + taskRec + "）；跳过 " + tc.skipped + "；改期 " + tc.moved + "；错过 " + tc.missed);
      if (taskSum.done.length) {
        const titleCount = {};
        taskSum.done.forEach((x) => { const k = x.title || "未命名任务"; titleCount[k] = (titleCount[k] || 0) + 1; });
        const names = Object.keys(titleCount);
        const titles = names.slice(0, 8).map((name) => name + (titleCount[name] > 1 ? "×" + titleCount[name] : ""));
        let titleLine = "  - 完成任务：" + titles.join("、") + (names.length > 8 ? " 等" : "");
        if (titleLine.length > 80) titleLine = titleLine.slice(0, 79) + "…";
        push(titleLine);
      }
      push("");

      const weeks = Report.monthWeeks(store, ym);
      if (weeks.length) {
        push("## 三、周复盘原文");
        weeks.forEach((ww) => {
          push("### " + ww.wk + (ww.score !== null ? "（自动得分 ★" + (ww.score / 2).toFixed(1) + "/5）" : ""));
          if (ww.highlights) push("- 亮点：" + ww.highlights);
          if (ww.shortcomings) push("- 不足：" + ww.shortcomings);
          if (ww.nextPlan) push("- 下周计划：" + ww.nextPlan);
        });
        push("");
      }

      push("## 四、年度目标进展");
      if (yearGoals.length) {
        yearGoals.forEach((yg) => push("- " + (yg.done ? "✓" : "○") + " " + yg.text));
        push("- 进度：" + yearGoals.filter((yg) => yg.done).length + "/" + yearGoals.length);
      } else push("未设定年度目标");
      push("");

      push("## 五、与上月对比");
      const diff = prevScore - score;
      push("- 上月（" + prevYM + "）月评分：**" + prevScore.toFixed(1) + "** / 10" + (diff > 0 ? "（较本月高 " + diff.toFixed(1) + "）" : diff < 0 ? "（较本月低 " + Math.abs(diff).toFixed(1) + "）" : "（与本月持平）"));

      const ms = (store.monthSummaries || {})[ym];
      if (ms && (ms.highlights || ms.shortcomings || ms.nextPlan)) {
        push("");
        push("## 六、我自己的月度总结");
        if (ms.highlights) push("- 亮点：" + ms.highlights);
        if (ms.shortcomings) push("- 不足：" + ms.shortcomings);
        if (ms.nextPlan) push("- 下月计划：" + ms.nextPlan);
      }
      if (fr.highlights || fr.shortcomings || fr.nextPlan) {
        push("");
        push("## 七、财务月度复盘");
        push("- 财务自评分：" + (fr.score ? fr.score + " / 10" : "未评分"));
        if (fr.highlights) push("- 值得保留：" + fr.highlights);
        if (fr.shortcomings) push("- 需要修正：" + fr.shortcomings);
        if (fr.nextPlan) push("- 下月消费规则：" + fr.nextPlan);
      }
      push("");
      push("## 八、请 AI 按以下格式评判（直接输出即可）");
      push("1. 本月表现评价（1-2 句：做得好的和需要注意的）");
      push("2. 与上月对比分析（趋势是否健康、可能原因）");
      push("3. 年度目标进展评估（是否在正轨、哪些需要调整）");
      push("4. 下月 3 条方向建议（具体可执行，结合目标与财务情况）");
      push("5. 针对大额支出评价，指出 3 个最值得保留和 3 个最需要修正的消费决策，并给出下月 3 条消费规则");
      return L.join("\n");
    }
  };

  global.Report = Report;
  // node 端（单测）复用
  if (typeof module !== "undefined" && module.exports) module.exports = Report;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.report", ["domain.engine", "core.rules", "domain.tasks"], Report);
})(typeof window !== "undefined" ? window : global);

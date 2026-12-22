/* server-sync.js — Obsidian 月度收支同步的纯函数层（从 server.js 抽出，可单测）
 * 职责：把当月流水渲染成 Markdown「生活系统同步」小节，并安全地整段替换进目标文件文本
 * 依赖：无（纯函数，不碰 IO / http）
 */
"use strict";

/* 安全策略（只记大额模式）
 * 1) 不改正文任何数字：收入合计 / 支出合计 / 结余 / 储蓄率一律由用户月底自行总结
 *    （日常零散支出不记录，系统里的支出只是大额，自动填合计会误导）
 * 2) 只在文末维护「生活系统同步」小节，列出当月收入明细 + 大额消费明细，作为复盘素材
 * 3) 每次整段替换该小节；手写内容、frontmatter 与其他小节绝不触碰，写文件前另有备份
 */
function escCell(s) {
  /* 同时吃掉 CRLF / LF / 孤立 CR（旧正则 \r?\n 漏孤立 \r，会在表格单元格里残留换行） */
  return String(s == null ? "" : s).replace(/\|/g, "/").replace(/[\r\n]+/g, " ").trim();
}

function fmtNum(v) { return String(Math.round(v * 100) / 100); }

function detailTable(rows) {
  const head = "| 日期 | 分类 | 金额（元） | 备注 |\n| --- | --- | ---: | --- |";
  if (!rows.length) return head + "\n| _本月无记录_ |  |  |  |";
  const body = rows.map((t) =>
    "| " + escCell(t.date) + " | " + escCell(t.category) + " | " + fmtNum(t.amount) + " | " + escCell(t.note) + " |"
  ).join("\n");
  const subtotal = Math.round(rows.reduce((a, t) => a + (+t.amount || 0), 0) * 100) / 100;
  return head + "\n" + body + "\n| **小计** |  | **" + fmtNum(subtotal) + "** |  |";
}

function reviewLabel(v) {
  return ({ worth: "值得", mixed: "部分值得", not_worth: "不值得", defer: "暂缓判断" })[v] || "未评价";
}

function financeReviewBlock(rows, review) {
  const reviewed = rows.filter((t) => t.type === "out" && t.review_verdict);
  const lines = ["**大额支出价值评价**（已评价 " + reviewed.length + " / " + rows.filter((t) => t.type === "out").length + " 笔）", "", "| 日期 | 分类 | 金额（元） | 判断 | 评分 | 复盘备注 |", "| --- | --- | ---: | --- | ---: | --- |"];
  if (!reviewed.length) lines.push("| _暂无评价_ |  |  |  |  |  |");
  else reviewed.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach((t) => {
    /* 评分 0 是合法值，旧写法 (+score || "") 会把 0 吞成空串 */
    const scoreNum = Number(t.review_score);
    const scoreCell = Number.isFinite(scoreNum) ? scoreNum : "";
    lines.push("| " + escCell(t.date) + " | " + escCell(t.category) + " | " + fmtNum(t.amount) + " | " + reviewLabel(t.review_verdict) + " | " + scoreCell + " | " + escCell(t.review_note) + " |");
  });
  const r = review || {};
  lines.push("", "**本月财务复盘**", "", "- 财务自评分：" + (r.score ? r.score + " / 10" : "未评分"), "- 值得保留：" + escCell(r.highlights || "未填写"), "- 需要修正：" + escCell(r.shortcomings || "未填写"), "- 下月消费规则：" + escCell(r.nextPlan || "未填写"), "", "> AI 任务：根据以上大额支出评价和本月总账，指出 3 个最值得保留的消费决策、3 个最需要修正的消费决策，并给出下月 3 条具体可执行的消费规则。请区分事实、推断和建议，不要鼓励为了省钱而牺牲健康与长期价值。", "");
  return lines.join("\n");
}

/**
 * 更新月度收支 md 文本：返回 { text, changed }
 * @param {string} text   原文件全文
 * @param {string} ym     "YYYY-MM"
 * @param {object} payload { transactions: [{date,type,category,amount,note}], financeSummary?: {totalIncome,totalExpense,note}, financeReview?: object }
 */
function updateMd(text, ym, payload) {
  const inc = [], out = [];
  /* 错误类型（对象/字符串）按空流水处理，避免 for...of 抛 TypeError 让接口 500 */
  const txs = Array.isArray(payload.transactions) ? payload.transactions : [];
  for (const t of txs) {
    /* 数组里混进 null / 原始类型时旧代码直接 t.date 抛 TypeError → 接口 500；跳过即可 */
    if (!t || typeof t !== "object" || !t.date || !String(t.date).startsWith(ym)) continue;
    // 老数据收入分类写死为「收入」，统一归入「其他」（与前端 engine 口径一致）
    const row = {
      date: String(t.date),
      type: t.type,
      review_verdict: t.review_verdict || "",
      review_score: t.review_score,
      review_note: t.review_note || "",
      category: t.type === "in"
        ? (t.category && t.category !== "收入" ? t.category : "其他")
        : (t.category || "其他"),
      amount: Math.round((+t.amount || 0) * 100) / 100,
      note: t.note || ""
    };
    (t.type === "in" ? inc : out).push(row);
  }
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  inc.sort(byDate);
  out.sort(byDate);

  const summary = payload.financeSummary;
  const totalLine = summary && Number.isFinite(Number(summary.totalIncome)) && Number.isFinite(Number(summary.totalExpense))
    ? "**本月总账**：收入 ¥" + Number(summary.totalIncome).toFixed(2) + " · 支出 ¥" + Number(summary.totalExpense).toFixed(2) + " · 结余 ¥" + (Number(summary.totalIncome) - Number(summary.totalExpense)).toFixed(2) + (summary.note ? " · " + String(summary.note).replace(/[\r\n]+/g, " ") : "") + "\n\n"
    : "";
  const syncBlock =
    "## 八、生活系统同步（自动生成）\n\n" +
    "> 由「生活系统」同步生成，时间：" + new Date().toLocaleString("zh-CN") + "\n" +
    "> 总账记录本月真实总收入与总支出；明细仅含大额收入/支出，日常零散小额不逐笔记录。\n\n" + totalLine +
    "**收入明细**（共 " + inc.length + " 笔）\n\n" + detailTable(inc) + "\n\n" +
    "**大额消费明细**（共 " + out.length + " 笔）\n\n" + detailTable(out) + "\n";
  const reviewBlock = financeReviewBlock([...inc, ...out], payload.financeReview);
  const syncText = syncBlock + "\n" + reviewBlock + "\n";

  const lines = text.split("\n");
  const changed = ["收入 " + inc.length + " 笔", "大额消费 " + out.length + " 笔"];
  // 兼容旧小节标题「生活系统流水汇总」，命中后整段替换为新版「生活系统同步」
  /* 只认「标题行」里的小节名：正文段落 / 表格里偶然出现「生活系统同步」字样不能被当成同步小节，
   * 否则向上找标题、向下到下一个 ## 会把用户手写的整节内容替换掉（数据丢失）。 */
  const syncIdx = lines.findIndex((l) => /^#{2,3}\s.*生活系统(流水汇总|同步)/.test(l));
  if (syncIdx >= 0) {
    // 替换旧小节：从该行向上找 ## 标题，向下到下一个 ## 或末尾
    let start = syncIdx;
    while (start > 0 && !/^#{2,3}\s/.test(lines[start])) start--;
    let end = lines.length;
    for (let i = syncIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { end = i; break; }
    }
    lines.splice(start, end - start, syncText);
    changed.push("已更新「生活系统同步」小节");
  } else {
    lines.push("\n---\n\n" + syncText);
    changed.push("已追加「生活系统同步」小节");
  }

  return { text: lines.join("\n"), changed };
}

module.exports = { updateMd, detailTable, financeReviewBlock, escCell, fmtNum };

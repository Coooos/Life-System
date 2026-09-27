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
  return String(s == null ? "" : s).replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
}

function fmtNum(v) { return String(Math.round(v * 100) / 100); }

function detailTable(rows) {
  const head = "| 日期 | 分类 | 金额（元） | 备注 |\n| --- | --- | ---: | --- |";
  if (!rows.length) return head + "\n| _本月无记录_ |  |  |  |";
  const body = rows.map((t) =>
    "| " + t.date + " | " + escCell(t.category) + " | " + fmtNum(t.amount) + " | " + escCell(t.note) + " |"
  ).join("\n");
  const subtotal = Math.round(rows.reduce((a, t) => a + (+t.amount || 0), 0) * 100) / 100;
  return head + "\n" + body + "\n| **小计** |  | **" + fmtNum(subtotal) + "** |  |";
}

/**
 * 更新月度收支 md 文本：返回 { text, changed }
 * @param {string} text   原文件全文
 * @param {string} ym     "YYYY-MM"
 * @param {object} payload { transactions: [{date,type,category,amount,note}] }
 */
function updateMd(text, ym, payload) {
  const inc = [], out = [];
  for (const t of payload.transactions || []) {
    if (!t.date || !String(t.date).startsWith(ym)) continue;
    // 老数据收入分类写死为「收入」，统一归入「其他」（与前端 engine 口径一致）
    const row = {
      date: String(t.date),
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

  const syncBlock =
    "## 八、生活系统同步（自动生成）\n\n" +
    "> 由「生活系统」同步生成，时间：" + new Date().toLocaleString("zh-CN") + "\n" +
    "> 仅含已记录的收入与大额消费；日常零散支出不记录，月度真实收支、结余请自行总结。\n\n" +
    "**收入明细**（共 " + inc.length + " 笔）\n\n" + detailTable(inc) + "\n\n" +
    "**大额消费明细**（共 " + out.length + " 笔）\n\n" + detailTable(out) + "\n";

  const lines = text.split("\n");
  const changed = ["收入 " + inc.length + " 笔", "大额消费 " + out.length + " 笔"];
  // 兼容旧小节标题「生活系统流水汇总」，命中后整段替换为新版「生活系统同步」
  const syncIdx = lines.findIndex((l) => /生活系统(流水汇总|同步)/.test(l));
  if (syncIdx >= 0) {
    // 替换旧小节：从该行向上找 ## 标题，向下到下一个 ## 或末尾
    let start = syncIdx;
    while (start > 0 && !/^#{2,3}\s/.test(lines[start])) start--;
    let end = lines.length;
    for (let i = syncIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { end = i; break; }
    }
    lines.splice(start, end - start, syncBlock);
    changed.push("已更新「生活系统同步」小节");
  } else {
    lines.push("\n---\n\n" + syncBlock);
    changed.push("已追加「生活系统同步」小节");
  }

  return { text: lines.join("\n"), changed };
}

module.exports = { updateMd, detailTable, escCell, fmtNum };

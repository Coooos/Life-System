/* server-sync.test.js — Obsidian 同步纯函数单元测试（node 直跑，零依赖）
 * 运行：node server-sync.test.js
 * 覆盖：updateMd 的小节追加/替换、跨月过滤、旧格式兼容、正文保护、转义、小计
 */
"use strict";
const { updateMd } = require("../server-sync.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---- 1. 空流水：追加小节 + 本月无记录 ---- */
const t1 = updateMd("## 一、收入合计\n\n## 二、支出合计\n", "2026-09", { transactions: [] });
ok(t1.changed.includes("已追加「生活系统同步」小节"), "空流水追加小节", t1.changed);
ok(t1.text.includes("**收入明细**（共 0 笔）") && t1.text.includes("_本月无记录_"), "空流水显示无记录");
ok(t1.text.includes("## 一、收入合计"), "追加不破坏原有正文");

/* ---- 2. 收入+支出明细：行与小计 ---- */
const tx = [
  { date: "2026-09-05", type: "in", category: "工资", amount: 8000, note: "9月工资" },
  { date: "2026-09-02", type: "out", category: "餐饮", amount: 45.5, note: "聚餐" },
  { date: "2026-09-08", type: "out", category: "旅行", amount: 1234.567, note: "车票" }
];
const t2 = updateMd("## 一、收入合计\n", "2026-09", { transactions: tx });
ok(t2.text.includes("**收入明细**（共 1 笔）"), "收入 1 笔");
ok(t2.text.includes("**大额消费明细**（共 2 笔）"), "支出 2 笔");
ok(t2.text.includes("| 2026-09-05 | 工资 | 8000 | 9月工资 |"), "收入行内容");
ok(t2.text.includes("| 2026-09-08 | 旅行 | 1234.57 | 车票 |"), "金额四舍五入到 2 位");
ok(t2.text.includes("| **小计** |  | **1280.07** |  |"), "支出小计 45.5+1234.57=1280.07", t2.text.match(/\*\*小计\*\*[^\n]*/));
const t2Ledger = updateMd("## 一、收入合计\n", "2026-09", { transactions: tx, financeSummary: { totalIncome: 10000, totalExpense: 6200, note: "含小额抵消" } });
ok(t2Ledger.text.includes("**本月总账**：收入 ¥10000.00 · 支出 ¥6200.00 · 结余 ¥3800.00 · 含小额抵消"), "同步包含总账结论");
const t2Review = updateMd("## 一、收入合计\n", "2026-09", { transactions: [{ date: "2026-09-08", type: "out", category: "旅行", amount: 1234, note: "车票", review_verdict: "worth", review_score: 5, review_note: "节省时间" }], financeReview: { score: 8, highlights: "旅行带来恢复", shortcomings: "冲动购物", nextPlan: "大额支出隔夜再买" } });
ok(t2Review.text.includes("大额支出价值评价") && t2Review.text.includes("值得") && t2Review.text.includes("节省时间"), "同步包含逐笔大额支出评价");
ok(t2Review.text.includes("本月财务复盘") && t2Review.text.includes("大额支出隔夜再买") && t2Review.text.includes("AI 任务"), "同步包含财务复盘与 AI 提示");

/* ---- 3. 跨月过滤 ---- */
const t3 = updateMd("## 一\n", "2026-09", {
  transactions: [
    { date: "2026-08-30", type: "out", category: "其他", amount: 999, note: "上月" },
    { date: "2026-09-01", type: "in", category: "奖金", amount: 100, note: "本月" }
  ]
});
ok(t3.text.includes("**收入明细**（共 1 笔）"), "跨月过滤：8月流水不进入 9 月小节", t3.text.match(/收入明细\*\*（共 \d+ 笔）/));

/* ---- 4. 老数据「收入」分类归入「其他」 ---- */
const t4 = updateMd("## 一\n", "2026-09", {
  transactions: [{ date: "2026-09-01", type: "in", category: "收入", amount: 500, note: "老数据" }]
});
ok(t4.text.includes("| 2026-09-01 | 其他 | 500 | 老数据 |"), "老数据收入分类→其他", t4.text.match(/\| 2026-09-01 \| [^|]+ \|/));

/* ---- 5. 旧标题「生活系统流水汇总」整段替换为新版 ---- */
const oldDoc = "## 一、收入合计\n正文内容\n\n## 七、生活系统流水汇总\n| 旧行 | 数据 |\n\n## 九、其他小节\n保留内容\n";
const t5 = updateMd(oldDoc, "2026-09", {
  transactions: [{ date: "2026-09-01", type: "out", category: "餐饮", amount: 10, note: "a" }]
});
ok(!t5.text.includes("生活系统流水汇总"), "旧标题消失");
ok(t5.text.includes("## 八、生活系统同步（自动生成）"), "替换为新标题");
ok(t5.text.includes("## 九、其他小节\n保留内容"), "旧小节下方的小节不受影响");
ok(t5.text.includes("正文内容"), "旧小节上方的正文不受影响");
ok(t5.changed.includes("已更新「生活系统同步」小节"), "标记为更新而非追加", t5.changed);

/* ---- 6. 已有新版小节：整段替换，不重复追加 ---- */
const doc2 = "## 一\n\n## 八、生活系统同步（自动生成）\n旧同步内容\n\n## 九\n";
const t6 = updateMd(doc2, "2026-09", {
  transactions: [{ date: "2026-09-03", type: "in", category: "工资", amount: 7000, note: "n" }]
});
const countSync = (t6.text.match(/## 八、生活系统同步/g) || []).length;
ok(countSync === 1, "新版小节整段替换（只有 1 个）", countSync);
ok(!t6.text.includes("旧同步内容"), "旧小节内容被替换");
ok(t6.text.includes("| 2026-09-03 | 工资 | 7000 | n |"), "新内容写入");

/* ---- 7. 正文数字保护：合计行不被改动 ---- */
const doc3 = "## 一、收入合计\n\n| 项目 | 金额 |\n| 工资 | 10000 |\n| **合计** | **10000** |\n\n## 八、生活系统同步（自动生成）\n旧\n";
const t7 = updateMd(doc3, "2026-09", { transactions: [] });
ok(t7.text.includes("| **合计** | **10000** |"), "正文合计数字不被改动", t7.text.match(/\*\*合计\*\*/));

/* ---- 8. 备注转义：| 与换行 ---- */
const t8 = updateMd("## 一\n", "2026-09", {
  transactions: [{ date: "2026-09-01", type: "out", category: "其他", amount: 1, note: "含|竖线\n换行" }]
});
ok(t8.text.includes("| 含/竖线 换行 |"), "备注转义 | 为 /、换行为空格", t8.text.match(/含[^\n]*/));

/* ---- 9. 非法月份直接追加（不炸） ---- */
const t9 = updateMd("## 一\n", "bad", { transactions: [{ date: "2026-09-01", type: "in", category: "工资", amount: 1, note: "" }] });
ok(t9.text.includes("**收入明细**（共 0 笔）"), "月份不匹配的流水被过滤，不抛错");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

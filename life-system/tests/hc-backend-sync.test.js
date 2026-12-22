/* hc-backend-sync.test.js — 后端/数据域体检：Obsidian 同步纯函数回归
 * 运行：node tests/hc-backend-sync.test.js
 * 覆盖：
 *  1. 小节定位只认标题行：正文里偶然出现「生活系统同步」不得触发整节替换（防手写内容被销毁）；
 *  2. transactions 传非数组（对象/字符串）不抛 TypeError，按空流水处理；
 *  3. 日期单元格里的 | 被转义，不破坏 Markdown 表格。
 */
"use strict";
const { updateMd } = require("../server-sync.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 1. 正文提及关键词但不是标题 → 不能替换原有小节，只能在文末追加 */
{
  const doc = [
    "## 一、收入合计",
    "",
    "这里是手写正文，提到生活系统同步但它不是标题，必须保留。",
    "",
    "## 二、支出合计",
    "",
    "手写支出小节内容。",
    ""
  ].join("\n");
  const r = updateMd(doc, "2026-09", { transactions: [] });
  ok(r.text.includes("这里是手写正文，提到生活系统同步但它不是标题，必须保留。"), "正文提及关键词被保留", r.text);
  ok(r.text.includes("## 二、支出合计") && r.text.includes("手写支出小节内容。"), "后续手写小节未被吞掉");
  ok(r.text.includes("## 八、生活系统同步（自动生成）"), "文末正常追加同步小节");
  ok(r.changed.some((c) => /追加/.test(c)), "标记为追加而非更新", r.changed);
  /* 关键：不能把「## 一、收入合计」整段替换掉 */
  ok(r.text.includes("## 一、收入合计"), "第一个手写标题仍在");
}

/* 1b. 真正的同步标题（含旧标题）仍被整段替换，不重复追加 */
{
  const doc = "## 一、收入合计\n\n正文\n\n## 七、生活系统流水汇总\n旧同步内容\n\n## 九、其他\n保留\n";
  const r = updateMd(doc, "2026-09", { transactions: [] });
  ok(!r.text.includes("旧同步内容"), "旧同步小节被替换");
  ok((r.text.match(/## 八、生活系统同步/g) || []).length === 1, "新同步小节只有一个");
  ok(r.text.includes("## 九、其他") && r.text.includes("保留"), "后续小节保留");
}

/* 2. 畸形 transactions 不炸 */
{
  let threw = false;
  let r;
  try { r = updateMd("## 一\n", "2026-09", { transactions: { "2026-09": [] } }); }
  catch (e) { threw = true; }
  ok(!threw && r && r.text.includes("本月无记录"), "transactions 为对象时按空流水处理不抛错");

  threw = false;
  try { r = updateMd("## 一\n", "2026-09", { transactions: "not-an-array" }); }
  catch (e) { threw = true; }
  ok(!threw && r.text.includes("本月无记录"), "transactions 为字符串时不抛错");
}

/* 3. 日期中的竖线被转义 */
{
  const r = updateMd("## 一\n", "2026-09", {
    transactions: [{ date: "2026-09-01|x", type: "in", category: "工资", amount: 100, note: "" }]
  });
  ok(r.text.includes("2026-09-01/x"), "日期单元格的 | 被转义为 /", r.text.match(/\| 2026-09-01[^|]*\|/));
  ok(!/2026-09-01\|x/.test(r.text), "原始竖线不残留");
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

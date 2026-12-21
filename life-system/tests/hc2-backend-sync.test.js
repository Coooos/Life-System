/* hc2-backend-sync.test.js — 体检第二轮【server-sync 畸形输入】回归
 * 运行：node tests/hc2-backend-sync.test.js
 * 覆盖：
 *  1. transactions 数组混入 null / 原始类型：旧代码 t.date 抛 TypeError → 接口 500，应跳过。
 *  2. financeReview 为 null / 字符串 / 数组：不得抛错，缺字段走「未评分/未填写」兜底。
 *  3. 单元格孤立 CR（\r）也要被转成空格（旧正则 \r?\n 漏孤立 CR）。
 *  4. review_score=0 是合法评分，不能被 `+score || ""` 吞成空串。
 *  5. CRLF 原文 + 旧标题小节：整段替换幂等，重跑不产生重复小节。
 */
"use strict";
const { updateMd, escCell, financeReviewBlock } = require("../server-sync.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const BASE = "# 2026-12 月度收支\n\n## 一、收入合计\n\n手写内容，勿动\n";

/* 1. null / 原始类型流水跳过 */
{
  let threw = false, out;
  try {
    out = updateMd(BASE, "2026-12", {
      transactions: [
        null,
        "junk",
        42,
        { date: "2026-12-01", type: "out", category: "餐饮", amount: 10, note: "午饭" }
      ]
    });
  } catch (e) { threw = true; }
  ok(!threw, "脏流水（null/字符串/数字）不抛错");
  ok(out && out.text.includes("餐饮") && out.text.includes("共 1 笔"), "合法流水仍渲染", out && out.text.slice(0, 200));
  ok(out.text.includes("手写内容，勿动"), "手写小节未被破坏");
}

/* 2. financeReview 畸形类型 */
for (const review of [null, "不是对象", [1, 2], 123]) {
  let threw = false, out;
  try { out = updateMd(BASE, "2026-12", { transactions: [], financeReview: review }); }
  catch (e) { threw = true; }
  ok(!threw, "financeReview=" + JSON.stringify(review) + " 不抛错");
  ok(out && out.text.includes("本月财务复盘") && out.text.includes("未评分"), "缺字段走兜底文案", out && out.text.slice(-300));
}

/* 3. 孤立 CR 归一 */
{
  ok(!escCell("a\rb").includes("\r"), "escCell 吃掉孤立 CR", JSON.stringify(escCell("a\rb")));
  const out = updateMd(BASE, "2026-12", {
    transactions: [{ date: "2026-12-01", type: "out", category: "餐饮", amount: 1, note: "x\ry" }]
  });
  ok(!out.text.includes("\r"), "同步结果不含孤立 CR", out.text.includes("\r"));
  ok(out.text.includes("x y"), "CR 被替换为空格", out.text.match(/x\s+y/) && true);
}

/* 4. 评分 0 不被吞 */
{
  const block = financeReviewBlock(
    [{ type: "out", date: "2026-12-01", category: "餐饮", amount: 10, review_verdict: "worth", review_score: 0, review_note: "n" }],
    {}
  );
  ok(/\| 0 \|/.test(block), "review_score=0 渲染为 0 而非空串", block.split("\n").find((l) => l.includes("餐饮")));
}

/* 5. CRLF + 旧标题幂等替换：手写小节在同步小节之前，替换只动同步小节到文末 */
{
  const crlfBase = [
    "# 2026-12 月度收支",
    "",
    "## 一、收入合计",
    "",
    "手写内容，勿动",
    "",
    "## 生活系统流水汇总",
    "",
    "旧自动内容",
    ""
  ].join("\r\n");
  const first = updateMd(crlfBase, "2026-12", { transactions: [] });
  const count1 = (first.text.match(/生活系统同步/g) || []).length;
  const second = updateMd(first.text, "2026-12", { transactions: [] });
  const count2 = (second.text.match(/生活系统同步/g) || []).length;
  ok(count1 === 1 && count2 === 1, "旧标题小节替换后重跑不重复", { count1, count2 });
  ok(second.text.includes("手写内容，勿动"), "替换不影响其它小节");
  ok(!second.text.includes("旧自动内容"), "旧同步小节正文被整段替换");
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

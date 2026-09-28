/* template.test.js — 主壳模板静态校验（标签配对 + 已移除元素不回归）
 * 运行：node tests/template.test.js
 * 不依赖浏览器：只做文本级检查，用来挡住「改模板把页面改坏」这类低级错误。
 */
"use strict";
global.window = global;
require("../js/app-templates.js");
const TPL = global.TPL;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 自闭和 / 空元素不参与配对统计 */
const VOID = ["input", "br", "hr", "img", "circle", "option", "path", "meta", "link"];
const PAIRS = ["div", "section", "header", "aside", "main", "nav", "span", "button", "template", "svg", "label", "h3", "h4", "select", "textarea"];

function count(src, re) { return (src.match(re) || []).length; }

/* ---- 1. 模板段落齐全 ---- */
["head", "today", "goals", "review", "finance", "wealth", "shop", "tail", "full"].forEach((k) => {
  ok(typeof TPL[k] === "string" && TPL[k].length > 0, "模板段落存在：" + k);
});

/* ---- 2. 常见标签开闭配对 ---- */
const src = TPL.full;
for (const tag of PAIRS) {
  if (VOID.includes(tag)) continue;
  const open = count(src, new RegExp("<" + tag + "(?=[\\s>])", "g"));
  const close = count(src, new RegExp("</" + tag + ">", "g"));
  ok(open === close, "<" + tag + "> 开闭配对", { open, close });
}

/* ---- 3. 已移除的标语栏 / 全局搜索不回归 ---- */
["main-head", "search-box", "search-pop", "sr-item", "sb-search-ico", "crumb", "main-title"].forEach((c) => {
  ok(count(src, new RegExp(c, "g")) === 0, "模板中不再出现 " + c);
});
ok(count(src, /pageMeta/g) === 0, "模板不再引用 pageMeta 标语");

/* ---- 4. 关键区块仍在 ---- */
[["侧边栏", 'class="sidebar"'], ["设置弹层", 'class="modal"'], ["今日分区", "page==='today'"], ["理财 iframe", "wealth/index.html"]].forEach(([name, needle]) => {
  ok(src.includes(needle), "仍包含：" + name);
});

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

/* template.test.js — 主壳模板静态校验（标签配对 + 已移除元素不回归）
 * 运行：node tests/template.test.js
 * 不依赖浏览器：只做文本级检查，用来挡住「改模板把页面改坏」这类低级错误。
 */
"use strict";
const fs = require("fs");
global.window = global;
require("../js/ui/app-templates.js");
const TPL = global.TPL;
const wealthApp = fs.readFileSync(require("path").join(__dirname, "../wealth/js/app.js"), "utf8");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 自闭和 / 空元素不参与配对统计 */
const VOID = ["input", "br", "hr", "img", "circle", "option", "path", "meta", "link"];
const PAIRS = ["div", "section", "header", "aside", "main", "nav", "span", "button", "template", "svg", "label", "h3", "h4", "select", "textarea"];

function count(src, re) { return (src.match(re) || []).length; }

/* ---- 1. 模板段落齐全（目标页已并入行动中心，goals/finance 段落移除） ---- */
["head", "actionCenter", "tasks", "today", "review", "wealth", "shop", "tail", "full"].forEach((k) => {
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
[["任务工作区", "task-workspace"], ["日历视图", "task-calendar"], ["1/2/4 周切换", "taskRange"], ["任务详情", "task-detail"], ["清单新增", "addTaskList()"]].forEach(([name, needle]) => { ok(src.includes(needle), "任务包含：" + name); });
[["行动中心", "action-center"], ["今日行动混合卡", "今日行动"], ["习惯徽标", "type-habit"], ["倒数日入口", "countdown"]].forEach(([name, needle]) => { ok(src.includes(needle), "行动中心包含：" + name); });

/* ---- 5. 行动层入口不回归 ---- */
[["快速捕捉入口", "quick-capture"], ["快速捕捉弹层", "quick-modal"], ["目标打卡档位", "gc-rat"], ["复盘转行动", "addReviewActions"]].forEach(([name, needle]) => {
  ok(src.includes(needle), "仍包含：" + name);
});

/* ---- 6. 全局保存状态反馈 ---- */
ok(src.includes("save-state"), "显示全局保存状态");
ok(src.includes("retrySave"), "保存失败时提供重试入口");
ok(src.includes("仅保存在当前浏览器"), "降级模式明确说明本地保存位置");
ok(src.includes("storageHint"), "显示当前数据源提示");
ok(src.includes("effectiveSlots"), "年度统计显示有效打卡名额");
ok(src.includes("monthDraft.score"), "月总结支持独立数值评分");
ok(src.includes("☀️ 浅色") && src.includes("🌙 深色"), "设置中提供浅色与深色主题");
ok(src.includes("setTheme('light')") && src.includes("setTheme('dark')"), "主题选择调用 setTheme");
ok(src.includes('@load="syncWealthTheme"'), "理财 iframe 加载后同步主题");
ok(wealthApp.includes('const THEME_KEY = "ls_theme"') && wealthApp.includes('type === THEME_MESSAGE'), "理财页面包含主题同步桥接");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

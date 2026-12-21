/* hc2-ui-interaction.test.js — 体检第二轮【前端逻辑 · 交互/无障碍】回归
 * 运行：node tests/hc2-ui-interaction.test.js
 * 背景：
 *   1) 任务抽屉打开后焦点停在 BODY（触发行是无 tabindex 的 div），关闭也不归还；
 *      本轮在 selectedTask watcher 里做「打开焦点进抽屉容器 + 关闭归还触发元素」，
 *      并让全局 Tab 陷阱覆盖焦点停在弹层容器本身的情况。
 *   2) editingId 被 ReviewMixin（趣事编辑）与 ShopMixin（奖励编辑）共用同一 data 键，
 *      拆成 reviewEditingId / shopEditingId，消除跨页串扰隐患。
 * 说明：焦点/键盘的真实浏览器行为由 .shots/hc2-ui/verify-focus.mjs（Playwright）实测，
 *      本套件做源码层防回归（Node 无 DOM/Vue 运行时）。
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const app = read("js/ui/app.js");
const acTpl = read("js/ui/templates/action-center.js");
const shopMixin = read("js/ui/app-shop.mixin.js");
const reviewMixin = read("js/ui/app-review.mixin.js");
const shopTpl = read("js/ui/templates/shop.js");
const reviewTpl = read("js/ui/templates/review.js");

/* ---------- 1. 任务抽屉焦点 / 键盘可达性 ---------- */
ok(/selectedTask\(open,\s*oldOpen\)/.test(app), "selectedTask watcher 接收 oldOpen 以区分首次打开与抽屉内切换");
ok(/this\._drawerReturnEl\s*=/.test(app) && /this\._lastTaskTrigger/.test(app), "打开抽屉时记录归还目标（打开前 activeElement 或捕获的触发行）");
ok(/if\s*\(!oldOpen\)[\s\S]{0,260}?querySelector\("\.ac-drawer\.open"\)[\s\S]{0,120}?\.focus\(/.test(app), "首次打开后 nextTick 把焦点移入 .ac-drawer.open 容器");
ok(/document\.contains\(ret\)/.test(app) && /ret\.focus\(\{ preventScroll: true \}\)/.test(app), "关闭时仅在触发元素仍在 DOM 且可聚焦时归还焦点");
ok(/_onDrawerTriggerClick[\s\S]{0,220}?addEventListener\("click",\s*this\._onDrawerTriggerClick,\s*true\)/.test(app), "mounted 注册捕获阶段点击监听以记录任务触发行");
ok(/removeEventListener\("click",\s*this\._onDrawerTriggerClick,\s*true\)/.test(app), "beforeUnmount 移除抽屉触发点击监听");
/* ESC 优先级只在 onGlobalKeydown 函数体内比较顺序（app.js 别处也有 if (this.selectedTask)） */
const kStart = app.indexOf("onGlobalKeydown(e)");
const kEnd = app.indexOf("focusFun()", kStart);
const keyBody = app.slice(kStart, kEnd > kStart ? kEnd : kStart + 1600);
const iPrompt = keyBody.indexOf("if (this.promptDialog)");
const iConfirm = keyBody.indexOf("if (this.confirmDialog)");
const iQuick = keyBody.indexOf("if (this.quickOpen)");
const iDrawerEsc = keyBody.indexOf("if (this.selectedTask)");
ok(iPrompt >= 0 && iConfirm > iPrompt && iQuick > iConfirm && iDrawerEsc > iQuick, "ESC 优先级：prompt → confirm → quick → 任务抽屉（confirm 打开时 ESC 不直接关抽屉）");
ok(/if\s*\(this\.selectedTask\)[\s\S]{0,120}?this\.selectedTaskId\s*=\s*""\s*;\s*return/.test(app), "抽屉可见时 ESC 清空 selectedTaskId 关闭抽屉");
ok(/document\.activeElement === modal[\s\S]{0,140}?last\.focus\(\)/.test(app) && /document\.activeElement === modal[\s\S]{0,140}?first\.focus\(\)/.test(app), "Tab 陷阱覆盖焦点停在弹层容器本身（Shift+Tab / Tab 循环到首尾控件）");
ok(/<aside[^>]*class="task-detail ac-drawer"[^>]*tabindex="-1"/.test(acTpl), "抽屉容器带 tabindex=\"-1\" 可程序化聚焦");
ok(/role="dialog"/.test(acTpl) && /aria-modal="true"/.test(acTpl) && /aria-label="任务详情"/.test(acTpl), "抽屉容器具备 role=dialog / aria-modal / aria-label");
ok(/:aria-hidden="!selectedTask"/.test(acTpl), "抽屉关闭时绑定 aria-hidden 避免辅助技术读到隐藏抽屉");

/* ---------- 2. editingId 跨 Mixin 共用字段拆分 ---------- */
ok(/shopEditingId:\s*null/.test(shopMixin), "ShopMixin data 声明 shopEditingId");
ok(/reviewEditingId:\s*null/.test(reviewMixin), "ReviewMixin data 声明 reviewEditingId");
ok(!/^\s*editingId\s*:/.test(shopMixin, "m"), "ShopMixin 不再声明共用的裸 editingId data 字段");
ok(!/^\s*editingId\s*:/.test(reviewMixin, "m"), "ReviewMixin 不再声明共用的裸 editingId data 字段");
ok(!/\beditingId\b/.test(shopMixin), "ShopMixin 方法体内不再引用裸 editingId");
ok(!/\beditingId\b/.test(reviewMixin), "ReviewMixin 方法体内不再引用裸 editingId");
ok(shopTpl.includes("shopEditingId===it.id") && shopTpl.includes("shopEditingId!==it.id"), "shop 模板编辑态改用 shopEditingId");
ok(reviewTpl.includes("reviewEditingId===e.id"), "review 模板趣事编辑态改用 reviewEditingId");
ok(!/\beditingId\b/.test(shopTpl) && !/\beditingId\b/.test(reviewTpl), "两个模板均无裸 editingId 残留");
/* 回归保护：template.test.js 里的断言已同步到新字段名 */
const tplTest = read("tests/template.test.js");
ok(tplTest.includes('shopTpl.includes("shopEditingId===it.id")'), "template.test.js 商品编辑态断言同步为 shopEditingId");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

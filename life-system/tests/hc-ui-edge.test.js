/* hc-ui-edge.test.js — 前端逻辑域「缺字段旧数据 / 空态」健壮性回归
 * 运行：node tests/hc-ui-edge.test.js
 * 背景：2026-12-22 体检发现 review 趣事、health 训练记录在缺 date 字段时
 *       模板/computed 直接 .slice 抛错，导致整页渲染空白。
 * 本套件（2026-12-26 起旧「生活趣事」卡已删，趣事改为周复盘第 4 项 weekDraft.fun）：
 *   1) vm 沙箱加载 app-review.mixin.js：旧趣事状态/方法已清掉；loadWeekDraft/saveWeek 带 fun；字数含趣事；
 *   2) 文本级断言 health 模板对缺日期记录做了防护（模板层无法在 Node 直接渲染）。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---------- 1. review mixin：旧趣事卡下线 + 周复盘第 4 项「趣事」 ---------- */
const deepProxy = new Proxy(function () {}, {
  get: () => deepProxy,
  apply: () => deepProxy,
});
const sandbox = {
  console,
  window: null,
  /* mixin 顶部读的是 window.Engine / RULES / Store / Tasks（const E = window.Engine…） */
  Engine: deepProxy, RULES: deepProxy, Store: deepProxy, Tasks: deepProxy, E: deepProxy, R: deepProxy, S: deepProxy, T: deepProxy,
  setTimeout, clearTimeout, Promise, Date, Math, JSON, Object, Array, String, Number, Boolean,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
const reviewCode = fs.readFileSync(path.join(ROOT, "js", "ui", "app-review.mixin.js"), "utf8");
vm.runInContext(reviewCode, sandbox, { filename: "app-review.mixin.js" });
const ReviewMixin = sandbox.ReviewMixin;
ok(!!ReviewMixin && !!ReviewMixin.computed, "app-review.mixin.js 暴露 ReviewMixin.computed");

function callComputed(name, ctx) {
  return ReviewMixin.computed[name].call(ctx);
}

/* 旧生活趣事的数据键 / computed / 方法全部下线 */
const rd = ReviewMixin.data.call({});
ok(!("ff" in rd) && !("funFilter" in rd) && !("funScope" in rd) && !("reviewEditingId" in rd) && !("ed" in rd),
  "ReviewMixin.data 不再声明旧趣事状态（ff/funFilter/funScope/reviewEditingId/ed）", Object.keys(rd));
ok(["funList", "centerFunList", "centerFunTotal", "centerFunLabel"].every((k) => !(k in ReviewMixin.computed)),
  "ReviewMixin.computed 不再有旧趣事列表/计数");
ok(["addFun", "removeFun", "saveFuns", "startEditFun", "cancelEditFun", "saveEditFun", "toggleFunScope"].every((k) => !(k in ReviewMixin.methods)),
  "ReviewMixin.methods 不再有旧趣事增删改方法");
ok(!/funEvents/.test(reviewCode), "app-review.mixin.js 不再读写 funEvents（旧表只读归档）");

/* JOURNAL 字数：四段（亮点/不足/下周/趣事）合计 */
ok(callComputed("reviewJournalCount", { weekDraft: { highlights: "ab", shortcomings: "cde", nextPlan: "", fun: "趣事" } }) === 7,
  "reviewJournalCount 把趣事（fun）计入字数", callComputed("reviewJournalCount", { weekDraft: { highlights: "ab", shortcomings: "cde", nextPlan: "", fun: "趣事" } }));
ok(callComputed("reviewJournalCount", { weekDraft: null }) === 0, "reviewJournalCount 无草稿时返回 0");

/* loadWeekDraft 回显 fun；缺 fun 字段的旧周复盘读出空串 */
const ldCtx = { wKey: "2026-W52", weekDims: ["健康"], weekScores: {}, weekSummaries: { "2026-W52": { highlights: "h", fun: "09-28 旧事" } } };
ReviewMixin.methods.loadWeekDraft.call(ldCtx);
ok(ldCtx.weekDraft.fun === "09-28 旧事" && ldCtx.weekDraft.highlights === "h", "loadWeekDraft 回显周复盘趣事 fun", ldCtx.weekDraft);
const ldOld = { wKey: "2026-W51", weekDims: ["健康"], weekScores: {}, weekSummaries: { "2026-W51": { highlights: "旧" } } };
ReviewMixin.methods.loadWeekDraft.call(ldOld);
ok(ldOld.weekDraft.fun === "", "旧周复盘缺 fun 字段时回显空串（不报错）", ldOld.weekDraft);

/* saveWeek 把 fun 写进 weekSummaries[wKey] */
const svCtx = {
  wKey: "2026-W52", weekDims: ["健康"],
  weekDraft: { dims: { 健康: 4 }, highlights: "h", shortcomings: "s", nextPlan: "np", fun: "11-30 吃了火锅", override: false, total: null },
  weekScores: {}, weekSummaries: {}, saved: 0,
  saveWeeks() { this.saved++; }, awardWeek() {}, flash() {}, flashErr() {}
};
ReviewMixin.methods.saveWeek.call(svCtx);
ok(svCtx.saved === 1 && svCtx.weekSummaries["2026-W52"].fun === "11-30 吃了火锅", "saveWeek 把趣事写进 weekSummaries[wKey].fun", svCtx.weekSummaries);
ok(svCtx.weekSummaries["2026-W52"].highlights === "h" && svCtx.weekSummaries["2026-W52"].nextPlan === "np", "saveWeek 原有三段照旧保存");

/* ---------- 1b. 复盘三段「三格清单」方案 A（2026-12-29）：拆分 / 同步 / 计数 / 交互 ---------- */
const ldSlots = {
  wKey: "2026-W52", weekDims: ["健康"], weekScores: {},
  weekSummaries: { "2026-W52": { highlights: "亮点一\n亮点二\n亮点三", shortcomings: "不足一\n\n不足二", nextPlan: "计划一\n计划二\n计划三\n计划四" } }
};
ReviewMixin.methods.loadWeekDraft.call(ldSlots);
ok(JSON.stringify(ldSlots.weekDraft.slots.highlights) === JSON.stringify(["亮点一", "亮点二", "亮点三"]), "loadWeekDraft 把多行亮点拆进 3 个槽位", ldSlots.weekDraft.slots.highlights);
ok(JSON.stringify(ldSlots.weekDraft.slots.shortcomings) === JSON.stringify(["不足一", "不足二", ""]), "loadWeekDraft 跳过空行并补齐 3 格", ldSlots.weekDraft.slots.shortcomings);
ok(JSON.stringify(ldSlots.weekDraft.slots.nextPlan) === JSON.stringify(["计划一", "计划二", "计划三；计划四"]), "旧数据超过 3 条时并进第 3 格（不丢内容）", ldSlots.weekDraft.slots.nextPlan);
ok(ldSlots.weekDraft.highlights === "亮点一\n亮点二\n亮点三" && ldSlots.weekDraft.nextPlan === "计划一\n计划二\n计划三；计划四", "weekDraft 原字符串字段保持换行拼接口径", { h: ldSlots.weekDraft.highlights, n: ldSlots.weekDraft.nextPlan });

const slotCtx = {
  weekDraft: { slots: { highlights: ["一", "", "三"], shortcomings: ["", "", ""], nextPlan: ["", "", ""] }, highlights: "一\n三" },
  $nextTick(fn) { fn(); }
};
slotCtx.syncReviewSlots = ReviewMixin.methods.syncReviewSlots;
ReviewMixin.methods.setReviewSlot.call(slotCtx, "highlights", 1, "二");
ok(slotCtx.weekDraft.slots.highlights[1] === "二" && slotCtx.weekDraft.highlights === "一\n二\n三", "setReviewSlot 回写槽位并同步换行字符串", slotCtx.weekDraft.highlights);
ReviewMixin.methods.setReviewSlot.call(slotCtx, "highlights", 0, "  ");
ok(slotCtx.weekDraft.highlights === "二\n三", "清空一条后换行串自动收拢，不留空行", slotCtx.weekDraft.highlights);

const counts = callComputed("reviewSlotCounts", { weekDraft: { slots: { highlights: ["a", "", "c"], shortcomings: ["", "", ""], nextPlan: ["x", "y", "z"] } } });
ok(counts.highlights === 2 && counts.shortcomings === 0 && counts.nextPlan === 3, "reviewSlotCounts 只数非空槽位", counts);
ok(callComputed("reviewSlotCounts", { weekDraft: null }).highlights === 0, "reviewSlotCounts 无草稿时返回全 0");

const fakeEls = {};
const mkEl = (id, value) => (fakeEls[id] = { value: value || "", focused: false, sel: null, focus() { this.focused = true; }, setSelectionRange(a, b) { this.sel = [a, b]; } });
sandbox.document = { getElementById: (id) => fakeEls[id] || null };
let toastMsg = null;
const keyCtx = { flash(m) { toastMsg = m; }, $nextTick(fn) { fn(); } };
const el2 = mkEl("rv-j-hl-2", "第二条");
const ev1 = { key: "Enter", isComposing: false, preventDefault() { ev1.prevented = true; }, target: {} };
ReviewMixin.methods.onReviewSlotKeydown.call(keyCtx, "highlights", 0, ev1);
ok(ev1.prevented && el2.focused && el2.sel[0] === 3, "第 1 格回车跳到下一格并把光标放末尾", { prevented: ev1.prevented, focused: el2.focused, sel: el2.sel });

const el1 = mkEl("rv-j-hl-1", "第一条");
const evBack = { key: "Backspace", isComposing: false, preventDefault() { evBack.prevented = true; }, target: { value: "" } };
ReviewMixin.methods.onReviewSlotKeydown.call(keyCtx, "highlights", 1, evBack);
ok(evBack.prevented && el1.focused && el1.sel[0] === 3, "空槽位按退格回到上一格", { prevented: evBack.prevented, focused: el1.focused, sel: el1.sel });

const evLast = { key: "Enter", isComposing: false, preventDefault() { evLast.prevented = true; }, target: { blur() { evLast.blurred = true; } } };
toastMsg = null;
ReviewMixin.methods.onReviewSlotKeydown.call(keyCtx, "highlights", 2, evLast);
ok(evLast.prevented && evLast.blurred && toastMsg === "每段最多 3 条，第三格就是最后一条", "第 3 格回车失焦并提示最多 3 条", { prevented: evLast.prevented, blurred: evLast.blurred, toast: toastMsg });

const evIme = { key: "Enter", isComposing: true, preventDefault() { evIme.prevented = true; }, target: {} };
ReviewMixin.methods.onReviewSlotKeydown.call(keyCtx, "highlights", 0, evIme);
ok(!evIme.prevented, "输入法组字中的回车不跳格（isComposing 直接放行）");

const el3 = mkEl("rv-j-hl-3", "");
const pCtx = {
  weekDraft: { slots: { highlights: ["", "", ""] }, highlights: "" },
  flash(m) { pCtx.toast = m; }, $nextTick(fn) { fn(); }
};
pCtx.syncReviewSlots = ReviewMixin.methods.syncReviewSlots;
const pasteEv = { clipboardData: { getData: () => "甲\n乙\n丙\n丁" }, preventDefault() { pasteEv.prevented = true; } };
ReviewMixin.methods.onReviewSlotPaste.call(pCtx, "highlights", 0, pasteEv);
ok(pasteEv.prevented && JSON.stringify(pCtx.weekDraft.slots.highlights) === JSON.stringify(["甲", "乙", "丙"]) &&
   pCtx.weekDraft.highlights === "甲\n乙\n丙" && pCtx.toast === "每段最多 3 条，多出来的已忽略" && el3.focused,
   "粘贴多行自动拆进 3 格并截断多余行", { slots: pCtx.weekDraft.slots.highlights, toast: pCtx.toast, focused: el3.focused });

/* 源码层防回归：review mixin 不再裸调 e.date.slice */
ok(!/e\.date\.slice/.test(reviewCode), "app-review.mixin.js 不再存在裸 e.date.slice（统一 String(e.date||'') 防护）");

/* ---------- 2. health 模板对缺 date 训练记录的防护 ---------- */
const healthTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "health.js"), "utf8");
ok(healthTpl.includes("(w.date || '').slice(5)"), "health 训练行日期用 (w.date || '').slice(5) 防护");
ok(healthTpl.includes('v-if="hrLatestWorkout && hrLatestWorkout.date"'), "hrLatestWorkout 无 date 时整个 chip 不渲染");
ok(healthTpl.includes("(hrLatestWorkout.date || '').slice(5)"), "hrLatestWorkout 日期 slice 带空值兜底");

/* ---------- 3. 旧「生活趣事」卡彻底下线（review / today 两模板） ---------- */
const reviewTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "review.js"), "utf8");
const todayTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "today.js"), "utf8");
ok(!/fun-card|centerFunList|funScope|reviewEditingId|funEvents|e\.tags/.test(reviewTpl), "review 模板已无旧生活趣事卡残留（fun-card/centerFunList/funScope/e.tags）");
ok(!/fun-card|funList|funEvents|e\.tags|addFun|removeFun/.test(todayTpl), "today 模板已无旧生活趣事卡残留（fun-card/funList/e.tags）");
ok(reviewTpl.includes('id="rv-j-fun"') && reviewTpl.includes("weekDraft.fun"), "review 模板本周复盘含第 4 项趣事字段 weekDraft.fun");
ok(!/focusFun/.test(todayTpl) && !/e\.tags\.split\(/.test(reviewTpl) && !/e\.tags\.split\(/.test(todayTpl), "review/today 模板不再有旧趣事入口与裸调 e.tags.split");

/* ---------- 4. 任务详情抽屉：ESC 关闭 / 滚动锁 / 切页清理（app.js 行为） ---------- */
let CapturedApp = null;
const appDoc = {
  body: { style: { overflow: "" } }, documentElement: { style: { overflow: "" } },
  activeElement: null, querySelector: () => null, contains: () => false
};
const appSandbox = {
  console, Promise, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
  setTimeout, clearTimeout, setInterval, clearInterval,
  document: appDoc,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  Vue: { createApp: () => ({ component() {}, mount() {} }) },
  Engine: {}, RULES: {},
  Store: {
    boot: () => Promise.resolve("local"),
    migrateActionsToTasks: () => Promise.resolve(),
    mode: () => "local"
  },
  TPL: { full: "" },
  LifeMixin: {}, ReviewMixin: {}, FinanceMixin: {}, ShopMixin: {},
  AnniMixin: {}, DashMixin: {}, HealthMixin: {}, WealthPanel: {}, Icons: { component: () => ({}) },
  Logger: { info() {}, error() {}, debug() {}, warn() {} },
  LS: { register: (name, deps, app) => { if (name === "ui.app") CapturedApp = app; } }
};
appSandbox.window = appSandbox;
vm.createContext(appSandbox);
const appCode = fs.readFileSync(path.join(ROOT, "js", "ui", "app.js"), "utf8");
vm.runInContext(appCode, appSandbox, { filename: "app.js" });
ok(!!CapturedApp && !!CapturedApp.methods && !!CapturedApp.methods.onGlobalKeydown, "app.js 经 LS.register 暴露 App.methods.onGlobalKeydown");

const onKey = CapturedApp.methods.onGlobalKeydown;
const escEv = () => ({ key: "Escape", preventDefault() {} });
const drawerCtx = (over) => Object.assign({
  promptDialog: null, confirmDialog: null, navOpen: false,
  selectedTask: null, selectedTaskId: "",
  resolvePrompt() {}, resolveConfirm() {}
}, over);

/* 4.1 抽屉可见时 ESC 关闭 */
const cDrawer = drawerCtx({ selectedTask: { id: "t1" }, selectedTaskId: "t1" });
let escPrevented = false;
onKey.call(cDrawer, { key: "Escape", preventDefault() { escPrevented = true; } });
ok(cDrawer.selectedTaskId === "" && escPrevented, "ESC 关闭打开的任务详情抽屉");

/* 4.2 prompt 弹层优先于抽屉（高层弹层先处理） */
let promptResolved = false;
const cPrompt = drawerCtx({ promptDialog: {}, selectedTask: { id: "t1" }, selectedTaskId: "t1", resolvePrompt() { promptResolved = true; } });
onKey.call(cPrompt, escEv());
ok(promptResolved && cPrompt.selectedTaskId === "t1", "prompt 弹层打开时 ESC 优先关弹层、不动抽屉");

/* 4.3 无任何弹层/抽屉时 ESC 不抛错 */
let escThrew = null;
try { onKey.call(drawerCtx(), escEv()); } catch (e) { escThrew = e.message; }
ok(escThrew === null, "无弹层/抽屉时 ESC 不抛错", escThrew);

/* 4.4 selectedTask watcher：开抽屉锁 body 滚动，关抽屉恢复 */
ok(!!(CapturedApp.watch && typeof CapturedApp.watch.selectedTask === "function"), "app.js 注册 selectedTask watcher 管理滚动锁");
const wCtx = { document: appDoc, _drawerPrevOverflow: undefined, $nextTick: () => {} };
CapturedApp.watch.selectedTask.call(wCtx, { id: "t1" }, null);
ok(appDoc.body.style.overflow === "hidden" && appDoc.documentElement.style.overflow === "hidden" &&
   wCtx._drawerPrevOverflow && wCtx._drawerPrevOverflow.body === "" && wCtx._drawerPrevOverflow.html === "",
   "抽屉打开时同时锁定 body/documentElement 滚动并记录原值");
CapturedApp.watch.selectedTask.call(wCtx, null, { id: "t1" });
ok(appDoc.body.style.overflow === "" && appDoc.documentElement.style.overflow === "" && wCtx._drawerPrevOverflow === undefined,
   "抽屉关闭时恢复 body/documentElement 滚动");

/* 4.4b 抽屉焦点：打开时聚焦容器并记录归还目标，关闭时把焦点还给触发元素。
 * 注意 watcher 内 document 解析到 vm 沙箱全局 appDoc（不是 this.document），故在 appDoc 上打桩。 */
const focusCalls = [];
const drawerEl = { focus() { focusCalls.push("drawer"); } };
const triggerEl = { focus() { focusCalls.push("trigger"); } };
const savedDoc = { active: appDoc.activeElement, qs: appDoc.querySelector, contains: appDoc.contains };
appDoc.activeElement = triggerEl;
appDoc.querySelector = (sel) => (sel === ".ac-drawer.open" ? drawerEl : null);
appDoc.contains = (el) => el === triggerEl;
const fCtx = { _drawerPrevOverflow: undefined, $nextTick: (fn) => fn() };
CapturedApp.watch.selectedTask.call(fCtx, { id: "t1" }, null);
ok(focusCalls.includes("drawer"), "打开抽屉后 nextTick 聚焦抽屉容器");
ok(fCtx._drawerReturnEl === triggerEl, "打开时把 activeElement 记录为关闭后的归还目标");
CapturedApp.watch.selectedTask.call(fCtx, null, { id: "t1" });
ok(focusCalls.includes("trigger"), "关闭抽屉后把焦点归还到触发元素");
/* 触发元素已随切页移除（document.contains=false）时不得调用 focus 抛错 */
appDoc.contains = () => false;
const goneCtx = {
  _drawerPrevOverflow: undefined, _drawerReturnEl: { focus() { throw new Error("不应聚焦已移除元素"); } },
  $nextTick: (fn) => fn()
};
let restoreThrew = null;
try { CapturedApp.watch.selectedTask.call(goneCtx, null, { id: "t1" }); } catch (e) { restoreThrew = e.message; }
ok(restoreThrew === null, "归还目标已不在 DOM 时安全跳过 focus", restoreThrew);
appDoc.activeElement = savedDoc.active;
appDoc.querySelector = savedDoc.qs;
appDoc.contains = savedDoc.contains;

/* 4.5 goPage 离开行动中心清空 selectedTaskId；进入行动中心保留（openTaskFromOverview 随后赋值） */
const goPage = CapturedApp.methods.goPage;
const gLeave = { page: "action-center", navOpen: true, selectedTaskId: "t1", loadDbStats() {}, loadBackups() {} };
goPage.call(gLeave, "today");
ok(gLeave.page === "today" && gLeave.selectedTaskId === "" && gLeave.navOpen === false, "离开行动中心时收起任务抽屉");
const gEnter = { page: "today", navOpen: false, selectedTaskId: "t1", loadDbStats() {}, loadBackups() {} };
goPage.call(gEnter, "action-center");
ok(gEnter.selectedTaskId === "t1", "进入行动中心时保留 selectedTaskId");
const gLegacy = { page: "today", navOpen: false, selectedTaskId: "", loadDbStats() {}, loadBackups() {} };
goPage.call(gLegacy, "tasks");
ok(gLegacy.page === "action-center", "旧 tasks 入口兼容重定向到 action-center");

/* 源码防回归：ESC 分支与 goPage 清理、watcher 均在 */
ok(/if \(this\.selectedTask\) \{ e\.preventDefault\(\); this\.selectedTaskId = ""; return; \}/.test(appCode), "onGlobalKeydown ESC 分支含抽屉关闭");
ok(/if \(key !== "action-center"\) this\.selectedTaskId = "";/.test(appCode), "goPage 离开行动中心清理 selectedTaskId");
ok(/selectedTask\(open,\s*oldOpen\)/.test(appCode), "app.js 含 selectedTask watcher（带 oldOpen 区分打开/切换）");

/* ---------- 5. wealth-panel 下拉 option 的 v-for key ---------- */
const wealthTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "wealth-panel.js"), "utf8");
const keyedOpts = (wealthTpl.match(/<option v-for="t in targetOptions"[^>]*:key="t"/g) || []).length;
ok(keyedOpts === 3, "wealth-panel 3 处 targetOptions option 均补 :key", keyedOpts);
ok(!/<option v-for="t in targetOptions" :value="t">/.test(wealthTpl), "wealth-panel 不再存在缺 :key 的 targetOptions option");

/* ---------- 6. saveWeights 表单校验（负数 / NaN / 和≠100 / 缺对象） ---------- */
const saveWeights = CapturedApp.methods.saveWeights;
function weightCtx(weights) {
  const calls = { err: 0, save: 0, ok: 0 };
  return {
    settings: { weights },
    flashErr() { calls.err++; }, saveSettings() { calls.save++; }, flash() { calls.ok++; },
    calls
  };
}
let w = weightCtx({ week: 120, goal: -20, habit: 0 });
saveWeights.call(w);
ok(w.calls.err === 1 && w.calls.save === 0, "saveWeights 拒绝负数权重（即使三项和凑成 100）");
w = weightCtx({ week: 50, goal: 40, habit: 0 });
saveWeights.call(w);
ok(w.calls.err === 1 && w.calls.save === 0, "saveWeights 拒绝三项和≠100");
w = weightCtx({ week: 50, goal: 30, habit: 20 });
saveWeights.call(w);
ok(w.calls.save === 1 && w.calls.ok === 1, "saveWeights 合法权重保存并提示");
w = weightCtx({ week: NaN, goal: 50, habit: 50 });
saveWeights.call(w);
ok(w.calls.err === 1 && w.calls.save === 0, "saveWeights 拒绝 NaN 权重");
const wMissing = { settings: {}, flashErr() {}, saveSettings() {}, flash() {} };
saveWeights.call(wMissing);
ok(!!wMissing.settings.weights && wMissing.settings.weights.week === 0, "saveWeights 在 weights 缺失时补默认对象且不抛错");
ok(/Number\.isFinite\(nums\[k\]\)/.test(appCode) && /nums\[k\] < 0/.test(appCode), "saveWeights 源码含有限性与非负校验");

/* ---------- 8. wealth-panel 畸形 localStorage 兜底（dripPlan/scores/trades） ---------- */
const wealthStore = {
  load(key) {
    if (key === "settings") return { dripPlan: null, baseB: 500 };
    if (key === "scores") return null;
    if (key === "trades") return {};
    if (key === "positions") return [{}];
    if (key === "meta") return { seedLoaded: true };
    if (key === "manual") return {};
    return undefined;
  },
  loadSeed() {}
};
const wealthSandbox = {
  console, Promise, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
  setTimeout, clearTimeout,
  WDEngine: {}, WDRULES: { envs: [], sellReasons: [] }, WDStore: wealthStore, WDData: {},
  MARKET_DATA: null, SEED_DATA: null, TPL: { wealthPanel: "" }
};
wealthSandbox.window = wealthSandbox;
vm.createContext(wealthSandbox);
const wealthCode = fs.readFileSync(path.join(ROOT, "js", "ui", "wealth-panel.js"), "utf8");
vm.runInContext(wealthCode, wealthSandbox, { filename: "wealth-panel.js" });
const WealthPanel = wealthSandbox.WealthPanel;
ok(!!WealthPanel && typeof WealthPanel.data === "function", "wealth-panel.js 暴露 WealthPanel.data");
const wdMalformed = WealthPanel.data.call({});
ok(wdMalformed.settings && wdMalformed.settings.dripPlan && wdMalformed.settings.dripPlan.enabled === false, "dripPlan=null 时 data() 补默认对象");
ok(Array.isArray(wdMalformed.scores) && wdMalformed.scores.length === 0, "scores=null 时归一为空数组");
ok(Array.isArray(wdMalformed.trades) && wdMalformed.trades.length === 0, "trades 非数组时归一为空数组");
ok(Array.isArray(wdMalformed.positions) && wdMalformed.positions.length === 1, "positions 数组原样保留");
wealthStore.load = (key) => ({
  settings: { dripPlan: { enabled: true, target: "纳指100", daily: 100 } },
  scores: [{ id: "s1" }], trades: [{ id: "t1" }], positions: [], meta: {}, manual: {}
}[key]);
const wdValid = WealthPanel.data.call({});
ok(wdValid.settings.dripPlan.enabled === true && wdValid.scores.length === 1 && wdValid.trades.length === 1, "合法 wealth 数据原样保留");
const wealthTpl2 = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "wealth-panel.js"), "utf8");
ok(/\(scores \|\| \[\]\)\.slice\(\)\.reverse\(\)/.test(wealthTpl2), "台账 scores 列表用 (scores||[]).slice() 防护");
ok(/\(s\.form \|\| \{\}\)\.name/.test(wealthTpl2), "台账行 s.form.name 加空对象兜底");
/* UTC+8 凌晨 0–8 点：toISOString 仍是前一天，交易/评分默认日期必须取本地当天 */
wealthSandbox.Date = class FakeDate {
  getFullYear() { return 2026; }
  getMonth() { return 11; }
  getDate() { return 22; }
};
const wdEarly = WealthPanel.data.call({});
ok(wdEarly.tf.date === "2026-12-22", "UTC+8 凌晨交易默认日期取本地当天而非 UTC 前一天");
ok(!/toISOString\(\)\.slice\(0,\s*10\)/.test(wealthCode), "wealth-panel 记录日期统一走本地 wdToday");
ok(/beforeUnmount[\s\S]*?clearTimeout\(this\._flashTimer\)/.test(wealthCode), "wealth beforeUnmount 清理 _flashTimer 避免卸载后写实例");

/* ---------- 7. purgeDb 物理清理必须先经确认（取消不发请求） ---------- */
let purgeFetchCalls = 0;
appSandbox.fetch = (url, opts) => {
  purgeFetchCalls++;
  return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, purged: { tasks: 2 } }) });
};
const purgeDb = CapturedApp.methods.purgeDb;
(async () => {
  let ask = 0;
  const cancelCtx = { askConfirm: async () => { ask++; return false; }, flash() {}, flashErr() {}, loadDbStats() {} };
  await purgeDb.call(cancelCtx);
  ok(ask === 1 && purgeFetchCalls === 0, "purgeDb 取消确认时不发送清理请求");

  let flashed = null, stats = 0;
  const okCtx = {
    askConfirm: async () => true,
    flash(m) { flashed = m; }, flashErr() {}, loadDbStats() { stats++; }
  };
  await purgeDb.call(okCtx);
  await new Promise((r) => setTimeout(r, 0));
  ok(purgeFetchCalls === 1 && stats === 1 && /2/.test(flashed || ""), "purgeDb 确认后发请求、刷新统计并提示清理条数", { purgeFetchCalls, stats, flashed });
  ok(/async purgeDb\(\)/.test(appCode) && /await this\.askConfirm\(/.test(appCode), "purgeDb 源码先 await askConfirm 再发请求");

  /* ---------- 8. local 模式跨标签 storage 同步（db 模式走 BroadcastChannel，不重复） ---------- */
  const storeCode = fs.readFileSync(path.join(ROOT, "js", "data", "store.js"), "utf8");
  ok(/function installLocalStorageSync\(\)[\s\S]*?addEventListener\("storage", onLocalStorageEvent\)/.test(storeCode), "store.js 安装 storage 事件监听");
  ok(/function onLocalStorageEvent\(e\) \{[\s\S]*?mode !== "local"/.test(storeCode), "storage 回调仅在 local 模式生效，避免与 DB BroadcastChannel 重复");
  ok(/onExternalChange,/.test(storeCode), "store.js 导出 onExternalChange 订阅接口");
  ok(/this\.externalUnsubscribe = S\.onExternalChange\(/.test(appCode), "app.js mounted 订阅跨标签外部变更");
  ok(/if \(this\.externalUnsubscribe\) this\.externalUnsubscribe\(\)/.test(appCode), "app.js beforeUnmount 取消订阅");

  /* ---------- 9. 任务行键盘激活（Enter/Space；.self 避免焦点在内部按钮时双触发） ---------- */
  const acTpl2 = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "action-center.js"), "utf8");
  const acKeyCount = (acTpl2.match(/@keydown\.enter\.space\.self\.prevent=/g) || []).length;
  ok(acKeyCount >= 9, "行动中心任务/池/看板行均绑定 Enter/Space 键盘激活（≥9 处）", acKeyCount);
  ok(/class="ac-row ac-task-row"[^>]*tabindex="0"[^>]*@keydown\.enter\.space\.self\.prevent="selectedTaskId=a\.id"/.test(acTpl2), "今日任务行可聚焦并键盘打开详情");
  ok(/class="ac-pool-row dim"[^>]*tabindex="0"[^>]*@keydown\.enter\.space\.self\.prevent="selectedTaskId=t\.id"/.test(acTpl2), "归档池任务行可键盘激活");
  ok(/class="kb-card"[^>]*tabindex="0"[^>]*@keydown\.enter\.space\.self\.prevent="selectedTaskId=task\.id"/.test(acTpl2), "看板任务卡可键盘激活");
  const recTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "recurring.js"), "utf8");
  ok(/class="rec-row-main" role="button" tabindex="0"[^>]*@keydown\.enter\.space\.self\.prevent="openTaskFromOverview\(item\.task\)"/.test(recTpl), "周期总览任务主区可键盘激活");

  /* ---------- 10. 极简 hash 路由（只做 #/page；replaceState 不新增历史栈、不触发 hashchange） ---------- */
  ok(/function readHashPage\(\)/.test(appCode) && /function writeHashPage\(key\)/.test(appCode), "app.js 含 hash 读写辅助函数");
  ok(/writeHashPage\(key\)/.test(appCode), "goPage 切换页面后同步 hash");
  ok(/addEventListener\("hashchange", this\.onHashChange\)/.test(appCode), "mounted 注册 hashchange 监听");
  ok(/removeEventListener\("hashchange", this\.onHashChange\)/.test(appCode), "beforeUnmount 移除 hashchange 监听");
  ok(/const initialPage = readHashPage\(\)/.test(appCode), "mounted 启动时读取初始 hash 深链");
  ok(/onHashChange\(\) \{[\s\S]*?readHashPage\(\)/.test(appCode), "onHashChange 按 hash 切页");

  /* ---------- 11. wealth-panel emoji 换 ui-icon（线性图标随 currentColor 适配暗色） ---------- */
  const wealthTpl3 = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "wealth-panel.js"), "utf8");
  const iconsSrc = fs.readFileSync(path.join(ROOT, "js", "ui", "icons.js"), "utf8");
  ok(!/[🔔📆🌙✅🔴⚠]/u.test(wealthTpl3), "wealth-panel 已移除彩色 emoji（🔔📆🌙✅🔴⚠）");
  ok(["bell", "calendar-days", "circle-check", "moon", "triangle-alert"].every((n) => wealthTpl3.includes('name="' + n + '"')), "wealth-panel 替换为对应 ui-icon");
  ok(iconsSrc.includes('"triangle-alert"'), "icons.js 补充 triangle-alert 图标");

  /* ---------- 12. 年度目标：独立年份切换 / 每年 10 个上限 / 修改内容（2026-12-27） ---------- */
  const lifeSandbox = {
    console, Promise, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    setTimeout, clearTimeout,
    Engine: { today: () => "2026-12-27", currentMonthKey: () => "2026-12" },
    RULES: { GOAL_RATINGS: { excellent: 100, good: 80, qualified: 60, fail: 0 }, MAX_YEAR_GOALS: 10 },
    Store: { uid: () => "yg-test-1", save: () => {} }
  };
  lifeSandbox.window = lifeSandbox;
  vm.createContext(lifeSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js", "ui", "app-life.mixin.js"), "utf8"), lifeSandbox, { filename: "app-life.mixin.js" });
  const LifeMixin = lifeSandbox.LifeMixin;
  ok(!!LifeMixin && !!LifeMixin.computed && !!LifeMixin.methods, "app-life.mixin.js 暴露 LifeMixin");

  const lifeData = LifeMixin.data.call({});
  ok(lifeData.ygYM === lifeData.thisYear && lifeData.ygYM === String(new Date().getFullYear()), "年度目标卡年份 ygYM 默认今年，与年度热力图 yYM 独立");
  const ygo = LifeMixin.computed.yearGoalsOfYear;
  const ygoCtx = { ygYM: "2027", yearGoals: [
    { id: "a", yr: 2026, text: "今年", archived: false },
    { id: "b", yr: 2027, text: "明年", archived: false },
    { id: "c", yr: 2027, text: "明年归档", archived: true }
  ] };
  const list2027 = ygo.call(ygoCtx);
  ok(list2027.length === 1 && list2027[0].id === "b", "yearGoalsOfYear 按 ygYM 过滤对应年份且排除已归档", list2027.map((g) => g.id));
  ygoCtx.ygYM = "2026";
  ok(ygo.call(ygoCtx).length === 1 && ygo.call(ygoCtx)[0].id === "a", "切回 2026 只看 2026 年目标", ygo.call(ygoCtx).map((g) => g.id));
  const canAdd = LifeMixin.computed.canAddYear;
  ok(canAdd.call({ yearGoalsOfYear: new Array(9).fill({}), MAX_YEAR_GOALS: 10 }) === true, "所选年份 9 个时还能再加（上限 10）");
  ok(canAdd.call({ yearGoalsOfYear: new Array(10).fill({}), MAX_YEAR_GOALS: 10 }) === false, "所选年份满 10 个时不能再加");

  const yearCtx = () => {
    const calls = { save: 0, flash: [], err: [] };
    const ctx = {
      thisYear: "2026", ygYM: "2026", yearAdding: true, ygf: { text: "草稿" }, yearGoals: [],
      yearGoalsOfYear: [], MAX_YEAR_GOALS: 10,
      saveYearGoals() { calls.save++; }, flash(m) { calls.flash.push(m); }, flashErr(m) { calls.err.push(m); },
      askPrompt: async () => "新内容", calls
    };
    ["setGoalYear", "shiftGoalYear", "addYearGoal", "editYearGoal"].forEach((k) => { ctx[k] = LifeMixin.methods[k]; });
    return ctx;
  };
  let yctx = yearCtx();
  yctx.shiftGoalYear(-1);
  ok(yctx.ygYM === "2026", "年度目标年份不能往回切到今年之前");
  yctx.shiftGoalYear(1);
  ok(yctx.ygYM === "2027" && yctx.yearAdding === false && yctx.ygf.text === "", "切到下一年 2027 并收起 / 清空未提交的添加草稿");
  for (let i = 0; i < 10; i++) yctx.shiftGoalYear(1);
  ok(yctx.ygYM === "2031", "年份切换上限为今年 + 5（2026 → 2031）", yctx.ygYM);
  yctx.setGoalYear(2026);
  ok(yctx.ygYM === "2026", "回到今年");

  yctx = yearCtx();
  yctx.ygf.text = "";
  yctx.addYearGoal();
  ok(yctx.yearGoals.length === 0 && yctx.calls.err.length === 1, "添加年度目标空内容被拒");
  yctx = yearCtx();
  yctx.ygYM = "2027";
  yctx.ygf.text = " 写完论文 ";
  yctx.addYearGoal();
  ok(yctx.yearGoals.length === 1 && yctx.yearGoals[0].yr === 2027 && yctx.yearGoals[0].text === "写完论文", "在 2027 下添加的年度目标 yr 写入 2027", yctx.yearGoals[0]);
  yctx = yearCtx();
  yctx.ygYM = "2027";
  yctx.yearGoalsOfYear = new Array(10).fill({});
  yctx.ygf.text = "第 11 个";
  yctx.addYearGoal();
  ok(yctx.yearGoals.length === 0 && yctx.calls.err.length === 1 && /10/.test(yctx.calls.err[0]), "所选年份满 10 个时拒绝添加并提示上限", yctx.calls.err[0]);

  yctx = yearCtx();
  yctx.yearGoals = [{ id: "g1", yr: 2027, text: "旧内容" }];
  await yctx.editYearGoal("g1");
  ok(yctx.yearGoals[0].text === "新内容" && yctx.calls.save === 1 && /新内容/.test(yctx.calls.flash[0] || ""), "editYearGoal 修改目标内容并落库");
  yctx = yearCtx();
  yctx.yearGoals = [{ id: "g1", yr: 2027, text: "旧内容" }];
  yctx.askPrompt = async () => null;
  await yctx.editYearGoal("g1");
  ok(yctx.yearGoals[0].text === "旧内容" && yctx.calls.save === 0, "editYearGoal 取消（null）不改内容不落库");

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
})();

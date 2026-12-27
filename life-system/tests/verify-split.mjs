/* verify-split.mjs — 校验 app.js 拆分完整性
 * 对比旧 app.js（app.js.bak）与新结构（app.js + mixins）暴露的方法/计算属性/data 键，
 * 找出「缺失」或「跨文件方法重名冲突」。
 * 运行：node verify-split.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
/* 与 index.html 实际加载、app.js mixins:[...] 装配的 7 个 mixin 保持一致；
 * 新增 mixin 时必须同步登记到这里，否则跨文件重名冲突不会被守卫发现。 */
const files = {
  bak: readFileSync(path.join(ROOT, "tests", "fixtures", "app.js.bak"), "utf8"),
  app: readFileSync(path.join(ROOT, "js", "ui", "app.js"), "utf8"),
  life: readFileSync(path.join(ROOT, "js", "ui", "app-life.mixin.js"), "utf8"),
  review: readFileSync(path.join(ROOT, "js", "ui", "app-review.mixin.js"), "utf8"),
  fin: readFileSync(path.join(ROOT, "js", "ui", "app-finance.mixin.js"), "utf8"),
  shop: readFileSync(path.join(ROOT, "js", "ui", "app-shop.mixin.js"), "utf8"),
  anni: readFileSync(path.join(ROOT, "js", "ui", "app-anniversary.mixin.js"), "utf8"),
  dash: readFileSync(path.join(ROOT, "js", "ui", "app-dashboard.mixin.js"), "utf8"),
  health: readFileSync(path.join(ROOT, "js", "ui", "app-health.mixin.js"), "utf8")
};

/* 提取键：methods → { methods: Set, data: Set } */
/* methods：方法/计算属性简写 `name(...) {`（缩进 4-6 空格）
 * data：data() 返回对象的顶层键（缩进 6-10 空格，冒号结尾，值非方法）
 * 控制流关键字（if / for / while …）同样长成 `name(...) {`，不是方法，必须排除，
 * 否则拆出更多 mixin 后会被误判成「跨文件方法重名」。 */
const KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "return", "else", "do"]);
function extractKeys(src) {
  const methods = new Set();
  const data = new Set();
  const re = /^\s{4,6}(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{\s*$/gm;
  const re2 = /^\s{6,10}([A-Za-z_$][\w$]*)\s*:\s*(?:\{|E\.|S\.|String|\[\]|\d|false|true|null|"|\[|window|location|this\.|today|function|new)/gm;
  let m;
  while ((m = re.exec(src))) if (!KEYWORDS.has(m[1])) methods.add(m[1]);
  while ((m = re2.exec(src))) data.add(m[1]);
  return { methods, data };
}

const oldKeys = extractKeys(files.bak);
const perFile = {
  life: extractKeys(files.life),
  review: extractKeys(files.review),
  fin: extractKeys(files.fin),
  shop: extractKeys(files.shop),
  anni: extractKeys(files.anni),
  dash: extractKeys(files.dash),
  health: extractKeys(files.health),
  app: extractKeys(files.app)
};
const allNew = new Set([
  ...perFile.life.methods, ...perFile.life.data,
  ...perFile.review.methods, ...perFile.review.data,
  ...perFile.fin.methods, ...perFile.fin.data,
  ...perFile.shop.methods, ...perFile.shop.data,
  ...perFile.anni.methods, ...perFile.anni.data,
  ...perFile.dash.methods, ...perFile.dash.data,
  ...perFile.health.methods, ...perFile.health.data,
  ...perFile.app.methods, ...perFile.app.data
]);

/* 已知有意移除（架构演进，非遗漏）：
 * pages —— 旧顶部 tab 数组，v3 改为侧边栏 navGroups + 单个 page 字符串
 * pageMeta / search / searchFocus / searchResults / blurSearch —— 顶部标语栏与其全局搜索框已整体移除
 * _ensureWdFit / _stopWdFit / fitWd / wealthLoaded / wdH —— 理财改内联组件后，iframe 测高机制整体废弃
 * streak —— 习惯展示口径换成强度分（Loop 指数衰减）后，overview 不再返回连续天数；
 *           连续天数仍由 Engine.calcStreak 保留给积分里程碑（7/30/100 天）
 * showSettings —— 设置从弹层改为嵌入页 page='mine' 后移除
 * toggleActive / restoreAndActivateHabit —— 习惯按滴答清单收敛为「进行中 / 已归档」两态后移除（归档区一键恢复即可）
 * 体检第二轮死方法清理（2026-12-22，全仓 grep 零引用 + 模板/测试无断言）：
 * checkinRate / recentWeeks / ringStats / monthDots / fmtMoney / focusAdd —— 旧版单体遗留，拆分后无调用方
 * 复盘页「生活趣事」独立卡片下线（2026-12-26，趣事并入周复盘第 4 项 weekSummaries[wk].fun）：
 *   funList / addFun / removeFun / funEvents / ff / funFilter / tags（旧 ed.tags 编辑态）—— 有意移除，旧 fun_events 表只读归档
 * */
const KNOWN_REMOVED = new Set([
  "pages",
  "pageMeta", "search", "searchFocus", "searchResults", "blurSearch",
  "syncToObsidian", "syncState", "syncBusy",
  "_ensureWdFit", "_stopWdFit", "fitWd", "wealthLoaded", "wdH",
  "streak",
  "showSettings",
  "toggleActive",
  "checkinRate", "recentWeeks", "ringStats", "monthDots", "fmtMoney", "focusAdd",
  "funList", "addFun", "removeFun", "funEvents", "ff", "funFilter", "tags"
]);
const missing = [...oldKeys.methods, ...oldKeys.data].filter((k) => !allNew.has(k) && !KNOWN_REMOVED.has(k));
/* 真冲突 = 同一个方法名在两个及以上文件出现（data() 是各 mixin 生命周期钩子，排除） */
const conflicts = [];
const OWNERS = ["life", "review", "fin", "shop", "anni", "dash", "health", "app"];
for (const k of new Set(OWNERS.flatMap((f) => [...perFile[f].methods]))) {
  if (k === "data" || k === "mounted") continue;
  const owners = OWNERS.filter((f) => perFile[f].methods.has(k));
  if (owners.length > 1) conflicts.push(k + "(" + owners.join("+") + ")");
}

console.log("旧版键数:", oldKeys.methods.size + oldKeys.data.size, "| 新版键数:", allNew.size);
if (missing.length) {
  console.log("\n✗ 缺失（旧版有、新版没有）:", missing.join(", "));
} else {
  console.log("\n✓ 无缺失键");
}
if (conflicts.length) {
  console.log("✗ 跨文件方法重名（真冲突）:", conflicts.join(", "));
} else {
  console.log("✓ 无跨文件方法重名");
}
process.exit(missing.length || conflicts.length ? 1 : 0);

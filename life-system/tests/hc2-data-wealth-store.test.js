/* hc2-data-wealth-store.test.js — 体检第二轮线索2：wealth-store 根因规范化
 * 修前残余：
 *  1) settings.dripPlan=null 经 Object.assign 覆盖默认对象，模板读 .enabled/.target 崩（UI 层在兜）；
 *  2) settings.dripPlan 半成品对象（只给 enabled）整体替换默认，丢 target/daily；
 *  3) 数组元素级脏数据（[null, "x", 1]）原样返回，UI 取 p.code 崩。
 * 修后：load 读入口对 filter/dripPlan 深合并默认、数组只保留普通对象元素。
 * 运行：node tests/hc2-data-wealth-store.test.js
 */
"use strict";

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* wealth-store.js 是 IIFE，末尾 })(window)；node 下先造 window 与内存 localStorage */
globalThis.window = globalThis;
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); }
};
require("../js/data/wealth-store.js");
const W = globalThis.WDStore;
ok(!!W, "WDStore 已挂载");

function setRaw(key, obj) { mem.set("wd_" + key, JSON.stringify(obj)); }
function load(key) { return W.load(key); }

/* 1. dripPlan=null 不再覆盖默认对象 */
mem.clear();
setRaw("settings", { baseB: 600, dripPlan: null });
let s = load("settings");
ok(s.baseB === 600, "dripPlan=null 时其它字段保留");
ok(s.dripPlan && typeof s.dripPlan === "object" && s.dripPlan.enabled === false &&
  s.dripPlan.target === "纳指100" && s.dripPlan.daily === null,
  "dripPlan=null 回退完整默认对象", s.dripPlan);

/* 2. dripPlan 半成品对象逐键补齐，不整体替换 */
setRaw("settings", { dripPlan: { enabled: true, daily: 100 } });
s = load("settings");
ok(s.dripPlan.enabled === true && s.dripPlan.daily === 100 && s.dripPlan.target === "纳指100",
  "dripPlan 部分字段与默认合并（target 补默认）", s.dripPlan);

/* 3. dripPlan 脏类型（字符串/数组）回退默认 */
for (const bad of ["x", [1, 2], 123]) {
  setRaw("settings", { dripPlan: bad });
  s = load("settings");
  ok(s.dripPlan && s.dripPlan.target === "纳指100" && s.dripPlan.enabled === false,
    "dripPlan=" + JSON.stringify(bad) + " 回退默认对象", s.dripPlan);
}

/* 4. filter 深合并回归（第一轮已修，固化防回归） */
setRaw("settings", { filter: { qdii: false } });
s = load("settings");
ok(s.filter.qdii === false && s.filter.lt500 === true && s.filter.dingtou === true,
  "filter 缺省字段补默认", s.filter);
setRaw("settings", { filter: null });
s = load("settings");
ok(s.filter && s.filter.lt500 === true, "filter=null 回退默认对象");

/* 5. settings 整体脏类型回退默认 */
for (const bad of [[1, 2], "str", 123, null]) {
  setRaw("settings", bad);
  s = load("settings");
  ok(s && s.baseB === 500 && s.dripPlan.target === "纳指100" && s.filter.lt500 === true,
    "settings=" + JSON.stringify(bad) + " 回退完整默认");
}

/* 6. 数组元素级规范化：只保留普通对象 */
setRaw("positions", [null, "x", 123, { id: "p1", name: "持仓A" }, undefined]);
let pos = load("positions");
ok(Array.isArray(pos) && pos.length === 1 && pos[0].id === "p1", "positions 过滤非对象元素", pos);

setRaw("trades", [{ id: "t1" }, null, "junk"]);
ok(load("trades").length === 1 && load("trades")[0].id === "t1", "trades 过滤非对象元素");

setRaw("scores", [1, { id: "s1", score: 80 }, null]);
ok(load("scores").length === 1 && load("scores")[0].id === "s1", "scores 过滤非对象元素");

/* 7. 顶层非数组仍回退空数组（第一轮行为不回归） */
setRaw("positions", { not: "array" });
ok(Array.isArray(load("positions")) && load("positions").length === 0, "positions 对象回退 []");
setRaw("trades", "not-json{");
ok(Array.isArray(load("trades")) && load("trades").length === 0, "trades 坏 JSON 回退 []");

/* 8. meta / manual 对象键脏类型回退 */
setRaw("meta", [1, 2]);
ok(load("meta") && typeof load("meta") === "object" && !Array.isArray(load("meta")), "meta 数组回退默认对象");
setRaw("manual", "str");
ok(load("manual") && typeof load("manual") === "object" && !Array.isArray(load("manual")), "manual 字符串回退默认对象");

/* 9. 默认值隔离：改返回对象不污染 defaults */
mem.clear();
const a = load("settings");
a.dripPlan.enabled = true;
a.filter.lt500 = false;
const b = load("settings");
ok(b.dripPlan.enabled === false && b.filter.lt500 === true, "每次 load 返回深拷贝，改返回值不污染默认");

/* 10. importAll 顶层校验通过后，load 读入口仍规范化脏元素/嵌套 */
mem.clear();
const okImport = W.importAll({
  positions: [null, { id: "p1" }],
  trades: [],
  scores: [],
  settings: { dripPlan: null, filter: null },
  meta: {},
  manual: {}
});
ok(okImport === true, "importAll 顶层类型合法即写入（元素/嵌套由 load 兜底）");
const loadedPos = load("positions");
ok(loadedPos.length === 1 && loadedPos[0].id === "p1", "导入脏元素后 load 规范化 positions");
const loadedSet = load("settings");
ok(loadedSet.dripPlan && loadedSet.dripPlan.target === "纳指100" && loadedSet.filter.lt500 === true,
  "导入 dripPlan/filter=null 后 load 补默认");

/* 11. save/load 往返 */
mem.clear();
W.save("positions", [{ id: "p9", name: "往返" }]);
ok(load("positions")[0].name === "往返", "save/load positions 往返");
ok(load("meta").positionsUpdatedAt === new Date().toISOString().slice(0, 10), "save positions 同步更新 meta 日期");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

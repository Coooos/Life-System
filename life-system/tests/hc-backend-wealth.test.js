/* hc-backend-wealth.test.js — 后端/数据域体检：wealth-store 本地存储层回归
 * 运行：node tests/hc-backend-wealth.test.js
 * 覆盖：
 *  1. importAll 先全量校验类型再写：缺 positions / trades 为对象 / settings 为数组都拒绝，且不写任何键（原子性）；
 *  2. load 对脏类型（对象/坏 JSON/数组 settings）回退默认，避免 UI .filter 崩溃；
 *  3. settings 深合并 filter 默认值；
 *  4. loadSeed 追加并置 seedLoaded（既有行为不回归）。
 */
"use strict";

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 构造浏览器全局：wealth-store.js 是 IIFE，直接挂 global.WDStore */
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

/* 1. 合法完整备份导入 */
mem.clear();
const full = {
  version: 1,
  positions: [{ id: "p1", name: "持仓A" }],
  trades: [{ id: "t1", op: "买入" }],
  scores: [],
  settings: { baseB: 600 },
  meta: { seedLoaded: true },
  manual: { x: 1 }
};
ok(W.importAll(full) === true, "合法备份导入返回 true");
ok(JSON.parse(mem.get("wd_positions"))[0].name === "持仓A", "positions 已写入");
ok(JSON.parse(mem.get("wd_settings")).baseB === 600, "settings 已写入");
ok(JSON.parse(mem.get("wd_manual")).x === 1, "manual 已写入");

/* 2. 缺 positions 拒绝且不动旧数据 */
mem.clear();
mem.set("wd_positions", JSON.stringify([{ id: "old" }]));
let threw = false;
try { W.importAll({ trades: [] }); } catch (e) { threw = true; }
ok(threw, "缺 positions 抛错");
ok(JSON.parse(mem.get("wd_positions"))[0].id === "old", "缺 positions 时不覆盖旧 positions");

/* 3. trades 为对象：拒绝且 positions 也不能被写一半（先校验后写） */
mem.clear();
mem.set("wd_positions", JSON.stringify([{ id: "old" }]));
threw = false;
try { W.importAll({ positions: [{ id: "new" }], trades: { "2026-01": [] } }); } catch (e) { threw = true; }
ok(threw, "trades 非数组抛错");
ok(JSON.parse(mem.get("wd_positions"))[0].id === "old", "校验失败时 positions 未被部分写入");
ok(!mem.has("wd_trades"), "校验失败时 trades 未写入");

/* 4. settings 为数组拒绝 */
threw = false;
try { W.importAll({ positions: [], settings: [1, 2] }); } catch (e) { threw = true; }
ok(threw, "settings 非对象抛错");

/* 5. 根节点为数组/非对象拒绝 */
threw = false;
try { W.importAll([]); } catch (e) { threw = true; }
ok(threw, "根节点为数组抛错");

/* 6. load 脏类型兜底 */
mem.clear();
mem.set("wd_trades", JSON.stringify({ not: "array" }));
ok(Array.isArray(W.load("trades")) && W.load("trades").length === 0, "trades 存成对象时回退空数组");

mem.set("wd_positions", "not-json{");
ok(Array.isArray(W.load("positions")) && W.load("positions").length === 0, "positions 坏 JSON 回退空数组");

mem.set("wd_scores", JSON.stringify("string"));
ok(Array.isArray(W.load("scores")), "scores 存成字符串时回退空数组");

mem.set("wd_meta", JSON.stringify([1, 2]));
ok(W.load("meta") && typeof W.load("meta") === "object" && !Array.isArray(W.load("meta")), "meta 存成数组时回退默认对象");

/* 7. settings 合并默认 filter */
mem.clear();
mem.set("wd_settings", JSON.stringify({ baseB: 700, filter: { qdii: false } }));
const s = W.load("settings");
ok(s.baseB === 700 && s.filter.qdii === false && s.filter.lt500 === true && s.filter.dingtou === true, "settings 缺省 filter 字段补默认", s.filter);

mem.set("wd_settings", JSON.stringify([1, 2]));
const s2 = W.load("settings");
ok(s2.baseB === 500 && s2.filter.lt500 === true, "settings 脏类型回退默认");

/* 8. loadSeed 追加 + seedLoaded */
mem.clear();
const n = W.loadSeed({ snapshotDate: "2026-01-01", positions: [{ name: "示例A" }], trades: [{ op: "买入" }] });
ok(n === 1, "loadSeed 返回追加持仓数");
ok(W.load("positions").length === 1 && W.load("trades").length === 1, "seed 持仓与流水各追加一条");
ok(W.load("meta").seedLoaded === true && W.load("meta").seedDate === "2026-01-01", "seedLoaded/seedDate 已置位");
/* 再调一次会再追加（手动按钮语义；自动路径由 UI seedLoaded 守卫，这里只固化底层行为） */
W.loadSeed({ positions: [{ name: "示例B" }], trades: [] });
ok(W.load("positions").length === 2, "loadSeed 底层为追加语义（去重由调用方负责）");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

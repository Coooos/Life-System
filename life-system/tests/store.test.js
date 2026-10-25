/* store.test.js — store.importAll 数据校验单元测试（node 直跑，mock localStorage）
 * 运行：node store.test.js
 */
"use strict";

/* mock localStorage（内存版） */
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
  clear: () => { for (const k in mem) delete mem[k]; }
};
global.window = global; // store.js 的 IIFE 挂到 global
global.Logger = { debug(){}, info(){}, warn(){}, error(){}, setLevel(){} };

require("../js/rules-config.js");
require("../js/store.js");
const Store = global.Store;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function throws(fn) { try { fn(); return false; } catch (e) { return true; } }

/* ---- 0. 主题设置兼容旧数据与非法值 ---- */
ok(Store.load("settings").theme === "light", "旧设置默认使用浅色主题");
Store.importAll({ habits: [], settings: { theme: "dark" } });
ok(Store.load("settings").theme === "dark", "合法深色主题可导入");
Store.importAll({ habits: [], settings: { theme: "sepia" } });
ok(Store.load("settings").theme === "light", "非法主题值回退为浅色");

/* ---- 1. 合法数据导入成功并写入 ---- */
const good = {
  habits: [{ id: "h1", name: "早睡", group: "健康", active: true }],
  habitLogs: { h1: { "2026-09-01": true } },
  transactions: [{ id: "t1", date: "2026-09-01", type: "out", category: "餐饮", amount: 45.5, note: "" }],
  budgets: { "2026-09": 2000 },
  settings: { weekDims: ["健康"], outCats: ["餐饮"], inCats: ["工资"], weights: { week: 60, goal: 20, habit: 20 } }
};
ok(Store.importAll(good) === true, "合法数据导入成功");
ok(JSON.parse(mem["ls_habits"])[0].id === "h1", "habits 已写入 localStorage");
ok(JSON.parse(mem["ls_transactions"])[0].amount === 45.5, "transactions 已写入");

/* ---- 2. 缺 habits → 拒绝 ---- */
ok(throws(() => Store.importAll({ transactions: [] })), "缺 habits 被拒绝");

/* ---- 3. transactions 字段类型错误 → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [], transactions: [{ id: "t", date: 12345, type: "out", amount: "10" }] })), "transactions 字段类型错误被拒绝");

/* ---- 4. habits 元素缺 id/name → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [{ group: "健康" }] })), "habits 元素缺 id/name 被拒绝");

/* ---- 5. 对象型 key 传成数组 → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [], goals: [] })), "goals 传数组被拒绝");

/* ---- 6. 非对象数据 → 拒绝 ---- */
ok(throws(() => Store.importAll(null)), "null 被拒绝");
ok(throws(() => Store.importAll("x")), "字符串被拒绝");

/* ---- 7. yearGoals：新增键，老备份缺省可导入；存在则须为数组且元素有 id/text ---- */
ok(Store.importAll({ habits: [] }) === true, "老备份（无 yearGoals 键）仍可导入");
ok(throws(() => Store.importAll({ habits: [], yearGoals: {} })), "yearGoals 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], yearGoals: [{ id: "y" }] })), "yearGoals 元素缺 text 被拒绝");
const withYg = { habits: [], yearGoals: [{ id: "y1", text: "读完 24 本书", done: true }] };
ok(Store.importAll(withYg) === true, "合法 yearGoals 导入成功");
ok(JSON.parse(mem["ls_yearGoals"])[0].text === "读完 24 本书", "yearGoals 已写入 localStorage");

/* ---- 8. 积分三键默认值 ---- */
ok(Array.isArray(Store.defaults.pointLogs) && Store.defaults.pointLogs.length === 0, "pointLogs 默认空数组");
ok(Array.isArray(Store.defaults.shopItems) && Array.isArray(Store.defaults.redemptions), "shopItems/redemptions 默认空数组");

/* ---- 9. 积分三键必须为数组 ---- */
ok(throws(() => Store.importAll({ habits: [], pointLogs: {} })), "pointLogs 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: {} })), "shopItems 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], redemptions: {} })), "redemptions 传对象被拒绝");

/* ---- 10. pointLogs / shopItems 元素字段校验 ---- */
ok(throws(() => Store.importAll({ habits: [], pointLogs: [{ points: 5 }] })), "pointLogs 元素缺 source 被拒绝");
ok(throws(() => Store.importAll({ habits: [], pointLogs: [{ source: "checkin", points: "1" }] })), "pointLogs points 非数字被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: [{ cost: 10 }] })), "shopItems 元素缺 name 被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: [{ name: "奶茶", cost: "10" }] })), "shopItems cost 非数字被拒绝");

/* ---- 11. 合法积分三键导入并写入 ---- */
const withShop = {
  habits: [],
  pointLogs: [{ id: "p1", date: "2026-09-27", kind: "earn", source: "checkin", points: 1, ref: "h1@2026-09-27", note: "" }],
  shopItems: [{ id: "d-milktea", name: "奶茶", cost: 10, cat: "放松" }],
  redemptions: [{ id: "r1", date: "2026-09-27", itemId: "d-milktea", name: "奶茶", cost: 10 }]
};
ok(Store.importAll(withShop) === true, "合法积分三键导入成功");
ok(JSON.parse(mem["ls_pointLogs"])[0].source === "checkin", "pointLogs 已写入 localStorage");
ok(JSON.parse(mem["ls_shopItems"])[0].cost === 10, "shopItems 已写入 localStorage");
ok(JSON.parse(mem["ls_redemptions"])[0].itemId === "d-milktea", "redemptions 已写入 localStorage");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

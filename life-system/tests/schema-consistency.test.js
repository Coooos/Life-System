/* schema-consistency.test.js — 表结构 / 集合映射 / 默认值 / 迁移登记 四方一致性
 * 运行：node tests/schema-consistency.test.js
 * 目的：把「加表加字段要三处齐改」「RULES.KEYS 与 defaults 成对」从文档约束固化成断言。
 *       任何一处漏改，这里直接红，不再靠人记。
 */
"use strict";

const S = require("../db/schema.js");
const { LifeDb } = require("../db/index.js");
const RULES = require("../js/core/rules-config.js");

/* store.js 是挂到 window 的 IIFE，需要最小 mock 才能 require（同 store.test.js） */
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
  clear: () => { for (const k in mem) delete mem[k]; }
};
global.window = global;
global.Logger = { debug(){}, info(){}, warn(){}, error(){}, setLevel(){} };
require("../js/domain/tasks.js");
require("../js/data/store.js");
const Store = global.Store;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 内部表：不进 COLLECTIONS（不走前端整表替换），允许不在映射里 */
const INTERNAL_TABLES = ["record_metadata", "audit_log", "schema_meta"];
/* 故意不进 RULES.KEYS 的集合（只由脚本写，见 db/schema.js 注释） */
const KEYS_EXCEPTIONS = ["aiReviews"];
const LIFECYCLE_COLS = ["created_at", "updated_at", "deleted_at"];

const db = new LifeDb(":memory:").open();
const tables = db.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
  .map((r) => r.name).filter((n) => !n.startsWith("sqlite_"));
const tableCols = {};
for (const t of tables) tableCols[t] = db.db.prepare("PRAGMA table_info(" + t + ")").all().map((c) => c.name);

/* ---- 1. COLLECTIONS 每个字段都落在真实表列上 ---- */
const problems = [];
const mappedTables = new Set();
const coveredByTable = {}; // table -> Set(已被 COLLECTIONS 覆盖的列)
for (const [key, c] of Object.entries(S.COLLECTIONS)) {
  mappedTables.add(c.table);
  if (!tableCols[c.table]) { problems.push(key + ": 表 " + c.table + " 不存在"); continue; }
  const cols = tableCols[c.table];
  const covered = new Set();
  if (c.kind === "kv") {
    if (!cols.includes("key") || !cols.includes("value")) problems.push(key + ": kv 表缺 key/value 列");
    coveredByTable[c.table] = covered;
    continue;
  }
  if (c.kind === "nested") {
    for (const f of ["outer", "inner", "valueCol"]) {
      if (!c[f] || !cols.includes(c[f])) problems.push(key + ": nested 的 " + f + "=" + c[f] + " 不在表 " + c.table);
      else covered.add(c[f]);
    }
    if (c.nums) for (const n of c.nums) if (n !== c.valueCol) problems.push(key + ": nested nums 里的 " + n + " 不是 valueCol");
    coveredByTable[c.table] = covered;
    continue;
  }
  if (c.keyCol) {
    if (!cols.includes(c.keyCol)) problems.push(key + ": keyCol " + c.keyCol + " 不在表 " + c.table);
    else covered.add(c.keyCol);
  }
  if (c.valueCol) {
    if (!cols.includes(c.valueCol)) problems.push(key + ": valueCol " + c.valueCol + " 不在表 " + c.table);
    else covered.add(c.valueCol);
  }
  const frontFields = c.cols || [];
  if (["rows", "mapList", "mapObj"].includes(c.kind) && frontFields.length === 0) problems.push(key + ": " + c.kind + " 没有 cols");
  for (const f of frontFields) {
    const dbCol = (c.colMap && c.colMap[f]) || f;
    if (!cols.includes(dbCol)) problems.push(key + ": 字段 " + f + " → 列 " + dbCol + " 不在表 " + c.table);
    else covered.add(dbCol);
  }
  if (c.colMap) {
    for (const [f, dbc] of Object.entries(c.colMap)) {
      if (!frontFields.includes(f)) problems.push(key + ": colMap 的键 " + f + " 不在 cols 里");
      if (!cols.includes(dbc)) problems.push(key + ": colMap 指向不存在的列 " + dbc);
    }
  }
  for (const typ of ["bools", "nums"]) {
    for (const f of (c[typ] || [])) {
      if (frontFields.length && !frontFields.includes(f)) problems.push(key + ": " + typ + " 里的 " + f + " 不在 cols 里");
    }
  }
  coveredByTable[c.table] = covered;
}

/* ---- 2. 反向：表里的列都要有人管（生命周期列 / id / keyCol / valueCol 除外） ---- */
for (const [key, c] of Object.entries(S.COLLECTIONS)) {
  if (!tableCols[c.table]) continue;
  if (c.kind === "kv" || c.kind === "nested") continue;
  const covered = coveredByTable[c.table] || new Set();
  const unmapped = tableCols[c.table].filter((col) => !covered.has(col) && !LIFECYCLE_COLS.includes(col) && col !== "id");
  if (unmapped.length) problems.push(key + ": 表 " + c.table + " 有列没进 COLLECTIONS（写入会被静默丢弃）：" + unmapped.join(", "));
}

/* ---- 3. 每张业务表都必须在 COLLECTIONS 里有映射（内部表除外） ---- */
const unmappedTables = tables.filter((t) => !mappedTables.has(t) && !INTERNAL_TABLES.includes(t));
ok(unmappedTables.length === 0, "每张业务表都在 COLLECTIONS 里有映射", unmappedTables);

/* ---- 4. COLUMN_UPGRADES：每条登记都要对得上真表、真列、真映射 ---- */
const upgradeProblems = [];
for (const [t, arr] of Object.entries(S.COLUMN_UPGRADES)) {
  if (!tableCols[t]) { upgradeProblems.push("COLUMN_UPGRADES." + t + " 对应的表不存在"); continue; }
  const coll = Object.values(S.COLLECTIONS).find((c) => c.table === t);
  const covered = coveredByTable[t] || new Set();
  for (const u of arr) {
    if (!tableCols[t].includes(u.col)) upgradeProblems.push(t + "." + u.col + " 不在建表 DDL 里");
    if (!new RegExp("^\\s*" + u.col.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(u.ddl)) upgradeProblems.push("COLUMN_UPGRADES." + t + "." + u.col + " 的 ddl 与列名对不上");
    if (!coll) upgradeProblems.push("COLUMN_UPGRADES." + t + " 没有对应的 COLLECTIONS 映射");
    else if (coll.kind !== "kv" && coll.kind !== "nested" && !covered.has(u.col)) upgradeProblems.push("COLUMN_UPGRADES." + t + "." + u.col + " 没进 COLLECTIONS.cols（加了列但读写不管它）");
  }
}
ok(upgradeProblems.length === 0, "COLUMN_UPGRADES 的每条登记都对得上 DDL 与 COLLECTIONS", upgradeProblems);

/* ---- 5. RULES.KEYS ↔ COLLECTIONS ↔ Store.defaults 三方成对 ---- */
const ruleKeys = Object.keys(RULES.KEYS);
const collKeys = Object.keys(S.COLLECTIONS);
const defaultKeys = Object.keys(Store.defaults);
ok(ruleKeys.every((k) => collKeys.includes(k)), "RULES.KEYS 的每个键都在 COLLECTIONS 里", ruleKeys.filter((k) => !collKeys.includes(k)));
ok(ruleKeys.every((k) => defaultKeys.includes(k)), "RULES.KEYS 的每个键都在 store.defaults 里有默认值", ruleKeys.filter((k) => !defaultKeys.includes(k)));
ok(defaultKeys.every((k) => ruleKeys.includes(k)), "store.defaults 的每个键都登记在 RULES.KEYS 里", defaultKeys.filter((k) => !ruleKeys.includes(k)));
ok(collKeys.every((k) => ruleKeys.includes(k) || KEYS_EXCEPTIONS.includes(k)), "COLLECTIONS 的每个集合要么在 RULES.KEYS 里，要么在豁免名单里", collKeys.filter((k) => !ruleKeys.includes(k) && !KEYS_EXCEPTIONS.includes(k)));
ok(ruleKeys.every((k) => typeof RULES.KEYS[k] === "string" && RULES.KEYS[k].startsWith("ls_")), "RULES.KEYS 的值都以 ls_ 开头");

/* 默认值的形状要和集合 kind 对得上：rows 给数组，其余（nested / mapList / mapObj / mapScalar / kv）给对象 */
const shapeProblems = [];
for (const [k, c] of Object.entries(S.COLLECTIONS)) {
  if (!(k in Store.defaults)) continue;
  const v = Store.defaults[k];
  if (c.kind === "rows" && !Array.isArray(v)) shapeProblems.push(k + " 应为数组默认值");
  if (c.kind !== "rows" && (Array.isArray(v) || v === null || typeof v !== "object")) shapeProblems.push(k + " 应为对象默认值");
}
ok(shapeProblems.length === 0, "store.defaults 的形状与集合 kind 一致", shapeProblems);

/* ---- 汇总：1-2 的字段映射问题一起报 ---- */
ok(problems.length === 0, "COLLECTIONS 的字段与真实表列一一对得上（双向）", problems.slice(0, 12));

db.close();
console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
/* hc2-backend-store.test.js — 体检第二轮【前端数据层迁移标志】回归
 * 运行：node tests/hc2-backend-store.test.js
 * 覆盖：migrateLocalToDb 旧逻辑无论 /api/db/import 成功失败都打 ls_db_migrated_v1，
 * 部分集合失败 / HTTP 500 / ok:false 时失败集合被永久跳过且只有 debug 日志。
 * 修复后：只有 ok + 2xx + 无 failed 才打标；其余情况不打标，下次启动重试。
 * 每个场景清 require 缓存重新加载 store.js（IIFE 单例），保证 boot 只跑一次。
 */
"use strict";
const path = require("node:path");

const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
global.window = global;
global.location = { protocol: "http:" };
const warns = [];
global.Logger = { debug() {}, info() {}, warn(...a) { warns.push(a.join(" ")); }, error() {} };
require("../js/core/rules-config.js");
const R = global.RULES;
const STORE_PATH = require.resolve("../js/data/store.js");

function freshStore() {
  delete require.cache[STORE_PATH];
  global.Store = undefined;
  require(STORE_PATH);
  return global.Store;
}
function resetMem() {
  Object.keys(mem).forEach((k) => delete mem[k]);
  warns.length = 0;
}
function seedOldLocalData() {
  mem[R.KEYS.habits] = JSON.stringify([{ id: "old-h1", name: "旧习惯" }]);
}
function mockFetch(importResponse) {
  global.fetch = (url) => {
    if (url === "/api/db/all") {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, data: {}, revs: {} }) });
    }
    if (url === "/api/db/revs") {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, revs: {} }) });
    }
    if (url === "/api/db/import") return Promise.resolve(importResponse);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, rev: 1 }) });
  };
}
const importResp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

async function bootOnce() {
  const Store = freshStore();
  await Store.boot();
}

async function main() {
  /* A. 部分集合失败（200 + failed 明细）：不打标，warn 出失败集合 */
  resetMem(); seedOldLocalData();
  mockFetch(importResp(200, { ok: true, report: { habits: { error: "shape" } }, failedCount: 1, failed: [{ key: "habits", error: "shape" }] }));
  await bootOnce();
  ok(mem["ls_db_migrated_v1"] === undefined, "部分失败时不打迁移标志（下次重试）", mem["ls_db_migrated_v1"]);
  ok(warns.some((w) => /失败集合=habits/.test(w)), "warn 明确列出失败集合", warns);

  /* B. 全部成功：打标 */
  resetMem(); seedOldLocalData();
  mockFetch(importResp(200, { ok: true, report: { habits: { written: 1 } }, failedCount: 0, failed: [] }));
  await bootOnce();
  ok(mem["ls_db_migrated_v1"] === "1", "全部成功时打迁移标志", mem["ls_db_migrated_v1"]);

  /* C. HTTP 500 + ok:false：不打标 */
  resetMem(); seedOldLocalData();
  mockFetch(importResp(500, { ok: false, msg: "db busy" }));
  await bootOnce();
  ok(mem["ls_db_migrated_v1"] === undefined, "HTTP 500/ok:false 时不打标志", mem["ls_db_migrated_v1"]);
  ok(warns.some((w) => /db busy|HTTP 500/.test(w)), "warn 带服务端错误信息", warns);

  /* D. 网络失败（fetch reject）：不打标（旧行为回归锁定） */
  resetMem(); seedOldLocalData();
  global.fetch = (url) => {
    if (url === "/api/db/all") return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, data: {}, revs: {} }) });
    if (url === "/api/db/revs") return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, revs: {} }) });
    if (url === "/api/db/import") return Promise.reject(new Error("Failed to fetch"));
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, rev: 1 }) });
  };
  await bootOnce();
  ok(mem["ls_db_migrated_v1"] === undefined, "网络失败时不打标志（下次启动重试）", mem["ls_db_migrated_v1"]);

  /* E. 旧服务端无 failed 字段、但 report 内有 error：兼容识别，不打标 */
  resetMem(); seedOldLocalData();
  mockFetch(importResp(200, { ok: true, report: { habits: { error: "legacy" } } }));
  await bootOnce();
  ok(mem["ls_db_migrated_v1"] === undefined, "旧服务端 report 内 error 也能识别为失败、不打标", mem["ls_db_migrated_v1"]);

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

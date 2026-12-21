/* hc-backend-store.test.js — 后端/数据域体检：前端数据层回归
 * 运行：node tests/hc-backend-store.test.js
 * 覆盖：writeKey keepalive 必须按 UTF-8 字节数判断（中文载荷），不能用 UTF-16 码元长度。
 */
"use strict";

const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
global.window = global;
global.location = { protocol: "http:" };
global.Logger = { debug() {}, info() {}, warn() {}, error() {} };
require("../js/core/rules-config.js");
require("../js/data/store.js");
const Store = global.Store;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
  const requests = [];
  global.fetch = (url, options) => {
    if (url === "/api/db/all") {
      return Promise.resolve({ json: () => Promise.resolve({ ok: true, data: {}, revs: { habits: 0 } }) });
    }
    if (url === "/api/db/revs") {
      return Promise.resolve({ json: () => Promise.resolve({ ok: true, revs: { habits: 0 } }) });
    }
    requests.push({ url, options });
    return Promise.resolve({
      ok: true, status: 200,
      json: () => Promise.resolve({ ok: true, rev: 1 })
    });
  };

  await Store.boot();

  /* 20500 个汉字：UTF-16 码元约 20500（< 60000），UTF-8 字节约 61500（> 60000）。
   * 旧实现 payload.length < 60000 误判为小请求 → keepalive=true，浏览器会因超 64KB 拒绝。 */
  const cjk = "重".repeat(20500);
  Store.save("habits", [{ id: "h-big", name: cjk }]);
  await Store.flush();
  ok(requests.length === 1, "大中文载荷发出 1 个写请求", requests.length);
  const bigReq = requests[0];
  const bigBytes = Buffer.byteLength(bigReq.options.body, "utf8");
  ok(bigBytes > 60000 && bigReq.options.body.length < 60000, "夹具确实是「码元短、字节长」", {
    chars: bigReq.options.body.length, bytes: bigBytes
  });
  ok(bigReq.options.keepalive === false, "超 60KB UTF-8 字节的中文载荷不带 keepalive（避免浏览器直接 Failed to fetch）", bigReq.options.keepalive);

  /* 小载荷仍应带 keepalive（切页/关页时能写出去） */
  Store.save("habits", [{ id: "h-small", name: "跑步" }]);
  await Store.flush();
  const smallReq = requests[requests.length - 1];
  ok(smallReq !== bigReq && smallReq.options.keepalive === true, "小载荷保留 keepalive", smallReq && smallReq.options.keepalive);

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

/* store-save.test.js — 存储层数据库写入竞态与失败恢复测试 */
"use strict";

const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
global.window = global;
global.location = { protocol: "http:" };
global.Logger = { debug(){}, info(){}, warn(){}, error(){} };
require("../js/core/rules-config.js");
require("../js/data/store.js");
const Store = global.Store;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
  const requests = [];
  global.fetch = (url, options) => {
    if (url === "/api/db/all") return Promise.resolve({ json: () => Promise.resolve({ ok: true, data: {}, revs: { habits: 7 } }) });
    if (url === "/api/db/revs") return Promise.resolve({ json: () => Promise.resolve({ ok: true, revs: { habits: 7 } }) });
    const d = deferred();
    requests.push({ url, body: JSON.parse(options.body), deferred: d });
    return d.promise;
  };
  await Store.boot();

  Store.save("habits", [{ id: "h1", name: "旧值" }]);
  const firstFlush = Store.flush();
  await tick();
  ok(requests.length === 1, "flush 开始提交当前版本");
  ok(requests[0].body.baseRev === 7, "写入带上自己读到的版本号 baseRev", requests[0].body.baseRev);
  Store.save("habits", [{ id: "h1", name: "新值" }]);
  requests[0].deferred.resolve({ ok: true, status: 200 });
  await tick();
  ok(requests.length === 2, "请求进行中再次保存会顺序提交新版本", requests.length);
  ok(requests[1].body.value[0].name === "新值", "后续请求携带最新镜像");
  requests[1].deferred.resolve({ ok: true, status: 200 });
  ok(await firstFlush, "连续写入最终成功");
  ok(Store.getSaveState().state === "saved", "最后一个版本完成后状态为已保存", Store.getSaveState());

  Store.save("habits", [{ id: "h1", name: "重试值" }]);
  const failedFlush = Store.flush();
  await tick();
  requests[2].deferred.reject(new Error("offline"));
  ok(!(await failedFlush), "网络失败时 flush 返回失败");
  ok(Store.getSaveState().state === "failed", "失败状态可被 UI 查询", Store.getSaveState());
  const retry = Store.retrySave();
  await tick();
  requests[3].deferred.resolve({ ok: true, status: 200 });
  ok(await retry, "手动重试可恢复写入");
  ok(Store.getSaveState().state === "saved", "重试成功后回到已保存");

  /* 并发保护：服务端发现版本号变了 → 409，本地镜像换成服务端当前值，集合进入 stale 列表 */
  Store.save("habits", [{ id: "h1", name: "本地改动" }]);
  const staleFlush = Store.flush();
  await tick();
  requests[4].deferred.resolve({
    ok: false, status: 409,
    json: () => Promise.resolve({ ok: false, code: "stale", key: "habits", rev: 9, value: [{ id: "h1", name: "服务端值" }] })
  });
  ok(await staleFlush, "过期写入被拒绝后视为已同步");
  ok(Store.load("habits")[0].name === "服务端值", "镜像换成服务端当前值，不再静默覆盖");
  ok(Store.getSaveState().stale.includes("habits"), "过期集合出现在 stale 列表里");
  ok(Store.consumeStale().includes("habits") && Store.getSaveState().stale.length === 0, "UI 取走后 stale 列表清空");
  Store.save("habits", [{ id: "h1", name: "再次改动" }]);
  const afterStale = Store.flush();
  await tick();
  ok(requests[5].body.baseRev === 9, "同步后写入用上服务端最新版本号", requests[5].body.baseRev);
  requests[5].deferred.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, rev: 10 }) });
  ok(await afterStale, "同步后再次写入成功");
  Store.save("habits", [{ id: "h1", name: "第三次改动" }]);
  Store.flush();
  await tick();
  ok(requests[6].body.baseRev === 10, "写入成功后记住服务端返回的新版本号", requests[6].body.baseRev);
  requests[6].deferred.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, rev: 11 }) });

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

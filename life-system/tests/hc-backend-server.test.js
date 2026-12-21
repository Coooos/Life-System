/* hc-backend-server.test.js — 后端/数据域体检：HTTP 层回归
 * 运行：node tests/hc-backend-server.test.js
 * 覆盖：
 *  1. 静态托管不得下载 db/ 目录、.db/.bak 等敏感文件（个人数据/备份泄露）；
 *  2. /api/db/:key 的 baseRev 传非数字必须 400，不能跳过并发冲突校验；
 *  3. /api/finance/:ym 只允许 GET/POST，PUT/DELETE 返回 405 而不是被当 GET；
 *  4. 畸形百分号编码返回 400 而不是 500；
 *  5. /api/db/purge 的 days=null/布尔/非数字必须 400（不能被 + 强转成 0 误清全表）。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const zlib = require("node:zlib");
const { LifeDb } = require("../db/index.js");
const { ALL_KEYS } = require("../db/schema.js");
const { createServer } = require("../server.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-hc-server-"));
  fs.mkdirSync(path.join(dir, "db", "backups"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>t</title>", "utf8");
  fs.writeFileSync(path.join(dir, "app.js"), "console.log(1)", "utf8");
  /* 伪装成 SQLite 库与备份：若静态路由放行，GET 会拿到 200 + 二进制 */
  fs.writeFileSync(path.join(dir, "db", "life-system.db"), "SQLite format 3\u0000fake", "utf8");
  fs.writeFileSync(path.join(dir, "db", "backups", "life-system.db.bak-20261222"), "BAK", "utf8");
  fs.writeFileSync(path.join(dir, "fixture.db"), "SQLite format 3\u0000fake", "utf8");

  const dbPath = path.join(dir, "fixture-data.db");
  const db = new LifeDb(dbPath).open();
  const server = createServer({ root: dir, db, dbKeys: ALL_KEYS });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const get = async (route, init) => {
    const r = await fetch(base + route, init);
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch (e) { body = null; }
    return { status: r.status, body, text };
  };
  const post = (route, payload) => fetch(base + route, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  /* 裸请求：保留畸形百分号编码，避免 fetch/URL 规范化把 %zz 处理掉 */
  const rawGet = (rawPath) => new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: server.address().port, path: rawPath, method: "GET" }, (res) => {
      let chunks = "";
      res.on("data", (c) => (chunks += c));
      res.on("end", () => resolve({ status: res.statusCode, text: chunks }));
    });
    req.on("error", reject);
    req.end();
  });
  /* 裸请求保留响应头与二进制 Buffer（gzip 响应不能用 fetch，它会自动解压并摘掉 content-encoding） */
  const rawGetBuf = (rawPath, headers) => new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: server.address().port, path: rawPath, method: "GET", headers: headers || {} }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });

  try {
    /* 1. 静态敏感文件拦截 */
    let r = await get("/db/life-system.db");
    ok(r.status === 404, "db/ 下的 SQLite 库不能经静态路由下载（404）", r.status);
    r = await get("/db/backups/life-system.db.bak-20261222");
    ok(r.status === 404, "db/backups 下的备份不能下载（404）", r.status);
    r = await get("/fixture.db");
    ok(r.status === 404, "根目录 .db 文件按扩展名拦截（404）", r.status);
    r = await get("/app.js");
    ok(r.status === 200 && r.text.includes("console.log"), "正常前端资源仍可访问", r.status);
    r = await get("/index.html");
    ok(r.status === 200, "index.html 仍可访问", r.status);
    r = await get("/%2e%2e/%2e%2e/server.js");
    ok(r.status === 403 || r.status === 404, "编码路径穿越被拦截（403/404）", r.status);

    /* 2. baseRev 非法值 */
    r = await post("/api/db/habits", { value: [{ id: "h1", name: "跑步" }] });
    ok(r.status === 200, "先写入一条习惯", r.status);
    const revBefore = db.revision("habits");

    r = await post("/api/db/habits", { value: [{ id: "h2", name: "盲写" }], baseRev: "not-a-number" });
    ok(r.status === 400 && r.body && r.body.code === "bad_base_rev", "baseRev 非数字返回 400 且不跳过校验", r);
    ok(db.all().habits.length === 1 && db.all().habits[0].id === "h1", "非法 baseRev 没有写入", db.all().habits.map((h) => h.id));

    r = await post("/api/db/habits", { value: [{ id: "h2", name: "盲写" }], baseRev: {} });
    ok(r.status === 400 && r.body.code === "bad_base_rev", "baseRev 为对象返回 400", r.status);

    r = await post("/api/db/habits", { value: [{ id: "h1", name: "过期改" }], baseRev: revBefore - 1 });
    ok(r.status === 409 && r.body.code === "stale", "合法但过期的 baseRev 仍返回 409（并发保护不回归）", r.status);
    ok(db.all().habits[0].name === "跑步", "409 时数据不变", db.all().habits[0].name);

    /* 3. finance 方法语义 */
    r = await get("/api/finance/2026-12", { method: "DELETE" });
    ok(r.status === 405, "DELETE /api/finance/:ym 返回 405 而不是被当 GET", r.status);
    r = await get("/api/finance/2026-12");
    ok(r.status === 200 && r.body && r.body.exists === false, "GET /api/finance/:ym 仍正常返回摘要", r.status);

    /* 4. 畸形 URL 编码 → 400（旧实现 decodeURIComponent 抛错被外层兜成 500） */
    const badEnc = await rawGet("/api/db/%zz");
    ok(badEnc.status === 400, "畸形百分号编码返回 400 而非 500", badEnc.status);
    const badEnc2 = await rawGet("/api/db/%E0%A4");
    ok(badEnc2.status === 400, "截断的 UTF-8 百分号序列返回 400", badEnc2.status);

    /* 5. purge days 类型边界 */
    r = await post("/api/db/purge", { days: null });
    ok(r.status === 400, "purge days=null 返回 400（不能被 + 强转成 0 立即清空）", r.status);
    r = await post("/api/db/purge", { days: true });
    ok(r.status === 400, "purge days=true（布尔）返回 400", r.status);
    r = await post("/api/db/purge", { days: "abc" });
    ok(r.status === 400, "purge days=非数字字符串返回 400", r.status);
    r = await post("/api/db/purge", { days: 0 });
    ok(r.status === 200 && r.body && typeof r.body.purged === "object", "显式 days=0（立即清理）仍合法", r.status);
    r = await post("/api/db/purge", {});
    ok(r.status === 200, "缺省 days 走默认 30 仍合法", r.status);

    /* 6. POST /api/db/:key 的 value 形状校验：缺字段/null/原始类型不得被当空集合静默清空 */
    r = await post("/api/db/anniversaries", { value: [{ id: "a1", name: "生日", date: "2026-01-01" }] });
    ok(r.status === 200, "先写一条倒数日", r.status);
    r = await post("/api/db/anniversaries", {});
    ok(r.status === 400, "缺 value 字段返回 400（不能当空集合整表软删）", r.status);
    r = await post("/api/db/anniversaries", { value: null });
    ok(r.status === 400, "value=null 返回 400", r.status);
    r = await post("/api/db/anniversaries", { value: "oops" });
    ok(r.status === 400, "rows 集合 value 为字符串返回 400", r.status);
    r = await post("/api/db/habitLogs", { value: [] });
    ok(r.status === 400, "nested 集合 value 为数组返回 400", r.status);
    const after = await get("/api/db/anniversaries");
    ok(after.status === 200 && Array.isArray(after.body.value) && after.body.value.length === 1 && after.body.value[0].id === "a1",
      "非法写入后原数据完好", after.body);
    r = await post("/api/db/anniversaries", { value: [] });
    ok(r.status === 200, "显式 [] 是合法清空（200）", r.status);

    /* 7. /api/db/all 大 JSON 响应按 Accept-Encoding 走 gzip（boot 关键路径）；不带则返回原文 */
    db.replace("settings", { big: "甲".repeat(2000) });
    const gz = await rawGetBuf("/api/db/all", { "Accept-Encoding": "gzip" });
    ok(gz.status === 200 && gz.headers["content-encoding"] === "gzip",
      "/api/db/all 带 gzip 时返回 Content-Encoding: gzip", gz.headers["content-encoding"]);
    let gzJson = null;
    try { gzJson = JSON.parse(zlib.gunzipSync(gz.buf).toString("utf8")); } catch (e) { gzJson = null; }
    ok(!!gzJson && gzJson.ok === true && gzJson.data && gzJson.data.settings && gzJson.data.settings.big.length === 2000,
      "gzip 响应解压后是完整 JSON 且数据无损", gzJson && gzJson.data && gzJson.data.settings);
    const plain = await rawGetBuf("/api/db/all", {});
    ok(plain.status === 200 && !plain.headers["content-encoding"],
      "不带 Accept-Encoding 时返回未压缩原文", plain.headers["content-encoding"]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

/* server-http.test.js — 零依赖本地 HTTP API 集成测试 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { LifeDb } = require("../db/index.js");
const { ALL_KEYS } = require("../db/schema.js");
const { createServer } = require("../server.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function request(base, route, options = {}) {
  return fetch(base + route, options).then(async (r) => ({ status: r.status, body: await r.json() }));
}
function spoofHostRequest(port, route, host, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: route, method: "POST", headers: { Host: host, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { raw += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    req.on("error", reject);
    req.end(body);
  });
}
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-http-"));
  const vault = path.join(dir, "vault");
  fs.mkdirSync(vault);
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>test</title>", "utf8");
  const ledger = path.join(vault, "2026-10月度收支.md");
  fs.writeFileSync(ledger, "## 收入合计\n\n手写内容\n", "utf8");
  const dbPath = path.join(dir, "fixture.db");
  const db = new LifeDb(dbPath).open();
  const server = createServer({ root: dir, wdRoot: dir, db, dbKeys: ALL_KEYS });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    let r = await request(base, "/api/health");
    ok(r.status === 200 && r.body.ok, "健康检查正常");
    const staticResponse = await fetch(base + "/");
    ok(staticResponse.status === 200 && staticResponse.headers.get("content-type").startsWith("text/html"), "静态根目录使用注入的文件根路径");
    r = await request(base, "/api/health", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    ok(r.status === 405, "健康检查拒绝非 GET 方法");
    r = await request(base, "/api/db/habits", { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ value: [{ id: "h1", name: "跑步" }] }) });
    ok(r.status === 200 && db.all().habits[0].name === "跑步", "本地来源可写入数据库");
    r = await request(base, "/api/db/metadata?collection=habits");
    ok(r.status === 200 && r.body.metadata[0].source === "manual", "写入记录带有手动来源元数据");
    r = await request(base, "/api/db/diagnose");
    ok(r.status === 200 && r.body.report.integrity === "ok", "数据库诊断返回完整性结果");
    r = await request(base, "/api/db/backup", { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ keep: 2 }) });
    ok(r.status === 200 && r.body.backup && fs.existsSync(r.body.backup.file), "数据库备份成功并返回文件路径");
    r = await request(base, "/api/db/habits", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ value: [] }) });
    ok(r.status === 403 && db.all().habits.length === 1, "外部来源写入被拒绝且数据不变");
    r = await request(base, "/api/db/habits", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:9999" }, body: JSON.stringify({ value: [] }) });
    ok(r.status === 403 && db.all().habits.length === 1, "与服务端口不匹配的本机来源被拒绝");
    r = await spoofHostRequest(server.address().port, "/api/db/habits", "evil.example", JSON.stringify({ value: [] }));
    ok(r.status === 403 && db.all().habits.length === 1, "非本机 Host 写入被拒绝且数据不变");
    r = await request(base, "/api/db/habits", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
    ok(r.status === 400, "非法 JSON 返回 400");
    r = await request(base, "/api/db/purge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days: -1 }) });
    ok(r.status === 400, "非法清理参数返回 400");
    r = await request(base, "/api/db/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dump: [] }) });
    ok(r.status === 400, "非法导入结构返回 400");
    r = await request(base, "/api/db/habits", { method: "POST", headers: { "Content-Type": "application/json" }, body: "null" });
    ok(r.status === 400 && db.all().habits.length === 1, "空请求对象被拒绝且数据库不变");
    r = await request(base, "/api/report/2026-10", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir: vault, content: "月报正文" }) });
    ok(r.status === 200 && fs.readFileSync(path.join(vault, "2026-10月度复盘报告.md"), "utf8") === "月报正文", "报告写入成功");
    r = await request(base, "/api/finance/2026-10", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir: vault, transactions: [] }) });
    const backups = fs.readdirSync(path.join(vault, ".备份"));
    ok(r.status === 200 && backups.length === 1 && fs.readFileSync(path.join(vault, ".备份", backups[0]), "utf8").includes("手写内容"), "财务同步保留原文件备份");
    r = await request(base, "/api/finance/2026-13", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dir: vault }) });
    ok(r.status === 400, "非法月份被拒绝");
    const tooLarge = await fetch(base + "/api/db/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: "x".repeat(4 * 1024 * 1024 + 32) });
    ok(tooLarge.status === 413 && db.all().habits.length === 1, "超限请求返回 413 且数据库不变", { status: tooLarge.status, habits: db.all().habits.length });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

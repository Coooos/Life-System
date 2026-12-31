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
  ok(db.db.prepare("PRAGMA journal_mode").get().journal_mode === "wal", "HTTP 集成测试库运行在 WAL 模式");
  const server = createServer({ root: dir, db, dbKeys: ALL_KEYS });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    let r = await request(base, "/api/health");
    ok(r.status === 200 && r.body.ok, "健康检查正常");
    ok(typeof r.body.startedAt === "number" && r.body.startedAt <= Date.now(), "健康检查带服务启动时间 startedAt", r.body.startedAt);
    const staticResponse = await fetch(base + "/");
    ok(staticResponse.status === 200 && staticResponse.headers.get("content-type").startsWith("text/html"), "静态根目录使用注入的文件根路径");
    fs.writeFileSync(path.join(dir, "manifest.webmanifest"), JSON.stringify({ name: "生活系统" }), "utf8");
    const manifestResponse = await fetch(base + "/manifest.webmanifest");
    ok(manifestResponse.status === 200 && (manifestResponse.headers.get("content-type") || "").startsWith("application/manifest+json"), "PWA manifest 以 application/manifest+json 返回", manifestResponse.headers.get("content-type"));
    ok(manifestResponse.headers.get("cache-control") === "no-cache" && !!manifestResponse.headers.get("etag"), "manifest 沿用 no-cache + ETag");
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

    /* ---- 并发保护：版本号不一致的写入被拒绝，绝不静默覆盖 ---- */
    const port = server.address().port;
    const post = (route, body) => request(base, route, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body) });
    r = await request(base, "/api/db/revs");
    ok(r.status === 200 && typeof r.body.revs.habits === "number", "版本号接口可用");
    const revBefore = r.body.revs.habits;
    r = await post("/api/db/habits", { value: [{ id: "h1", name: "跑步改" }], baseRev: revBefore });
    ok(r.status === 200 && r.body.rev === revBefore + 1 && r.body.changed === true, "带正确版本号可写入并返回新版本号", r.body);
    r = await post("/api/db/habits", { value: [{ id: "h2", name: "早睡" }], baseRev: revBefore });
    ok(r.status === 409 && r.body.code === "stale" && Array.isArray(r.body.value) && r.body.value.length === 1 && r.body.value[0].name === "跑步改", "过期版本号的写入被拒绝并返回当前值", r.body);
    ok(db.all().habits.length === 1 && db.all().habits[0].name === "跑步改", "过期写入没有改动数据库");
    r = await post("/api/db/habits", { value: [{ id: "h1", name: "跑步改" }], baseRev: revBefore + 1 });
    ok(r.status === 200 && r.body.changed === false && r.body.rev === revBefore + 1, "内容没变的重复保存不涨版本号", r.body);
    r = await request(base, "/api/db/habits");
    ok(r.status === 200 && typeof r.body.rev === "number", "单集合读取带版本号");
    r = await request(base, "/api/db/all");
    ok(r.status === 200 && r.body.revs && typeof r.body.revs.habits === "number", "整库读取带各集合版本号");

    /* ---- 传输：ETag / 304 / gzip ---- */
    fs.writeFileSync(path.join(dir, "big.js"), "/*" + "x".repeat(8192) + "*/", "utf8");
    const rawGet = (route, headers) => new Promise((resolve, reject) => {
      const req = http.request({ hostname: "127.0.0.1", port, path: route, method: "GET", headers: headers || {} }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, size: Buffer.concat(chunks).length }));
      });
      req.on("error", reject);
      req.end();
    });
    const big = await rawGet("/big.js", { "Accept-Encoding": "gzip" });
    ok(big.status === 200 && big.headers["content-encoding"] === "gzip" && big.size < 1024, "大文本文件走 gzip 且体积明显变小", { encoding: big.headers["content-encoding"], size: big.size });
    const small = await rawGet("/", { "Accept-Encoding": "gzip" });
    ok(small.status === 200 && !small.headers["content-encoding"] && !!small.headers.etag, "小文件不压缩但带 ETag");
    const cached = await rawGet("/", { "If-None-Match": small.headers.etag });
    ok(cached.status === 304, "带 If-None-Match 命中 304", cached.status);
    const plain = await rawGet("/big.js", {});
    ok(plain.status === 200 && !plain.headers["content-encoding"], "不支持 gzip 的客户端拿到原文");

    /* ---- 备份列表与从备份恢复（设置页用，不靠命令行） ---- */
    r = await request(base, "/api/db/backups");
    ok(r.status === 200 && Array.isArray(r.body.backups) && r.body.backups.length >= 1 && r.body.backups[0].integrity === "ok", "备份列表可读且带完整性检查", r.body);
    const backupFile = r.body.backups[0].file;
    r = await post("/api/db/habits", { value: [{ id: "h9", name: "恢复前写入" }] });
    ok(r.status === 200 && db.all().habits.some((h) => h.id === "h9"), "恢复前写入了新数据");
    r = await post("/api/db/restore-file", { file: backupFile });
    ok(r.status === 200 && r.body.ok, "从备份恢复成功", r.body);
    ok(!db.all().habits.some((h) => h.id === "h9") && db.all().habits[0].name === "跑步", "恢复后数据回到备份时的状态", db.all().habits);
    r = await post("/api/db/restore-file", { file: path.join(dir, "outside.db") });
    ok(r.status === 400, "备份目录之外的文件被拒绝");
    r = await post("/api/db/restore-file", { file: path.join(path.dirname(backupFile), "missing.db") });
    ok(r.status === 404, "不存在的备份返回 404");
    r = await request(base, "/api/db/backups");
    ok(r.body.backups.some((b) => /before-restore-/.test(b.name)), "恢复前的当前库留有保护备份");

    /* ---- 本机优雅关闭接口：只接受 POST + 本机来源，触发注入的 shutdown 回调 ---- */
    let shutdownCalls = 0;
    server.requestShutdown = () => { shutdownCalls++; };
    r = await request(base, "/api/shutdown");
    ok(r.status === 405 && shutdownCalls === 0, "shutdown 只接受 POST");
    r = await request(base, "/api/shutdown", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: "{}" });
    ok(r.status === 403 && shutdownCalls === 0, "外部来源不能关闭服务");
    r = await spoofHostRequest(port, "/api/shutdown", "evil.example", "{}");
    ok(r.status === 403 && shutdownCalls === 0, "非本机 Host 不能关闭服务");
    r = await request(base, "/api/shutdown", { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: "{}" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    ok(r.status === 200 && r.body.ok && shutdownCalls === 1, "本机 POST /api/shutdown 触发优雅关闭回调", { status: r.status, shutdownCalls });
    delete server.requestShutdown;
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    /* 优雅关闭走 wal_checkpoint(TRUNCATE)，临时库目录不应残留 -wal/-shm */
    ok(!fs.existsSync(dbPath + "-wal") && !fs.existsSync(dbPath + "-shm"), "服务关闭并 checkpoint 后无 -wal/-shm 残留");
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

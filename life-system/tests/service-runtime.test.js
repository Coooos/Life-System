/* service-runtime.test.js — 服务内核运行时测试
 * 覆盖：参数解析 / 单实例探测 / 日志按天轮转 / 静态日志防下载 / 子进程集成 / 优雅退出。
 * 全部用临时目录与随机高位端口，不碰真实 db/ 与真实 logs/。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const { LifeDb } = require("../db/index.js");
const { ALL_KEYS } = require("../db/schema.js");
const { createServer, parseArgs, probeHealth, shutdown } = require("../server.js");
const { createLogger, logFileName, pruneOldLogs } = require("../tools/service-log.js");

const ROOT = path.join(__dirname, "..");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---------- 小工具 ---------- */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on("error", reject);
  });
}

function portListening(p) {
  return new Promise((resolve) => {
    const s = net.connect(p, "127.0.0.1");
    s.on("connect", () => { s.destroy(); resolve(true); });
    s.on("error", () => resolve(false));
  });
}

function waitUntil(fn, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve) => {
    (async function loop() {
      let v = false;
      try { v = await fn(); } catch (e) { v = false; }
      if (v) return resolve(true);
      if (Date.now() - start > timeoutMs) return resolve(false);
      setTimeout(loop, 200);
    })();
  });
}

function makeTempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-root-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>test</title>", "utf8");
  return dir;
}

function startServer(root, db) {
  const server = createServer({ root, db, dbKeys: ALL_KEYS });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

function startRawServer(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler);
    s.listen(0, "127.0.0.1", () => resolve({ server: s, port: s.address().port }));
  });
}

function killTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  } else {
    child.kill();
  }
}

async function main() {
  /* ---------- 1. parseArgs ---------- */
  ok(parseArgs(["--no-open"]).noOpen === true, "parseArgs 识别 --no-open");
  ok(parseArgs([]).noOpen === false, "parseArgs 空参数为 false");
  ok(parseArgs(["--foo", "--no-open"]).noOpen === true, "parseArgs 未知参数忽略不报错");

  /* ---------- 2. probeHealth ---------- */
  const tmpRoot = makeTempRoot();
  const dbPath = path.join(tmpRoot, "test.db");
  const db = new LifeDb(dbPath).open();
  const srv = await startServer(tmpRoot, db);
  const healthy = await probeHealth(srv.port, 800);
  ok(healthy === true, "真实服务健康检查探测为 true");

  const other = await startRawServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, app: "other" }));
  });
  const otherOk = await probeHealth(other.port, 800);
  ok(otherOk === false, "别的 app 返回 ok:true 也判为无实例");
  other.server.close();

  const deadPort = await freePort();
  const deadOk = await probeHealth(deadPort, 800);
  ok(deadOk === false, "关闭端口探测为 false");
  await new Promise((r) => srv.server.close(r));
  db.close();

  /* ---------- 3. 日志轮转 ---------- */
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-log-"));
  let clock = new Date(2026, 0, 1, 12, 0, 0);
  const logger = createLogger({ dir: logDir, keepDays: 14, now: () => clock });
  logger.log("hello", "world");
  logger.error("boom", new Error("x"));
  const day1File = path.join(logDir, "server-2026-01-01.log");
  ok(fs.existsSync(day1File), "日志按当天日期落盘", day1File);
  const day1Content = fs.readFileSync(day1File, "utf8");
  ok(/^\[2026-01-01 12:00:00\] \[info\] hello world$/m.test(day1Content), "info 行带时间戳与级别");
  const errLine = day1Content.trim().split(/\r?\n/).pop();
  ok(/^\[2026-01-01 12:00:00\] \[error\] boom Error: x/.test(errLine) && !/\n/.test(errLine) && day1Content.trim().split(/\r?\n/).length === 2, "error 行带 error 级别、保留 message 且多行堆栈压成单行", errLine);
  logger.warn("careful");
  ok(/\[warn\] careful$/.test(fs.readFileSync(day1File, "utf8").trim().split(/\r?\n/).pop()), "warn 行带 warn 级别");

  /* 跨天切文件 */
  clock = new Date(2026, 0, 2, 8, 30, 0);
  logger.log("next day");
  const day2File = path.join(logDir, "server-2026-01-02.log");
  ok(fs.existsSync(day2File), "跨天自动切到新日志文件");
  ok(fs.existsSync(day1File), "旧日期日志文件保留");

  /* pruneOldLogs：保留窗口内、删更早的、不碰非匹配文件 */
  const pruneDir = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-prune-"));
  for (const name of ["server-2026-01-01.log", "server-2026-01-10.log", "server-2026-01-15.log", "server-2026-01-20.log"]) {
    fs.writeFileSync(path.join(pruneDir, name), "", "utf8");
  }
  fs.writeFileSync(path.join(pruneDir, "note.txt"), "x", "utf8");
  fs.writeFileSync(path.join(pruneDir, "readme.md"), "x", "utf8");
  const today = new Date(2026, 0, 20);
  let removed = pruneOldLogs(pruneDir, { keepDays: 7, today });
  ok(removed.includes("server-2026-01-01.log") && removed.includes("server-2026-01-10.log"),
    "prune 删掉保留窗口外的旧日志", removed);
  let remain = fs.readdirSync(pruneDir);
  ok(remain.includes("server-2026-01-15.log") && remain.includes("server-2026-01-20.log"), "prune 保留窗口内日志");
  ok(remain.includes("note.txt") && remain.includes("readme.md"), "prune 不删非匹配文件");

  /* keepDays = 1：只留当天 */
  const pruneDir2 = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-prune2-"));
  for (const name of ["server-2026-01-01.log", "server-2026-01-15.log", "server-2026-01-20.log"]) {
    fs.writeFileSync(path.join(pruneDir2, name), "", "utf8");
  }
  removed = pruneOldLogs(pruneDir2, { keepDays: 1, today });
  ok(removed.length === 2 && !fs.readdirSync(pruneDir2).includes("server-2026-01-01.log"),
    "keepDays=1 边界：只留当天日志", removed);

  /* 非法 keepDays 回落 14：今天 01-20，窗口截止 01-07，01-01 删、01-15 留 */
  const pruneDir3 = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-prune3-"));
  for (const name of ["server-2026-01-01.log", "server-2026-01-15.log"]) {
    fs.writeFileSync(path.join(pruneDir3, name), "", "utf8");
  }
  removed = pruneOldLogs(pruneDir3, { keepDays: "abc", today });
  ok(removed.includes("server-2026-01-01.log") && fs.existsSync(path.join(pruneDir3, "server-2026-01-15.log")),
    "非法 keepDays 回落 14 天", removed);
  ok(logFileName(new Date(2026, 0, 1)) === "server-2026-01-01.log", "logFileName 格式正确");

  /* ---------- 4. 静态托管：日志目录禁止 HTTP 下载 ---------- */
  const staticRoot = makeTempRoot();
  const logsDir = path.join(staticRoot, "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  fs.writeFileSync(path.join(logsDir, "server-2026-01-01.log"), "secret", "utf8");
  const staticDb = new LifeDb(path.join(staticRoot, "s.db")).open();
  const staticSrv = await startServer(staticRoot, staticDb);
  const logResp = await fetch("http://127.0.0.1:" + staticSrv.port + "/logs/server-2026-01-01.log");
  ok(logResp.status === 404, "GET /logs/*.log 一律 404，日志不能经 HTTP 下载", logResp.status);
  await new Promise((r) => staticSrv.server.close(r));
  staticDb.close();

  /* ---------- 5. 子进程集成 ---------- */
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-runtime-child-"));
  const childDbPath = path.join(work, "data", "life.db");
  const childLogDir = path.join(work, "logs");
  fs.mkdirSync(path.dirname(childDbPath), { recursive: true });
  fs.mkdirSync(childLogDir, { recursive: true });

  /* 5a. 端口被占用：子进程退出码 1，报错进日志，且不会顺延到 port+1 */
  const portA = await freePort();
  const holder = net.createServer();
  await new Promise((r) => holder.listen(portA, "127.0.0.1", r));
  const envA = Object.assign({}, process.env, {
    PORT: String(portA),
    LIFE_LOG_DIR: childLogDir,
    LIFE_DB_PATH: childDbPath,
    LIFE_JOBS: "off"
  });
  let childA = spawn(process.execPath, ["server.js", "--no-open"], { cwd: ROOT, env: envA, windowsHide: true });
  let outA = "", errA = "";
  childA.stdout.on("data", (c) => { outA += c; });
  childA.stderr.on("data", (c) => { errA += c; });
  const exitA = await new Promise((resolve) => {
    const timer = setTimeout(() => { try { childA.kill(); } catch (e) {} resolve({ code: null, timedOut: true }); }, 20000);
    childA.on("exit", (code) => { clearTimeout(timer); resolve({ code, timedOut: false }); });
  });
  ok(exitA.code === 1, "端口被占用时子进程退出码 1", exitA);
  const logFilesA = fs.readdirSync(childLogDir).filter((n) => /^server-\d{4}-\d{2}-\d{2}\.log$/.test(n));
  ok(logFilesA.length >= 1, "占用报错已落盘到日志目录");
  if (logFilesA.length) {
    const logTextA = fs.readFileSync(path.join(childLogDir, logFilesA[0]), "utf8");
    ok(/端口 .* 被其他程序占用/.test(logTextA), "日志里有端口占用中文报错", logTextA);
  }
  ok(!(await portListening(portA + 1)), "端口被占用时没有顺延监听 port+1");
  holder.close();
  killTree(childA);

  /* 5b. 空闲端口：首次启动健康检查通过；第二个同端口实例直接退出码 0 且提示已在运行 */
  const portB = await freePort();
  const envB = Object.assign({}, process.env, {
    PORT: String(portB),
    LIFE_LOG_DIR: childLogDir,
    LIFE_DB_PATH: childDbPath,
    LIFE_JOBS: "off"
  });
  const child1 = spawn(process.execPath, ["server.js", "--no-open"], { cwd: ROOT, env: envB, windowsHide: true });
  const up = await waitUntil(() => probeHealth(portB, 500), 15000);
  ok(up, "空闲端口首次启动后健康检查通过");
  const logFilesB = fs.readdirSync(childLogDir).filter((n) => /^server-\d{4}-\d{2}-\d{2}\.log$/.test(n));
  ok(logFilesB.length >= 1, "启动后日志目录出现当天日志");
  if (logFilesB.length) {
    const logTextB = fs.readFileSync(path.join(childLogDir, logFilesB[0]), "utf8");
    ok(logTextB.includes("生活系统已启动"), "日志里有启动行");
  }

  const child2 = spawn(process.execPath, ["server.js", "--no-open"], { cwd: ROOT, env: envB, windowsHide: true });
  let out2 = "", err2 = "";
  child2.stdout.on("data", (c) => { out2 += c; });
  child2.stderr.on("data", (c) => { err2 += c; });
  const exit2 = await new Promise((resolve) => {
    const timer = setTimeout(() => { try { child2.kill(); } catch (e) {} resolve({ code: null, timedOut: true }); }, 10000);
    child2.on("exit", (code) => { clearTimeout(timer); resolve({ code, timedOut: false }); });
  });
  ok(exit2.code === 0, "第二个同端口实例探测到已有实例后退出码 0", exit2);
  ok(out2.includes("已在运行") || err2.includes("已在运行"), "第二个实例输出「已在运行」提示", out2 || err2);
  ok(await probeHealth(portB, 500), "第一个实例仍在运行");

  killTree(child1);
  killTree(child2);

  /* ---------- 6. shutdown 单元 ---------- */
  const calls = { close: 0, dbClose: 0, exit: [] };
  const fakeServer = {
    closeIdleConnections() {},
    close(cb) { calls.close++; this.closed = true; if (cb) cb(); },
    closeAllConnections() {}
  };
  const fakeDb = { close() { calls.dbClose++; this.closed = true; } };
  const runShutdown = shutdown({ server: fakeServer, db: fakeDb, exit: (c) => calls.exit.push(c), log: console });
  runShutdown();
  runShutdown();
  ok(fakeServer.closed && fakeDb.closed, "关闭时 server.close 与 db.close 被调用");
  ok(calls.close === 1, "server.close 只调一次", calls.close);
  ok(calls.exit.length === 1 && calls.exit[0] === 0, "exit(0) 只调一次且不重复执行", calls.exit);

  /* 清理临时目录 */
  for (const d of [tmpRoot, logDir, pruneDir, pruneDir2, pruneDir3, staticRoot, work]) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
  }

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });

/* hc2-backend-server.test.js — 体检第二轮【HTTP 边界】回归
 * 运行：node tests/hc2-backend-server.test.js
 * 覆盖：
 *  1. 静态敏感文件绕过矩阵：大小写 / URL 编码 / 目录穿越 / 备份目录 / .git / .agent / .shots。
 *  2. 静态路由方法：HEAD 只回头不回 body；OPTIONS/POST 一律 405；符号链接不跟随。
 *  3. API 边界：soft-delete/restore 未知集合 400；baseRev 严格 number（字符串/布尔 400，浮点/过期 409）。
 *  4. /api/db/import 部分失败：HTTP 200 但 failedCount/failed 显式列出（旧响应只有 report 内 error）。
 *  5. restore-file 备份目录穿越拒绝；restore-file finally 中 db.open 抛错不崩进程（async 兜底）。
 *  6. 损坏库：stats/diagnose 500；backups 列表 200 且坏备份 integrity=bad。
 */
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

function rawRequest(port, route, method = "GET", headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: route, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-hc2-srv-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>t</title>", "utf8");
  fs.writeFileSync(path.join(dir, "ok.txt"), "hello", "utf8");
  const dbPath = path.join(dir, "fixture.db");
  const db = new LifeDb(dbPath).open();
  const server = createServer({ root: dir, db, dbKeys: ALL_KEYS });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const base = "http://127.0.0.1:" + port;
  const jpost = (route, body) => fetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify(body)
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

  try {
    /* ---- 1. 静态敏感文件绕过矩阵（全部必须 404，不能 200 吐文件） ---- */
    const blocked = [
      "/DB/life-system.db",
      "/db%2flife-system.db",
      "/db/..%2flife-system.db",
      "/db%5clife-system.db",
      "/db/backups/fixture.db.bak-1",
      "/db/archive/fixture.db",
      "/db/life-system.db.bak-2026",
      "/db/life-system.db-wal",
      "/.git/config",
      "/.agent/statues/README.md",
      "/life-system/.shots/wt2-backend/life-system/db/life-system.db"
    ];
    for (const route of blocked) {
      const r = await rawRequest(port, route);
      ok(r.status === 404, "敏感路径被拦 404：" + route, r.status);
    }
    /* 正常静态文件仍可访问 */
    const okGet = await rawRequest(port, "/ok.txt");
    ok(okGet.status === 200 && okGet.body.toString() === "hello", "普通静态文件正常 200");

    /* ---- 2. 方法守卫 + HEAD + 符号链接 ---- */
    const head = await rawRequest(port, "/ok.txt", "HEAD");
    ok(head.status === 200 && head.body.length === 0 && Number(head.headers["content-length"]) === 5,
      "HEAD 只回头不回 body 且带 Content-Length", { status: head.status, len: head.body.length, cl: head.headers["content-length"] });
    const opt = await rawRequest(port, "/ok.txt", "OPTIONS");
    ok(opt.status === 405, "OPTIONS 静态路径 405", opt.status);
    const postStatic = await rawRequest(port, "/ok.txt", "POST");
    ok(postStatic.status === 405, "POST 静态路径 405", postStatic.status);

    let symlinkOk = false;
    try {
      fs.symlinkSync(path.join(dir, "ok.txt"), path.join(dir, "link.txt"), "file");
      symlinkOk = true;
    } catch (e) {
      console.log("（文件符号链接用例跳过：本机无创建权限 " + e.code + "）");
    }
    if (symlinkOk) {
      const sl = await rawRequest(port, "/link.txt");
      ok(sl.status === 404, "符号链接静态文件不跟随（lstat 拒绝）", sl.status);
    }
    /* Windows 目录 junction 不需要管理员权限；无论 lstat 报成 symlink 还是目录，都必须 404 */
    let junctionOk = false;
    try {
      fs.symlinkSync(dir, path.join(dir, "linkdir"), "junction");
      junctionOk = true;
    } catch (e) {
      console.log("（目录 junction 用例跳过：" + e.code + "）");
    }
    if (junctionOk) {
      const jl = await rawRequest(port, "/linkdir");
      ok(jl.status === 404, "目录 junction 静态路径不跟随（lstat 拒绝）", jl.status);
    }

    /* ---- 3. baseRev 严格类型 + 语义 ---- */
    let r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "跑步" }] });
    ok(r.status === 200 && r.body.rev === 1, "初始写入 rev=1", r.body);
    r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "改" }], baseRev: "1" });
    ok(r.status === 400 && r.body.code === "bad_base_rev", "字符串数字 baseRev 拒绝（严格 number）", r.status);
    r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "改" }], baseRev: true });
    ok(r.status === 400 && r.body.code === "bad_base_rev", "布尔 baseRev 拒绝", r.status);
    r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "改" }], baseRev: 3.5 });
    ok(r.status === 409 && r.body.code === "stale", "浮点 baseRev 走过期冲突 409（rev 为整数）", r.status);
    r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "改" }], baseRev: 0 });
    ok(r.status === 409, "baseRev=0 与当前 rev=1 冲突 409（不被当成合法首写）", r.status);
    r = await jpost("/api/db/habits", { value: [{ id: "h1", name: "改" }], baseRev: -1 });
    ok(r.status === 409, "负数 baseRev 冲突 409（无绕过）", r.status);

    /* ---- 4. soft-delete / restore 未知集合 ---- */
    r = await jpost("/api/db/soft-delete", { collection: "nope", ids: ["a"] });
    ok(r.status === 400, "soft-delete 未知集合 400（不再静默 200 no-op）", r.status);
    r = await jpost("/api/db/restore", { collection: "nope", ids: ["a"] });
    ok(r.status === 400, "restore 未知集合 400", r.status);

    /* ---- 5. /api/db/import 部分失败显式上报 ---- */
    r = await jpost("/api/db/import", {
      onlyIfEmpty: false,
      dump: {
        habits: { notArray: true },
        settings: { weekDims: ["健康", "学习"] }
      }
    });
    ok(r.status === 200 && r.body.ok === true, "部分失败 HTTP 仍 200（其余集合已落库）", r.status);
    ok(r.body.failedCount === 1 && Array.isArray(r.body.failed) && r.body.failed[0].key === "habits",
      "响应带 failedCount/failed 明细", r.body.failed);
    ok(db.all().settings.weekDims.length === 2, "失败集合不影响同批合法集合落库");
    /* 全成功路径 */
    r = await jpost("/api/db/import", { onlyIfEmpty: true, dump: { yearGoals: [{ id: "y1", text: "读 24 本", done: false }] } });
    ok(r.status === 200 && r.body.failedCount === 0, "全成功导入 failedCount=0", r.body.failedCount);

    /* ---- 6. restore-file 目录穿越 ---- */
    const traversal = path.join(dir, "backups", "..", "fixture.db");
    r = await jpost("/api/db/restore-file", { file: traversal });
    ok(r.status === 400, "备份目录之外（含 ../ 穿越）的恢复路径被拒", r.status);

    /* ---- 7. restore-file finally 中 db.open 抛错：async 兜底不崩进程 ---- */
    fs.mkdirSync(path.join(dir, "backups"), { recursive: true });
    const goodBackup = path.join(dir, "backups", "fixture.db.bak-good");
    const goodDb = new LifeDb(goodBackup).open();
    goodDb.replace("habits", [{ id: "g1", name: "备份", group: "健康", active: true }]);
    goodDb.close();
    const fakeDb = {
      file: dbPath,
      close() { throw new Error("close boom"); },
      open() { throw new Error("open boom"); }
    };
    const srv2 = createServer({ root: dir, db: fakeDb, dbKeys: ALL_KEYS });
    await new Promise((rr) => srv2.listen(0, "127.0.0.1", rr));
    try {
      const r2 = await fetch("http://127.0.0.1:" + srv2.address().port + "/api/db/restore-file", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: goodBackup })
      });
      ok(r2.status === 500, "restore 失败（close 抛错）返回 500 而非进程崩溃", r2.status);
    } finally {
      await new Promise((rr) => srv2.close(rr));
    }

    /* ---- 8. 损坏库：stats/diagnose 500；backups 列表 200 且坏备份标 bad ---- */
    const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), "life-system-hc2-corrupt-"));
    const corruptPath = path.join(dir3, "corrupt.db");
    fs.writeFileSync(corruptPath, "this is not a sqlite database", "utf8");
    fs.mkdirSync(path.join(dir3, "backups"), { recursive: true });
    fs.writeFileSync(path.join(dir3, "backups", "corrupt.db.bak-bad"), "garbage-bytes", "utf8");
    const db3 = new LifeDb(corruptPath); // 故意不 open，让路由首次访问时抛错
    const srv3 = createServer({ root: dir3, db: db3, dbKeys: ALL_KEYS });
    await new Promise((rr) => srv3.listen(0, "127.0.0.1", rr));
    try {
      const p3 = "http://127.0.0.1:" + srv3.address().port;
      const st = await fetch(p3 + "/api/db/stats");
      ok(st.status === 500, "损坏库 /api/db/stats 返回 500", st.status);
      const dg = await fetch(p3 + "/api/db/diagnose");
      ok(dg.status === 500, "损坏库 /api/db/diagnose 返回 500", dg.status);
      const bk = await fetch(p3 + "/api/db/backups").then((x) => x.json());
      ok(Array.isArray(bk.backups) && bk.backups.some((b) => b.integrity === "bad"),
        "备份列表不依赖主库打开，坏备份标记 integrity=bad", bk.backups);
    } finally {
      await new Promise((rr) => srv3.close(rr));
      try { db3.close(); } catch (e) { /* 未打开 */ }
      fs.rmSync(dir3, { recursive: true, force: true });
    }
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

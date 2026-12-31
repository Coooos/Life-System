/* server.js — 生活系统本地服务（零依赖 node http）
 * 职责：静态服务 index.html + 一键同步财务数据到 Obsidian 月度收支文件
 * 运行：node server.js [--no-open]（或双击 启动生活系统.bat），默认 http://127.0.0.1:8848
 *
 * 环境变量（测试 / 运维用）：
 *   PORT              监听端口，默认 8848
 *   LIFE_LOG_DIR      日志目录，默认 <项目根>/logs
 *   LIFE_LOG_KEEP_DAYS 日志保留天数，默认 14（合法 1–365，非法回落 14）
 *   LIFE_DB_PATH      数据库文件路径，默认 <项目根>/db/life-system.db
 *   LIFE_STATE_FILE   后台任务状态文件，默认 <DB 目录>/service-state.json
 *   LIFE_JOBS         off 时关闭后台定时任务（测试用），默认开启
 *   LIFE_WEALTH_FETCH_AT 行情抓取时间 HH:MM，默认 09:05
 *   LIFE_TICK_MS      后台心跳间隔毫秒，默认 30000
 *   LIFE_PYTHON       行情脚本解释器，默认 win python / 其他 python3
 *   LIFE_WEALTH_SCRIPT 行情脚本路径，默认 tools/fetch_wealth_market.py
 *   LIFE_WEALTH_TIMEOUT_MS 行情抓取超时毫秒，默认 60000
 *   LIFE_NO_TOAST=1   不发系统通知（dry）
 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { exec } = require("child_process");

const ROOT = __dirname;
const PORT_BASE = 8848;
/* 默认端口：PORT 环境变量优先（必须是 1–65535 的整数），没给或非法都回落到 8848 */
function resolvePort(v) {
  if (v === undefined || v === null || v === "") return PORT_BASE;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : PORT_BASE;
}
const DEFAULT_PORT = resolvePort(process.env.PORT);
const DB_PATH = process.env.LIFE_DB_PATH || path.join(__dirname, "db", "life-system.db");
const LOG_DIR = process.env.LIFE_LOG_DIR || path.join(__dirname, "logs");
const STATE_FILE = process.env.LIFE_STATE_FILE || path.join(path.dirname(DB_PATH), "service-state.json");
const { initServiceLog, pruneOldLogs, logFileName } = require("./tools/service-log.js");
/* 后台定时任务：每日快照 / 行情抓取 / 任务与纪念日提醒（tools/service-jobs.js） */
const { createServiceScheduler, defaultFetchWealth } = require("./tools/service-jobs.js");
/* 系统通知发送器（tools/toast.js）；到点判定在调度器里，这里只负责弹 */
const { sendToast } = require("./tools/toast.js");
/* 分类口径与前端共用（rules-config.js 为唯一来源），避免两端各自维护一份 */
const RULES = require("./js/core/rules-config.js");
const OBS_CATS = RULES.OBS_CATS;

/* Obsidian 同步纯函数（server-sync.js，可单测：node server-sync.test.js） */
const { updateMd } = require("./server-sync.js");

/* SQLite 数据层（db/index.js，可单测：node tests/db.test.js） */
const { LifeDb } = require("./db/index.js");
const DB_KEYS = require("./db/schema.js").ALL_KEYS;
const COLLECTIONS = require("./db/schema.js").COLLECTIONS;
/* 备份文件的完整性检查与恢复（tools/db-backup.js，命令行与 API 共用同一套） */
const { integrity, restoreDatabase } = require("./tools/db-backup.js");
const DB = new LifeDb(DB_PATH);

/* ---------- 静态文件 ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject"
};

/* 可压缩的文本类型；图片等二进制本来就没有压缩空间，直接原样发 */
const COMPRESSIBLE = new Set([".html", ".css", ".js", ".json", ".webmanifest", ".md", ".svg"]);
const MIN_GZIP_BYTES = 1024;
/* 第三方库内容不随版本变（文件名带版本号），可以长缓存；业务文件一律 no-cache + ETag */
const LONG_CACHE = /^\/lib\//;

function acceptsGzip(req) {
  return !!req && /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
}

/* 静态托管只放行前端资源。db/ 目录里是全部个人数据（life-system.db 与 db/backups 备份），
 * .agent/ 是内部工作文档，logs/ 是运行日志，都不能经 HTTP 下载；数据库/备份扩展名也一律拦截，
 * 防止有人把库文件放到别的目录后被静态路由直接吐出去。 */
const SENSITIVE_DIR_SEGMENT = /^(db|\.agent|\.git|\.shots|logs)$/i;
const SENSITIVE_FILE_NAME = /\.(db|sqlite|sqlite3|bak)([.-]|$)|\.before-restore-|^[.-]/i;
function isSensitiveStatic(relativePath) {
  const segs = String(relativePath || "").split(/[\\/]/).filter(Boolean);
  if (segs.some((s) => SENSITIVE_DIR_SEGMENT.test(s))) return true;
  const base = segs[segs.length - 1] || "";
  return SENSITIVE_FILE_NAME.test(base);
}

function serveStatic(req, res, urlPath, root = ROOT) {
  /* 静态资源只接受 GET/HEAD；POST/PUT/OPTIONS 等一律 405，
   * 避免对静态路径无意义读文件，也不给 OPTIONS 回 200 造成「支持预检」的错觉。 */
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { ok: false, msg: "method not allowed" });
  }
  let p = urlPath === "/" ? "/index.html" : urlPath;
  const full = path.normalize(path.join(root, p));
  const resolvedBase = path.resolve(root);
  const resolvedFull = path.resolve(full);
  if (resolvedFull !== resolvedBase && !resolvedFull.startsWith(resolvedBase + path.sep)) return sendJson(res, 403, { ok: false, msg: "forbidden" });
  if (isSensitiveStatic(path.relative(resolvedBase, resolvedFull))) {
    /* 统一回 404，不确认文件是否存在，避免泄露备份/库的文件名 */
    return sendJson(res, 404, { ok: false, msg: "not found" });
  }
  /* lstat 不跟随符号链接：根目录内的软链 / junction 即使名字不敏感，
   * 也不能借静态路由把指向库文件 / 目录的目标内容吐出去（本地已能写目录时的纵深防御）。 */
  fs.lstat(full, (statErr, stat) => {
    if (statErr || !stat.isFile() || stat.isSymbolicLink()) return sendJson(res, 404, { ok: false, msg: "not found: " + p });
    /* ETag = 大小 + 修改时间：内容变了就一定变，没变就能 304 省掉整个传输 */
    const etag = '"' + stat.size.toString(16) + "-" + Math.trunc(stat.mtimeMs).toString(16) + '"';
    const ext = path.extname(full).toLowerCase();
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": LONG_CACHE.test(urlPath) ? "public, max-age=31536000, immutable" : "no-cache",
      "ETag": etag,
      "Vary": "Accept-Encoding"
    };
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    /* HEAD 只回响应头（含 Content-Length），不传输 body；ETag/304 已在上面处理。 */
    if (req.method === "HEAD") {
      res.writeHead(200, Object.assign({}, headers, { "Content-Length": stat.size }));
      return res.end();
    }
    fs.readFile(full, (err, buf) => {
      if (err) return sendJson(res, 404, { ok: false, msg: "not found: " + p });
      if (COMPRESSIBLE.has(ext) && buf.length > MIN_GZIP_BYTES && acceptsGzip(req)) {
        return zlib.gzip(buf, (zipErr, out) => {
          if (zipErr) { res.writeHead(200, headers); return res.end(buf); }
          res.writeHead(200, Object.assign({}, headers, { "Content-Encoding": "gzip", "Content-Length": out.length }));
          res.end(out);
        });
      }
      res.writeHead(200, headers);
      res.end(buf);
    });
  });
}

function sendJson(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-cache",
    "Vary": "Accept-Encoding"
  };
  /* /api/db/all 这类大响应压缩后能省七八成流量；小响应不值得压缩 */
  if (body.length > MIN_GZIP_BYTES && acceptsGzip(res.req)) {
    return zlib.gzip(body, (zipErr, out) => {
      if (zipErr) { res.writeHead(code, headers); return res.end(body); }
      res.writeHead(code, Object.assign({}, headers, { "Content-Encoding": "gzip", "Content-Length": out.length }));
      res.end(out);
    });
  }
  res.writeHead(code, headers);
  res.end(body);
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readRequestBody(req, res) {
  return readBody(req).catch((e) => {
    if (e.code === "PAYLOAD_TOO_LARGE") {
      sendJson(res, 413, { ok: false, msg: "请求体过大（上限 4 MiB）" });
      req.resume();
    }
    throw e;
  });
}

function readBody(req, maxBytes = 4e6) {
  return new Promise((resolve, reject) => {
    let data = "";
    let tooLarge = false;
    let size = 0;
    req.on("data", (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > maxBytes) {
        tooLarge = true;
        reject(Object.assign(new Error("request body too large"), { code: "PAYLOAD_TOO_LARGE" }));
        req.resume();
      } else data += c.toString("utf8");
    });
    req.on("end", () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

/* ---------- 月度收支文件 ---------- */
function monthFile(dir, ym) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  const base = path.normalize(dir);
  const f = path.join(base, ym + "月度收支.md");
  // 防路径穿越：必须位于 base 内
  return path.normalize(f).startsWith(base) ? f : null;
}

/* 月度收支文件的同步逻辑（updateMd / detailTable / escCell / fmtNum）已抽出到 server-sync.js */

/* ---------- 月度复盘报告文件 ---------- */
function reportFile(dir, ym) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  const base = path.normalize(dir);
  const f = path.join(base, ym + "月度复盘报告.md");
  // 防路径穿越：必须位于 base 内
  return path.normalize(f).startsWith(base) ? f : null;
}

async function createDatabaseBackup(db, keep = 5) {
  const file = db.file;
  const dir = path.dirname(file);
  const base = path.basename(file);
  /* 备份统一落到 <库目录>/backups/，避免历史 .bak 堆在数据目录里 */
  const bakDir = path.join(dir, "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  let target = path.join(bakDir, base + ".bak-" + stamp);
  let n = 1;
  while (fs.existsSync(target)) target = path.join(bakDir, base + ".bak-" + stamp + "-" + n++);
  await db.backupTo(target);
  const backups = fs.readdirSync(bakDir)
    .filter((name) => name.startsWith(base + ".bak-"))
    .map((name) => path.join(bakDir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const removed = [];
  for (const old of backups.slice(Math.max(1, keep))) {
    fs.rmSync(old, { force: true });
    removed.push(old);
  }
  return { file: target, removed, integrity: db.integrityCheck() };
}

/* 备份目录里现有的备份（新的在前）。
 * 两类都列出来：.bak- 是主动/自动快照，.before-restore- 是恢复前给当前库留的保护备份 —— 后者同样可以再恢复回去。 */
function listDatabaseBackups(db) {
  const dir = path.join(path.dirname(db.file), "backups");
  const base = path.basename(db.file);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.startsWith(base + ".bak-") || name.startsWith(base + ".before-restore-"))
    .map((name) => {
      const file = path.join(dir, name);
      const st = fs.statSync(file);
      return {
        name, file, size: st.size, mtime: new Date(st.mtimeMs).toISOString(),
        kind: name.startsWith(base + ".before-restore-") ? "guard" : "snapshot"
      };
    })
    .sort((a, b) => (a.mtime < b.mtime ? 1 : a.mtime > b.mtime ? -1 : 0));
}

/* 本地日期 YYYY-MM-DD（判断「今天是否已经备份过」用本地时区） */
function localDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/* 当天是否已有一份快照（与 ensureDailyBackup 旧口径一致：只认 .bak- 快照，按本地日期） */
function hasTodaySnapshot(db, today) {
  return listDatabaseBackups(db).some((b) => b.kind === "snapshot" && localDate(new Date(b.mtime)) === today);
}

/* 启动时每天自动存一份快照：当天已经有备份就不重复存。失败只记日志，不影响启动 */
async function ensureDailyBackup(db, keep = 7) {
  try {
    db.open();
    const today = localDate(new Date());
    if (hasTodaySnapshot(db, today)) return null;
    const made = await createDatabaseBackup(db, keep);
    console.log("已自动备份数据库：" + made.file);
    return made;
  } catch (e) {
    console.error("自动备份失败（不影响使用）：" + e.message);
    return null;
  }
}

/* ---------- API ---------- */
async function handleApi(req, res, urlPath, deps) {
  const db = deps.db;
  const dbKeys = deps.dbKeys;
  const root = deps.root;
  const parseBody = () => readRequestBody(req, res);
  // GET /api/health
  if (urlPath === "/api/health") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    /* startedAt：进程创建 server 时的毫秒时间戳。tools/check-server-fresh.ps1 用它判断
     * 8848 上跑的是不是改完 server.js / db/schema.js 之后才启动的新进程。 */
    return sendJson(res, 200, { ok: true, app: "life-system-server", startedAt: deps.startedAt });
  }

  // POST /api/shutdown：只给本机程序（托盘「重启服务」/ 卸载脚本）请求服务优雅退出用。
  // 走和 SIGINT/SIGTERM 同一条关闭链：停调度器 → 关服务 → wal_checkpoint(TRUNCATE) 关库，
  // 避免 Windows 下直接杀进程留下 -wal/-shm。来源校验已由 createServer 的统一 Origin/Host 闸门完成。
  if (urlPath === "/api/shutdown") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    sendJson(res, 200, { ok: true, msg: "正在关闭服务" });
    setImmediate(() => { try { if (typeof deps.shutdown === "function") deps.shutdown(); } catch (e) { /* 关闭失败由关闭链自身兜底 */ } });
    return;
  }

  /* ---------- 数据库 ---------- */
  // GET /api/db/all：一次取回全部集合（前端 boot 用）；revs 供并发校验
  if (urlPath === "/api/db/all") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try { return sendJson(res, 200, { ok: true, data: db.all(), mode: "db", revs: db.revisions() }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "读取数据库失败：" + e.message }); }
  }

  // GET /api/db/revs：只要版本号（页面切回前台时比对，只拉真正变了的集合）
  if (urlPath === "/api/db/revs") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try { return sendJson(res, 200, { ok: true, revs: db.revisions() }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: e.message }); }
  }

  // GET /api/db/backups：备份列表（带完整性），设置页「从备份恢复」用
  if (urlPath === "/api/db/backups") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try {
      const backups = listDatabaseBackups(db).slice(0, 30).map((b) => {
        let ok = false;
        try { ok = integrity(b.file) === "ok"; } catch (e) { ok = false; }
        return { name: b.name, file: b.file, size: b.size, mtime: b.mtime, kind: b.kind, integrity: ok ? "ok" : "bad" };
      });
      return sendJson(res, 200, { ok: true, backups });
    } catch (e) { return sendJson(res, 500, { ok: false, msg: "读取备份列表失败：" + e.message }); }
  }

  // POST /api/db/restore-file：用某个备份覆盖当前数据库。恢复前自动给当前库留一份保护备份
  if (urlPath === "/api/db/restore-file") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await parseBody(); }
    catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body) || typeof body.file !== "string" || !body.file) return sendJson(res, 400, { ok: false, msg: "file 必须是备份文件路径" });
    /* 只允许恢复本库备份目录里的文件，防止拿任意路径覆盖数据库 */
    const bakDir = path.resolve(path.dirname(db.file), "backups");
    const source = path.resolve(body.file);
    if (!source.startsWith(bakDir + path.sep)) return sendJson(res, 400, { ok: false, msg: "只能恢复备份目录里的文件" });
    if (!fs.existsSync(source)) return sendJson(res, 404, { ok: false, msg: "备份文件不存在" });
    try {
      if (integrity(source) !== "ok") return sendJson(res, 400, { ok: false, msg: "备份文件完整性检查未通过，已取消恢复" });
    } catch (e) { return sendJson(res, 400, { ok: false, msg: "备份文件无法读取：" + e.message }); }
    let result = null;
    try {
      /* 覆盖期间必须先关掉当前连接，否则写的是旧句柄的缓存页 */
      db.close();
      result = restoreDatabase(source, db.file);
    } catch (e) {
      return sendJson(res, 500, { ok: false, msg: "恢复失败：" + e.message });
    } finally {
      db.open();
    }
    return sendJson(res, 200, { ok: true, restore: result });
  }

  // GET /api/db/stats：各集合存活 / 软删条数（观测生命周期用）
  if (urlPath === "/api/db/stats") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try { return sendJson(res, 200, { ok: true, stats: db.stats() }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: e.message }); }
  }

  if (urlPath === "/api/db/diagnose") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try { return sendJson(res, 200, { ok: true, report: db.diagnose() }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "诊断失败：" + e.message }); }
  }

  if (urlPath === "/api/db/metadata") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try {
      const collection = new URL(req.url, "http://x").searchParams.get("collection") || "";
      return sendJson(res, 200, { ok: true, metadata: db.listRecordMetadata(collection || undefined) });
    } catch (e) { return sendJson(res, 500, { ok: false, msg: "来源读取失败：" + e.message }); }
  }

  if (urlPath === "/api/db/backup") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body = {};
    try { body = await parseBody(); } catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body)) return sendJson(res, 400, { ok: false, msg: "请求体必须是 JSON 对象" });
    const keep = body.keep === undefined ? 5 : Number(body.keep);
    if (!Number.isInteger(keep) || keep < 1 || keep > 20) return sendJson(res, 400, { ok: false, msg: "keep 必须是 1–20 的整数" });
    try { return sendJson(res, 200, { ok: true, backup: await createDatabaseBackup(db, keep) }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "备份失败：" + e.message }); }
  }

  // POST /api/db/import：把 localStorage 旧数据灌进库；onlyIfEmpty 时只填空集合
  if (urlPath === "/api/db/import") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await parseBody(); }
    catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body) || !isRecord(body.dump)) return sendJson(res, 400, { ok: false, msg: "dump 必须是 JSON 对象" });
    try {
      const report = db.importDump(body.dump, body.onlyIfEmpty !== false, {
        source: body.source || "migration", sourceRef: body.sourceRef || "", importBatchId: body.importBatchId || ""
      });
      /* 部分集合失败时 HTTP 仍是 200（请求本身合法、其余集合已落库），
       * 但必须把失败集合显式列出来：旧响应只有 report[key]={error}，
       * 调用方若只看 ok:true 就会把「部分失败」当成功，迁移标志也会被错误打上。 */
      const failed = Object.entries(report)
        .filter(([, v]) => v && typeof v === "object" && typeof v.error === "string")
        .map(([key, v]) => ({ key, error: v.error }));
      return sendJson(res, 200, { ok: true, report, failedCount: failed.length, failed });
    } catch (e) { return sendJson(res, 500, { ok: false, msg: "导入失败：" + e.message }); }
  }

  // POST /api/db/purge：物理清除软删记录。body.days 默认 30
  if (urlPath === "/api/db/purge") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body = {};
    try { body = await parseBody(); } catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body)) return sendJson(res, 400, { ok: false, msg: "请求体必须是 JSON 对象" });
    /* days 缺省 30；显式 null / 布尔 / 非数字字符串一律 400。
     * 旧写法 +body.days 会把 null 强转成 0、true 强转成 1，导致 {days:null} 被当成「立即清空全部软删行」。 */
    let days;
    if (body.days === undefined) days = 30;
    else if (body.days === null || typeof body.days === "boolean" || !Number.isFinite(Number(body.days)) || Number(body.days) < 0)
      return sendJson(res, 400, { ok: false, msg: "days 必须是大于等于 0 的数字" });
    else days = Number(body.days);
    try { return sendJson(res, 200, { ok: true, purged: db.purge(days, String(body.reason || "unknown")) }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "清理失败：" + e.message }); }
  }

  if (urlPath === "/api/db/soft-delete" || urlPath === "/api/db/restore") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await parseBody(); } catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body) || typeof body.collection !== "string" || !Array.isArray(body.ids) || !body.ids.every((x) => typeof x === "string"))
      return sendJson(res, 400, { ok: false, msg: "collection 和 ids 参数不合法" });
    /* 未知集合不能静默返回 {softDeleted:0} 还回 200：调用方会误以为删除/恢复成功。 */
    if (!dbKeys.includes(body.collection))
      return sendJson(res, 400, { ok: false, msg: "未知集合：" + body.collection });
    try {
      const result = urlPath.endsWith("restore")
        ? db.restore(body.collection, body.ids, String(body.reason || "unknown"))
        : db.softDelete(body.collection, body.ids, String(body.reason || "unknown"));
      return sendJson(res, 200, { ok: true, result });
    } catch (e) { return sendJson(res, 400, { ok: false, msg: "操作失败：" + e.message }); }
  }

  // POST /api/db/{集合名}：整表替换；GET 单集合
  const dm = urlPath.match(/^\/api\/db\/([A-Za-z]+)$/);
  if (dm) {
    const key = dm[1];
    if (!dbKeys.includes(key)) return sendJson(res, 404, { ok: false, msg: "未知集合：" + key });
    if (req.method === "GET") {
      try { return sendJson(res, 200, { ok: true, value: db.read(key), rev: db.revision(key) }); }
      catch (e) { return sendJson(res, 500, { ok: false, msg: e.message }); }
    }
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await parseBody(); }
    catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body)) return sendJson(res, 400, { ok: false, msg: "请求体必须是 JSON 对象" });
    /* 写库前校验 value 形状：缺字段 / null / 原始类型若放行，db.replace 会把它当空集合整表软删（kv 删键）。
     * 显式 [] / {} 是用户主动清空，合法。 */
    const valueDef = COLLECTIONS[key];
    const value = body.value;
    if (value === undefined || value === null) {
      return sendJson(res, 400, { ok: false, msg: "value 不能为空；清空集合请显式传 []（数组集合）或 {}（对象集合）" });
    }
    if (valueDef.kind === "rows" ? !Array.isArray(value) : (typeof value !== "object" || Array.isArray(value))) {
      return sendJson(res, 400, { ok: false, msg: "集合 " + key + " 的 value 类型不正确" });
    }
    /* 并发保护：前端带了自己读到的 baseRev，和当前不一致说明别的标签页 / 外部写入已经改过这个集合。
     * 此时拒绝写入并把当前值一起返回，让前端刷新成最新内容，而不是静默覆盖别人的修改。 */
    if (body.baseRev !== undefined && body.baseRev !== null) {
      /* 只接受 JSON number：字符串 "3" / 布尔 true 经 Number() 强转可能恰好等于当前 rev，
       * 等于给并发保护留类型混淆口子；前端 store 与 MCP client 都只发 number。
       * 浮点（如 3.5）是合法 number 但永远不等于整数 rev，走下面的 409 过期分支。 */
      if (typeof body.baseRev !== "number" || !Number.isFinite(body.baseRev)) {
        return sendJson(res, 400, { ok: false, code: "bad_base_rev", msg: "baseRev 必须是数字" });
      }
      const baseRev = body.baseRev;
      const currentRev = db.revision(key);
      if (baseRev !== currentRev) {
        let value = null;
        try { value = db.read(key); } catch (e) { value = null; }
        return sendJson(res, 409, { ok: false, code: "stale", key, rev: currentRev, value, msg: "这个集合已被其他页面修改，已刷新为最新内容，请重试刚才的操作" });
      }
    }
    try {
      const r = db.replace(key, body.value, {
        source: body.source || "manual", sourceRef: body.sourceRef || "",
        importBatchId: body.importBatchId || "", confidence: body.confidence, note: body.note,
        reason: body.reason || "replace-missing"
      });
      return sendJson(res, 200, { ok: true, key, ...r });
    } catch (e) {
      return sendJson(res, 400, { ok: false, msg: "写入「" + key + "」失败：" + e.message });
    }
  }

  // POST /api/report/{YYYY-MM}：把前端生成的月度复盘报告 md 写到 Obsidian 月度记录目录
  const rm = urlPath.match(/^\/api\/report\/(\d{4}-(?:0[1-9]|1[0-2]))$/);
  if (rm) {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    const ym = rm[1];
    let body;
    try { body = await parseBody(); }
    catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body)) return sendJson(res, 400, { ok: false, msg: "请求体必须是 JSON 对象" });

    const dir = typeof body.dir === "string" && body.dir ? body.dir : "";
    if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
      return sendJson(res, 400, { ok: false, msg: "目录不存在：请到设置里检查 Obsidian 财务目录" });

    const content = typeof body.content === "string" && body.content.trim() ? body.content : "";
    if (!content) return sendJson(res, 400, { ok: false, msg: "报告内容为空" });
    if (content.length > 20000) return sendJson(res, 400, { ok: false, msg: "报告内容过长（>20000 字符）" });

    const f = reportFile(dir, ym);
    if (!f) return sendJson(res, 400, { ok: false, msg: "非法月份格式" });
    try {
      fs.writeFileSync(f, content, "utf8");
      sendJson(res, 200, { ok: true, file: f });
    } catch (e) {
      sendJson(res, 500, { ok: false, msg: "写入失败：" + e.message });
    }
    return;
  }

  const m = urlPath.match(/^\/api\/finance\/(\d{4}-(?:0[1-9]|1[0-2]))$/);
  if (!m && /^\/api\/finance\/\d{4}-\d{2}$/.test(urlPath))
    return sendJson(res, 400, { ok: false, msg: "非法月份格式" });
  if (!m) return sendJson(res, 404, { ok: false, msg: "unknown api" });
  const ym = m[1];

  if (req.method === "POST") {
    let body;
    try { body = await parseBody(); }
    catch (e) { if (e.code === "PAYLOAD_TOO_LARGE") return; return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    if (!isRecord(body)) return sendJson(res, 400, { ok: false, msg: "请求体必须是 JSON 对象" });

    const dir = typeof body.dir === "string" && body.dir ? body.dir : "";
    if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
      return sendJson(res, 400, { ok: false, msg: "财务目录不存在：请到设置里检查 Obsidian 财务目录" });

    const f = monthFile(dir, ym);
    if (!f) return sendJson(res, 400, { ok: false, msg: "非法月份格式" });
    if (!fs.existsSync(f))
      return sendJson(res, 404, { ok: false, msg: "未找到「" + ym + "月度收支.md」，请先在 Obsidian 里创建（可复制「月度收支模板」）" });

    try {
      const orig = fs.readFileSync(f, "utf8");
      const { text, changed } = updateMd(orig, ym, body);
      // 备份
      const bakDir = path.join(dir, ".备份");
      if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
      const bak = path.join(bakDir, ym + "月度收支.md." + Date.now() + ".bak");
      fs.writeFileSync(bak, orig, "utf8");
      // 写回
      fs.writeFileSync(f, text, "utf8");
      sendJson(res, 200, { ok: true, msg: "已同步「" + ym + "月度收支.md」：" + changed.length + " 处更新，原文件已备份到 .备份/", changed, backup: bak });
    } catch (e) {
      sendJson(res, 500, { ok: false, msg: "同步失败：" + e.message });
    }
    return;
  }

  /* 只允许 GET（摘要）与 POST（同步）；PUT/DELETE/PATCH 不能落到 GET 分支被当成查询处理 */
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, msg: "method not allowed" });
  }

  // GET：返回文件是否存在与摘要
  const dir = new URL(req.url, "http://x").searchParams.get("dir") || "";
  const f = dir ? monthFile(dir, ym) : null;
  if (!f || !fs.existsSync(f)) return sendJson(res, 200, { ok: true, exists: false, msg: "文件不存在" });
  try {
    const text = fs.readFileSync(f, "utf8");
    sendJson(res, 200, { ok: true, exists: true, size: text.length });
  } catch (e) {
    sendJson(res, 500, { ok: false, msg: e.message });
  }
}

/* ---------- 启动 ---------- */
function createServer(options = {}) {
  const root = options.root || ROOT;
  const db = options.db || DB;
  const dbKeys = options.dbKeys || DB_KEYS;
  const startedAt = Date.now();
  /* shutdown 由 listen() 挂到 server.requestShutdown 上；测试里单独用 createServer 时为空操作 */
  const deps = { root, db, dbKeys, startedAt, shutdown: () => { if (typeof server.requestShutdown === "function") server.requestShutdown(); } };
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      /* 畸形百分号编码（如 /api/db/%zz）decodeURIComponent 会抛 URIError；
       * 旧逻辑被外层 catch 成 500，这里明确回 400，避免把客户端错误当成服务端异常。 */
      let urlPath;
      try {
        urlPath = decodeURIComponent(url.pathname);
      } catch (e) {
        return sendJson(res, 400, { ok: false, msg: "非法 URL 编码" });
      }
      if (urlPath.startsWith("/api/")) {
        if (req.method !== "GET") {
          const origin = req.headers.origin;
          const host = req.headers.host || "";
          const localHost = /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host);
          let localOrigin = false;
          if (origin) {
            try {
              const parsed = new URL(origin);
              localOrigin = /^127\.0\.0\.1$|^localhost$/i.test(parsed.hostname) && parsed.host.toLowerCase() === host.toLowerCase();
            } catch (e) { localOrigin = false; }
          }
          if (!localHost || (origin && !localOrigin)) return sendJson(res, 403, { ok: false, msg: "forbidden origin" });
        }
        /* handleApi 是 async：同步 try/catch 接不住它返回的 Promise rejection
         * （例如 restore-file 的 finally 里 db.open() 抛错），这里补一道兜底，
         * 避免 unhandledRejection 直接崩掉整个 node 进程。 */
        return handleApi(req, res, urlPath, deps).catch((e) => {
          try { sendJson(res, 500, { ok: false, msg: "server error: " + e.message }); }
          catch (_) { /* 响应头已发出，无法再改状态码 */ }
        });
      }
      return serveStatic(req, res, urlPath, root);
    } catch (e) {
      sendJson(res, 500, { ok: false, msg: "server error: " + e.message });
    }
  });
  server.on("clientError", (err, socket) => {
    if (!socket.destroyed) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
  });
  return server;
}

/* ---------- 命令行参数 ---------- */
/* 解析 argv：只认 --no-open，未知参数一律忽略不报错。 */
function parseArgs(argv) {
  const list = Array.isArray(argv) ? argv : [];
  return { noOpen: list.some((a) => a === "--no-open") };
}

/* ---------- 单实例探测 ---------- */
/* 探测 127.0.0.1:port 的健康检查接口。
 * 仅当 HTTP 200 且 JSON ok===true && app==="life-system-server" 才判为已有实例；
 * 连接拒绝 / 超时 / 非 JSON / 别的 app 一律视为无实例，继续启动。 */
function probeHealth(port, timeoutMs = 800) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    let req;
    try {
      req = http.get({ hostname: "127.0.0.1", port, path: "/api/health", timeout: timeoutMs }, (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { raw += c; });
        res.on("end", () => {
          if (res.statusCode !== 200) return done(false);
          let body;
          try { body = JSON.parse(raw); } catch (e) { return done(false); }
          done(!!(body && body.ok === true && body.app === "life-system-server"));
        });
      });
    } catch (e) { return done(false); }
    req.on("timeout", () => { req.destroy(); done(false); });
    req.on("error", () => done(false));
  });
}

/* ---------- 优雅退出 ---------- */
/* 可测的退出逻辑：shutdown({ server, db, exit, log, beforeExit }) 返回一个只执行一次的处理函数。
 * beforeExit 是可选回调：在关服务之前先跑一次（用于停后台调度器）；重复调用不重复执行。
 * 先关空闲连接、再关服务、再关数据库，最后 exit(0)。 */
function shutdown({ server, db, exit, log, beforeExit }) {
  const state = { done: false };
  const logger = log || console;
  const doExit = exit || ((code) => process.exit(code));

  function finish() {
    try { if (db && typeof db.close === "function") db.close(); } catch (e) { /* 库已关不算错 */ }
    try { doExit(0); } catch (e) { /* 退出失败不重复抛 */ }
  }

  return function onShutdown() {
    if (state.done) return;
    state.done = true;
    try { if (typeof beforeExit === "function") beforeExit(); } catch (e) { /* 回调失败不拦退出 */ }
    try { logger.log("收到退出信号，正在关闭服务…"); } catch (e) { /* 日志失败不影响退出 */ }
    if (!server || typeof server.close !== "function") { finish(); return; }
    try {
      if (typeof server.closeIdleConnections === "function") server.closeIdleConnections();
    } catch (e) { /* 老版本 node 没这个方法也不拦退出 */ }
    let finished = false;
    const done = () => { if (!finished) { finished = true; finish(); } };
    try { server.close(done); } catch (e) { return finish(); }
    /* 兜底：3 秒后仍有挂起连接就强关，再 close 一次 */
    const timer = setTimeout(() => {
      try { if (typeof server.closeAllConnections === "function") server.closeAllConnections(); } catch (e) { /* 忽略 */ }
      try { server.close(done); } catch (e) { done(); }
    }, 3000);
    if (timer && typeof timer.unref === "function") timer.unref();
  };
}

function listen(port, options = {}) {
  const noOpen = !!options.noOpen;
  const server = createServer();
  let scheduler = null;

  const onExit = shutdown({
    server, db: DB, exit: process.exit, log: console,
    beforeExit: () => { if (scheduler) scheduler.stop(); }
  });
  /* 供 POST /api/shutdown 调用（本机托盘 / 卸载脚本），与 Ctrl+C 走同一条优雅关闭链 */
  server.requestShutdown = onExit;
  process.on("SIGINT", onExit);
  process.on("SIGTERM", onExit);
  process.on("uncaughtException", (e) => {
    try { console.error("未捕获异常：", e); } catch (_) { /* 忽略 */ }
    /* 崩溃路径也先把数据库连接关掉，再以退出码 1 退出（交给看门狗拉起） */
    try { DB.close(); } catch (_) { /* 忽略 */ }
    process.exit(1);
  });
  process.on("unhandledRejection", (e) => {
    try { console.error("未处理的 Promise 拒绝：", e); } catch (_) { /* 忽略 */ }
    try { DB.close(); } catch (_) { /* 忽略 */ }
    process.exit(1);
  });

  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      /* 并发启动竞态：两个实例都先探测到「无实例」再同时 listen，输的那个吃 EADDRINUSE。
       * 再探一次健康接口——若此刻已有本服务实例在跑，就按「已在运行」安静退出 0，不报错。 */
      probeHealth(port, 800).then((healthy) => {
        if (healthy) {
          console.log("生活系统已在运行（http://127.0.0.1:" + port + "），本次启动直接退出。");
          process.exit(0);
        }
        console.error("端口 " + port + " 被其他程序占用，服务未启动。请关闭占用该端口的程序后重试。");
        process.exit(1);
      });
      return;
    }
    console.error("服务启动失败：" + (e && e.message ? e.message : String(e)));
    process.exit(1);
  });

  server.listen(port, "127.0.0.1", () => {
    const url = "http://127.0.0.1:" + port;
    console.log("生活系统已启动：" + url);
    console.log("关闭本窗口即停止服务。数据仅在本机。");

    /* 后台定时任务：每日快照 / 行情抓取 / 任务与纪念日提醒。
     * 原来启动时同步 ensureDailyBackup 已移到调度器首轮 tick；LIFE_JOBS=off 全关（测试用）。 */
    if (process.env.LIFE_JOBS === "off") {
      console.log("后台定时任务未启用（LIFE_JOBS=off）");
    } else {
      const fetchAtRaw = process.env.LIFE_WEALTH_FETCH_AT || "09:05";
      const fetchAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(fetchAtRaw) ? fetchAtRaw : "09:05";
      const tickRaw = Number(process.env.LIFE_TICK_MS);
      const tickMs = Number.isFinite(tickRaw) && tickRaw > 0 ? Math.floor(tickRaw) : 30000;
      scheduler = createServiceScheduler({
        db: DB, stateFile: STATE_FILE, notify: sendToast, ensureDailyBackup, hasTodaySnapshot,
        config: { wealthFetchAt: fetchAt },
        fetchWealth: () => defaultFetchWealth({
          python: process.env.LIFE_PYTHON || (process.platform === "win32" ? "python" : "python3"),
          script: process.env.LIFE_WEALTH_SCRIPT || path.join(ROOT, "tools", "fetch_wealth_market.py"),
          cwd: path.join(ROOT, "tools"),
          timeoutMs: Number(process.env.LIFE_WEALTH_TIMEOUT_MS) || 60000,
          log: console
        })
      });
      scheduler.start({ intervalMs: tickMs });
      console.log("后台定时任务已启动：每日快照 / 行情抓取（每天 " + fetchAt + "，启动后当天未跑会先跑一次）/ 任务与纪念日提醒（每 " + tickMs + "ms 心跳，当天只弹一次）");
    }

    if (noOpen) {
      /* --no-open：不自动打开浏览器 */
    } else if (process.platform === "win32") {
      exec('start "" "' + url + '"');
    } else {
      console.log("请手动打开 " + url);
    }
  });
  return server;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  /* 日志只在命令行启动路径里挂，被 require 时不污染别的进程 */
  initServiceLog({ dir: LOG_DIR, keepDays: process.env.LIFE_LOG_KEEP_DAYS });
  (async () => {
    const already = await probeHealth(DEFAULT_PORT, 800);
    if (already) {
      console.log("生活系统已在运行（http://127.0.0.1:" + DEFAULT_PORT + "），本次启动直接退出。");
      process.exit(0);
    }
    listen(DEFAULT_PORT, { noOpen: args.noOpen });
  })();
}

module.exports = {
  createServer, listen, readBody, monthFile, reportFile,
  parseArgs, probeHealth, shutdown,
  initServiceLog, pruneOldLogs, logFileName,
  STATE_FILE, ensureDailyBackup, listDatabaseBackups, localDate, hasTodaySnapshot
};

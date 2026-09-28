/* server.js — 生活系统本地服务（零依赖 node http）
 * 职责：静态服务 index.html + 一键同步财务数据到 Obsidian 月度收支文件
 * 运行：node server.js（或双击 run.bat），自动打开 http://127.0.0.1:8848
 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

const ROOT = __dirname;
const PORT_BASE = 8848;
/* 分类口径与前端共用（rules-config.js 为唯一来源），避免两端各自维护一份 */
const RULES = require("./js/rules-config.js");
const OBS_CATS = RULES.OBS_CATS;

/* 理财模块（原 wealth-dashboard 已融合为本项目子目录 wealth/，第三分页 iframe 引用） */
const WD_ROOT = path.join(__dirname, "wealth");

/* Obsidian 同步纯函数（server-sync.js，可单测：node server-sync.test.js） */
const { updateMd } = require("./server-sync.js");

/* SQLite 数据层（db/index.js，可单测：node tests/db.test.js） */
const { LifeDb } = require("./db/index.js");
const DB_KEYS = require("./db/schema.js").ALL_KEYS;
const DB = new LifeDb(path.join(__dirname, "db", "life-system.db"));
DB.open();

/* ---------- 静态文件 ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function serveStatic(req, res, urlPath) {
  let p = urlPath === "/" ? "/index.html" : urlPath;
  let base = ROOT;
  // 第三分页：/wealth/ 映射到本项目 wealth/ 子目录（白名单，仅此一个前缀）
  if (p === "/wealth" || p.startsWith("/wealth/")) {
    base = WD_ROOT;
    p = p.replace(/^\/wealth/, "");
    if (!p) p = "/";
  }
  const full = path.normalize(path.join(base, p));
  if (full !== base && !full.startsWith(base + path.sep)) return sendJson(res, 403, { ok: false, msg: "forbidden" });
  fs.readFile(full, (err, buf) => {
    if (err) return sendJson(res, 404, { ok: false, msg: "not found: " + p });
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(buf);
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 4e6) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

/* ---------- 月度收支文件 ---------- */
function monthFile(dir, ym) {
  if (!/^\d{4}-\d{2}$/.test(ym)) return null;
  const base = path.normalize(dir);
  const f = path.join(base, ym + "月度收支.md");
  // 防路径穿越：必须位于 base 内
  return path.normalize(f).startsWith(base) ? f : null;
}

/* 月度收支文件的同步逻辑（updateMd / detailTable / escCell / fmtNum）已抽出到 server-sync.js */

/* ---------- 月度复盘报告文件 ---------- */
function reportFile(dir, ym) {
  if (!/^\d{4}-\d{2}$/.test(ym)) return null;
  const base = path.normalize(dir);
  const f = path.join(base, ym + "月度复盘报告.md");
  // 防路径穿越：必须位于 base 内
  return path.normalize(f).startsWith(base) ? f : null;
}

/* ---------- API ---------- */
async function handleApi(req, res, urlPath) {
  // GET /api/health
  if (urlPath === "/api/health") return sendJson(res, 200, { ok: true, app: "life-system-server" });

  /* ---------- 数据库 ---------- */
  // GET /api/db/all：一次取回全部集合（前端 boot 用）
  if (urlPath === "/api/db/all") {
    if (req.method !== "GET") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    try { return sendJson(res, 200, { ok: true, data: DB.all(), mode: "db" }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "读取数据库失败：" + e.message }); }
  }

  // GET /api/db/stats：各集合存活 / 软删条数（观测生命周期用）
  if (urlPath === "/api/db/stats") {
    try { return sendJson(res, 200, { ok: true, stats: DB.stats() }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: e.message }); }
  }

  // POST /api/db/import：把 localStorage 旧数据灌进库；onlyIfEmpty 时只填空集合
  if (urlPath === "/api/db/import") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    try {
      const report = DB.importDump(body.dump || {}, body.onlyIfEmpty !== false);
      return sendJson(res, 200, { ok: true, report });
    } catch (e) { return sendJson(res, 500, { ok: false, msg: "导入失败：" + e.message }); }
  }

  // POST /api/db/purge：物理清除软删记录。body.days 默认 30
  if (urlPath === "/api/db/purge") {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body = {};
    try { body = await readBody(req); } catch (e) { body = {}; }
    const days = Number.isFinite(+body.days) ? +body.days : 30;
    try { return sendJson(res, 200, { ok: true, purged: DB.purge(days) }); }
    catch (e) { return sendJson(res, 500, { ok: false, msg: "清理失败：" + e.message }); }
  }

  // POST /api/db/{集合名}：整表替换；GET 单集合
  const dm = urlPath.match(/^\/api\/db\/([A-Za-z]+)$/);
  if (dm) {
    const key = dm[1];
    if (!DB_KEYS.includes(key)) return sendJson(res, 404, { ok: false, msg: "未知集合：" + key });
    if (req.method === "GET") {
      try { return sendJson(res, 200, { ok: true, value: DB.read(key) }); }
      catch (e) { return sendJson(res, 500, { ok: false, msg: e.message }); }
    }
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }
    try {
      const r = DB.replace(key, body.value);
      return sendJson(res, 200, { ok: true, key, ...r });
    } catch (e) {
      return sendJson(res, 400, { ok: false, msg: "写入「" + key + "」失败：" + e.message });
    }
  }

  // POST /api/report/{YYYY-MM}：把前端生成的月度复盘报告 md 写到 Obsidian 月度记录目录
  const rm = urlPath.match(/^\/api\/report\/(\d{4}-\d{2})$/);
  if (rm) {
    if (req.method !== "POST") return sendJson(res, 405, { ok: false, msg: "method not allowed" });
    const ym = rm[1];
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }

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

  const m = urlPath.match(/^\/api\/finance\/(\d{4}-\d{2})$/);
  if (!m) return sendJson(res, 404, { ok: false, msg: "unknown api" });
  const ym = m[1];

  if (req.method === "POST") {
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJson(res, 400, { ok: false, msg: "请求体不是合法 JSON" }); }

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
function listen(port) {
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      const urlPath = decodeURIComponent(url.pathname);
      if (urlPath.startsWith("/api/")) return handleApi(req, res, urlPath);
      return serveStatic(req, res, urlPath);
    } catch (e) {
      sendJson(res, 500, { ok: false, msg: "server error: " + e.message });
    }
  });
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      if (port < PORT_BASE + 5) { server.close(); listen(port + 1); }
      else console.error("端口都被占用，请关闭占用进程后重试");
    } else console.error(e);
  });
  server.listen(port, "127.0.0.1", () => {
    const url = "http://127.0.0.1:" + port;
    console.log("生活系统已启动：" + url);
    console.log("关闭本窗口即停止服务。数据仅在本机。");
    if (process.platform === "win32") exec('start "" "' + url + '"');
    else console.log("请手动打开 " + url);
  });
}

listen(PORT_BASE);

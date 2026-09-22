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
const OBS_CATS = ["居住", "餐饮", "交通", "购物", "娱乐", "医疗", "教育学习", "人情社交", "旅行", "其他"];

/* 理财模块（原 wealth-dashboard 已融合为本项目子目录 wealth/，第三分页 iframe 引用） */
const WD_ROOT = path.join(__dirname, "wealth");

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

function fmtNum(v) { return String(Math.round(v * 100) / 100); }

/* 更新 md：安全策略（只记大额模式）
 * 1) 不改正文任何数字：收入合计 / 支出合计 / 结余 / 储蓄率一律由用户月底自行总结
 *    （日常零散支出不记录，系统里的支出只是大额，自动填合计会误导）
 * 2) 只在文末维护「生活系统同步」小节，列出当月收入明细 + 大额消费明细，作为复盘素材
 * 3) 每次整段替换该小节；手写内容、frontmatter 与其他小节绝不触碰，写文件前另有备份
 */
function escCell(s) {
  return String(s == null ? "" : s).replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
}

function detailTable(rows) {
  const head = "| 日期 | 分类 | 金额（元） | 备注 |\n| --- | --- | ---: | --- |";
  if (!rows.length) return head + "\n| _本月无记录_ |  |  |  |";
  const body = rows.map((t) =>
    "| " + t.date + " | " + escCell(t.category) + " | " + fmtNum(t.amount) + " | " + escCell(t.note) + " |"
  ).join("\n");
  const subtotal = Math.round(rows.reduce((a, t) => a + (+t.amount || 0), 0) * 100) / 100;
  return head + "\n" + body + "\n| **小计** |  | **" + fmtNum(subtotal) + "** |  |";
}

function updateMd(text, ym, payload) {
  const inc = [], out = [];
  for (const t of payload.transactions || []) {
    if (!t.date || !String(t.date).startsWith(ym)) continue;
    // 老数据收入分类写死为「收入」，统一归入「其他」（与前端 engine 口径一致）
    const row = {
      date: String(t.date),
      category: t.type === "in"
        ? (t.category && t.category !== "收入" ? t.category : "其他")
        : (t.category || "其他"),
      amount: Math.round((+t.amount || 0) * 100) / 100,
      note: t.note || ""
    };
    (t.type === "in" ? inc : out).push(row);
  }
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  inc.sort(byDate);
  out.sort(byDate);

  const syncBlock =
    "## 八、生活系统同步（自动生成）\n\n" +
    "> 由「生活系统」同步生成，时间：" + new Date().toLocaleString("zh-CN") + "\n" +
    "> 仅含已记录的收入与大额消费；日常零散支出不记录，月度真实收支、结余请自行总结。\n\n" +
    "**收入明细**（共 " + inc.length + " 笔）\n\n" + detailTable(inc) + "\n\n" +
    "**大额消费明细**（共 " + out.length + " 笔）\n\n" + detailTable(out) + "\n";

  const lines = text.split("\n");
  const changed = ["收入 " + inc.length + " 笔", "大额消费 " + out.length + " 笔"];
  // 兼容旧小节标题「生活系统流水汇总」，命中后整段替换为新版「生活系统同步」
  const syncIdx = lines.findIndex((l) => /生活系统(流水汇总|同步)/.test(l));
  if (syncIdx >= 0) {
    // 替换旧小节：从该行向上找 ## 标题，向下到下一个 ## 或末尾
    let start = syncIdx;
    while (start > 0 && !/^#{2,3}\s/.test(lines[start])) start--;
    let end = lines.length;
    for (let i = syncIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { end = i; break; }
    }
    lines.splice(start, end - start, syncBlock);
    changed.push("已更新「生活系统同步」小节");
  } else {
    lines.push("\n---\n\n" + syncBlock);
    changed.push("已追加「生活系统同步」小节");
  }

  return { text: lines.join("\n"), changed };
}

/* ---------- API ---------- */
async function handleApi(req, res, urlPath) {
  // GET /api/health
  if (urlPath === "/api/health") return sendJson(res, 200, { ok: true, app: "life-system-server" });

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

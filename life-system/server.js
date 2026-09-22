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

/* 更新 md：安全策略
 * 1) 收入合计 / 支出合计 / 汇总表（总收入·总支出·结余·储蓄率）→ 以生活系统为权威
 * 2) 分类明细行一律不覆盖（可能是手写评估，如"人情社交·生日礼物 250–300"）
 * 3) 文末追加/替换「生活系统流水汇总」小节，附分类明细，可追溯
 */
function updateMd(text, ym, payload) {
  const catSum = {};
  const incCatSum = {};
  let income = 0, out = 0;
  for (const t of payload.transactions || []) {
    if (!t.date || !String(t.date).startsWith(ym)) continue;
    if (t.type === "in") {
      income += +t.amount || 0;
      // 老数据收入分类写死为「收入」，统一归入「其他」（与前端 engine 口径一致）
      const c = t.category && t.category !== "收入" ? t.category : "其他";
      incCatSum[c] = (incCatSum[c] || 0) + (+t.amount || 0);
    } else {
      const c = t.category || "其他";
      catSum[c] = (catSum[c] || 0) + (+t.amount || 0);
      out += +t.amount || 0;
    }
  }
  income = Math.round(income * 100) / 100;
  out = Math.round(out * 100) / 100;
  const balance = Math.round((income - out) * 100) / 100;
  const rate = income > 0 ? Math.round((balance / income) * 1000) / 10 + "%" : "—";

  const lines = text.split("\n");
  const changed = [];
  let section = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#{1,3}\s/.test(line)) {
      if (/本月收入/.test(line)) section = "income";
      else if (/本月支出/.test(line)) section = "expense";
      else if (/本月汇总/.test(line)) section = "summary";
      else section = "";
    }
    const m = line.match(/^\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/);
    if (m) {
      const cell1 = m[1].replace(/\*\*/g, "").trim();
      const cell2 = m[2].trim();
      if (section === "income" && /收入合计/.test(cell1)) {
        lines[i] = line.replace(m[2], fmtNum(income));
        changed.push("收入合计 = " + fmtNum(income));
      } else if (section === "expense" && /支出合计/.test(cell1)) {
        lines[i] = line.replace(m[2], fmtNum(out));
        changed.push("支出合计 = " + fmtNum(out));
      }
      continue;
    }
    // 汇总表为 2 列表格：| 指标 | 数值 |
    if (section === "summary") {
      const m2 = line.match(/^\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/);
      if (m2) {
        const cell1 = m2[1].replace(/\*\*/g, "").trim();
        if (/^总收入/.test(cell1)) { lines[i] = line.replace(m2[2], fmtNum(income)); changed.push("总收入 = " + fmtNum(income)); }
        else if (/^总支出/.test(cell1)) { lines[i] = line.replace(m2[2], fmtNum(out)); changed.push("总支出 = " + fmtNum(out)); }
        else if (/^结余/.test(cell1)) { lines[i] = line.replace(m2[2], fmtNum(balance)); changed.push("结余 = " + fmtNum(balance)); }
        else if (/^储蓄率/.test(cell1)) { lines[i] = line.replace(m2[2], rate); changed.push("储蓄率 = " + rate); }
      }
    }
  }

  // 追加/替换「生活系统流水汇总」小节
  const incRows = Object.keys(incCatSum).sort().map((c) =>
    "| " + c + " | " + fmtNum(incCatSum[c]) + " |"
  ).join("\n");
  const catRows = Object.keys(catSum).sort().map((c) =>
    "| " + c + " | " + fmtNum(catSum[c]) + " |"
  ).join("\n");
  const syncBlock =
    "## 八、生活系统流水汇总（自动生成）\n\n" +
    "> 由「生活系统」记账同步生成，时间：" + new Date().toLocaleString("zh-CN") + "\n\n" +
    "| 项目 | 金额（元） |\n| --- | ---: |\n" +
    "| 收入 | " + fmtNum(income) + " |\n" +
    "| 支出 | " + fmtNum(out) + " |\n" +
    "| 结余 | " + fmtNum(balance) + " |\n" +
    "| 储蓄率 | " + rate + " |\n" +
    (incRows ? "\n**收入分类明细**\n\n| 分类 | 金额（元） |\n| --- | ---: |\n" + incRows + "\n" : "") +
    (catRows ? "\n**支出分类明细**\n\n| 分类 | 金额（元） |\n| --- | ---: |\n" + catRows + "\n" : "");

  const syncIdx = lines.findIndex((l) => /生活系统流水汇总/.test(l));
  if (syncIdx >= 0) {
    // 替换旧小节：从该行向上找 ## 标题，向下到下一个 ## 或末尾
    let start = syncIdx;
    while (start > 0 && !/^#{2,3}\s/.test(lines[start])) start--;
    let end = lines.length;
    for (let i = syncIdx + 1; i < lines.length; i++) {
      if (/^#{2,3}\s/.test(lines[i])) { end = i; break; }
    }
    lines.splice(start, end - start, syncBlock);
    changed.push("已更新「生活系统流水汇总」小节");
  } else {
    lines.push("\n---\n\n" + syncBlock);
    changed.push("已追加「生活系统流水汇总」小节");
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

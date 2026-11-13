#!/usr/bin/env node
/**
 * sync-knowledge.mjs — git-diff-knowledge-update 辅助脚本
 *
 * 知识库已拆为 7 册（入口 `.Agent/knowledge/00-索引.md`）。本脚本：
 *   1. 读 git diff，列出变更文件 / 变更要点 / 受影响章节（带对应的那一册）；
 *   2. --apply 时把一条变更日志追加到「当前月份」的日志册
 *      `.Agent/knowledge/06-变更日志-YYYY-MM.md`，该册不存在则自动新建。
 *
 * 用法：
 *   node sync-knowledge.mjs                 # 对比 HEAD，仅输出建议
 *   node sync-knowledge.mjs --range=HEAD~3  # 对比最近 3 个提交
 *   node sync-knowledge.mjs --apply         # 对比 HEAD 并追加变更日志
 *
 * 零第三方依赖；Windows / Linux / macOS 均可用。
 */
"use strict";

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* 项目根 = 脚本目录向上 3 级（skills/git-diff-knowledge-update/ -> .Agent/ -> life-system/） */
const ROOT = path.resolve(__dirname, "../../..");
const KNOW_DIR = path.join(ROOT, ".Agent", "knowledge");
const INDEX_FILE = path.join(KNOW_DIR, "00-索引.md");

/* 参数解析 */
const args = process.argv.slice(2);
const rangeArg = args.find((a) => a.startsWith("--range="));
const RANGE = rangeArg ? rangeArg.slice("--range=".length) : "HEAD";
const APPLY = args.includes("--apply");

/* 文件 → 章节映射（按分层后的路径匹配；ch 用的仍是原 §编号，跨册通用） */
const CHAPTER_MAP = [
  { match: /js\/core\/rules-config\.js$/, ch: "§2.2 RULES", book: "02-模块与函数.md", note: "规则常量可能变化" },
  { match: /js\/core\/logger\.js$/, ch: "§2.1 Logger", book: "02-模块与函数.md", note: "日志接口变化时更新" },
  { match: /js\/core\/modules\.js$/, ch: "§2 加载顺序", book: "02-模块与函数.md", note: "依赖声明/加载顺序变化" },
  { match: /js\/domain\/engine\.js$/, ch: "§2.3 Engine 函数清单", book: "02-模块与函数.md", note: "新增/删除函数需更新清单" },
  { match: /js\/domain\/tasks\.js$/, ch: "§2.3 Engine 函数清单", book: "02-模块与函数.md", note: "任务模块函数变化" },
  { match: /js\/data\/store\.js$/, ch: "§2.4 Store + §3 数据模型", book: "02-模块与函数.md / 03-数据模型.md", note: "存储键/结构可能变化" },
  { match: /js\/ui\/app\.js$/, ch: "§1.1 主壳页面 + §2.5 app 层", book: "01-路由与页面.md / 02-模块与函数.md", note: "page/methods/路由可能变化" },
  { match: /js\/ui\/app-templates\.js$/, ch: "§2.6 渲染模板", book: "02-模块与函数.md", note: "页面段落增减" },
  { match: /js\/ui\/.*mixin\.js$/, ch: "§2.5 app 层 / §2.8 mixin", book: "02-模块与函数.md", note: "交互方法变化" },
  { match: /js\/ui\/wealth-panel\.js$/, ch: "§4 理财面板", book: "04-理财与-server.md", note: "内联理财面板变化" },
  { match: /js\/core\/wealth-rules-config\.js$/, ch: "§4.1 WDRULES", book: "04-理财与-server.md", note: "理财规则块可能变化" },
  { match: /js\/domain\/wealth-engine\.js$/, ch: "§4.2 wealth Engine", book: "04-理财与-server.md", note: "档位/仓位/评分函数可能变化" },
  { match: /js\/data\/wealth-(store|loader|market)\.js$/, ch: "§4.3 wealth store / 行情", book: "04-理财与-server.md", note: "wd_* 存储与行情加载可能变化" },
  { match: /db\/schema\.js$/, ch: "§3 数据模型", book: "03-数据模型.md", note: "表/列/集合映射变化（SOP-8）" },
  { match: /server\.js$/, ch: "§1.3 API + §5 server", book: "01-路由与页面.md / 04-理财与-server.md", note: "API 路由/同步策略可能变化" },
  { match: /index\.html$/, ch: "§2 加载顺序", book: "02-模块与函数.md", note: "script 顺序可能变化" },
  { match: /tests\/.*\.(js|mjs)$/, ch: "测试", book: "—（测的是哪册就同步哪册）", note: "新增断言通常对应某条坑位，考虑也写进 experience" },
  { match: /\.md$/, ch: "文档体系", book: "00-索引.md", note: "README/docs 变更不自动同步，需人工判断归哪册" }
];

/* 变更要点提取正则 */
const RE_FUNC = /^\+\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/;
const RE_CONST = /^\+\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/;
const RE_METHOD = /^\+\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{\s*$/;
const RE_API = /^\+\s*[^/]*(\/api\/[A-Za-z0-9_\-/{}:]+)/;
const RE_KEY = /^\+\s*[^"]*["']((?:ls|wd)_[A-Za-z0-9_]+)["']/;

/* ---------- git 读取 ---------- */
function git(argsList) {
  return execFileSync("git", argsList, { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

function getStat(range) {
  try { return git(["diff", "--stat", range]); }
  catch (e) { return ""; }
}

function getDiff(range) {
  try { return git(["diff", range]); }
  catch (e) { return ""; }
}

/* ---------- 解析 ---------- */
function parseFiles(statText) {
  const files = [];
  for (const line of statText.split("\n")) {
    const m = /^\s*([^|]+)\s+\|\s+(\d+)\s+([+-]+)\s*$/.exec(line.trim());
    if (m) files.push({ file: m[1].trim(), lines: +m[2] });
  }
  return files;
}

function parseHunks(diffText) {
  const fileBlocks = [];
  const parts = diffText.split("diff --git ");
  parts.shift();
  for (const part of parts) {
    const firstLine = part.split("\n")[0];
    const m = /^a\/(.+?) b\/(.+)$/.exec(firstLine);
    if (!m) continue;
    const body = part.split("\n").slice(1).join("\n");
    fileBlocks.push({ file: m[2], body });
  }
  return fileBlocks;
}

function extractPoints(fileBlocks) {
  const funcs = [], consts = [], methods = [], apis = [], keys = [];
  for (const blk of fileBlocks) {
    const isMethodFile = /js\/(domain|data|ui)\/.*\.js$/.test(blk.file);
    for (const line of blk.body.split("\n")) {
      if (!line.startsWith("+")) continue;
      let m;
      if ((m = RE_FUNC.exec(line))) funcs.push({ f: blk.file, n: m[1] });
      if ((m = RE_CONST.exec(line))) consts.push({ f: blk.file, n: m[1] });
      if (isMethodFile && (m = RE_METHOD.exec(line))) methods.push({ f: blk.file, n: m[1] });
      if ((m = RE_API.exec(line))) apis.push({ f: blk.file, n: m[1] });
      if ((m = RE_KEY.exec(line))) keys.push({ f: blk.file, n: m[1] });
    }
  }
  return { funcs, consts, methods, apis, keys };
}

/* ---------- 章节建议 ---------- */
function suggestChapters(files) {
  const out = [];
  for (const f of files) {
    const hit = CHAPTER_MAP.find((c) => c.match.test(f.file));
    if (hit) out.push({ file: f.file, ch: hit.ch, book: hit.book, note: hit.note });
  }
  return out;
}

/* ---------- 变更日志册（按月份） ---------- */
function ymOf(dateStr) {
  return dateStr.slice(0, 7);
}

function logFileName(ym) {
  return "06-变更日志-" + ym + ".md";
}

function logAnchor(ym) {
  return "## 7. 变更日志 · " + ym;
}

function ensureLogFile(ym) {
  const file = path.join(KNOW_DIR, logFileName(ym));
  if (existsSync(file)) return { file, created: false };
  const header = [
    "# 06 · 变更日志 · " + ym,
    "",
    "> 项目事实：代码现在长什么样。**返回索引**：[00-索引.md](00-索引.md)",
    "",
    "> 上一册：[05-约定与坑位.md](05-约定与坑位.md)",
    "",
    logAnchor(ym),
    ""
  ].join("\n") + "\n";
  writeFileSync(file, header, "utf8");
  return { file, created: true };
}

/* ---------- 主流程 ---------- */
const statText = getStat(RANGE);
const diffText = getDiff(RANGE);

const files = parseFiles(statText);
if (!files.length) {
  console.log("没有检测到变更（范围: " + RANGE + "）。先 git add + commit 再运行。");
  process.exit(0);
}

const fileBlocks = parseHunks(diffText);
const pts = extractPoints(fileBlocks);
const chapters = suggestChapters(files);

const today = new Date().toISOString().slice(0, 10);
const keyPoints = [];
for (const f of pts.funcs) keyPoints.push("函数 " + f.n + "(" + f.f + ")");
for (const f of pts.methods) keyPoints.push("方法 " + f.n + "(" + f.f + ")");
for (const f of pts.consts) keyPoints.push("常量 " + f.n + "(" + f.f + ")");
for (const f of pts.apis) keyPoints.push("API " + f.n + "(" + f.f + ")");
for (const f of pts.keys) keyPoints.push("存储键 " + f.n + "(" + f.f + ")");
const summary = keyPoints.length
  ? keyPoints.slice(0, 12).join("；") + (keyPoints.length > 12 ? "；…" : "")
  : "（未自动识别出函数/API/键变更，请人工核对 diff）";

const affected = chapters.length
  ? chapters.map((c) => c.ch).join(" / ")
  : "（无明确映射章节，请人工判断）";

/* ---------- 输出 ---------- */
console.log("=== git-diff-knowledge-update 摘要 ===");
console.log("范围: " + RANGE + " | 变更文件: " + files.length + " 个");
console.log("\n[变更文件]");
for (const f of files) console.log("  " + f.file + "  (+" + f.lines + " 行)");
console.log("\n[变更要点]");
console.log("  " + summary);
console.log("\n[受影响章节 · 该改哪一册]");
for (const c of chapters) console.log("  - " + c.ch + " → " + c.book + "（" + c.file + "）：" + c.note);
if (!chapters.length) console.log("  （无映射，人工判断）");
console.log("\n[提醒] 脚本只追加变更日志；正文（函数清单 / 数据模型 / 路由）仍要人工改到对应那一册。");
if (existsSync(INDEX_FILE)) console.log("  入口: .Agent/knowledge/00-索引.md");

/* ---------- --apply：追加变更日志 ---------- */
if (APPLY) {
  const ym = ymOf(today);
  const { file: logFile, created } = ensureLogFile(ym);
  if (created) {
    console.log("\n[--apply] 本月日志册不存在，已新建 " + logFileName(ym) + "（记得在 00-索引.md 的「七册一览」补一行）");
  }
  const doc = readFileSync(logFile, "utf8");
  const anchor = logAnchor(ym);
  const logLine = "- [" + today + "] " + RANGE + " → " + summary + " → " + affected;
  if (doc.includes(logLine)) {
    console.log("\n[--apply] 变更日志已存在，跳过。");
  } else if (doc.includes(anchor)) {
    const idx = doc.indexOf(anchor) + anchor.length;
    let rest = doc.slice(idx);
    rest = rest.replace(/^[\s\S]*?（暂无记录[\s\S]*?）\n?/, "");
    const nl = rest.startsWith("\n") ? "\n" : "\n\n";
    const next = doc.slice(0, idx) + nl + logLine + "\n" + rest;
    writeFileSync(logFile, next, "utf8");
    console.log("\n[--apply] 已追加变更日志到 " + logFileName(ym) + " §7。");
  } else {
    console.log("\n[--apply 失败] " + logFileName(ym) + " 缺少「" + anchor + "」锚点。");
    process.exit(1);
  }
} else {
  console.log("\n[提示] 未使用 --apply，仅输出建议。确认无误后运行：");
  console.log("  node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=" + RANGE + " --apply");
}

#!/usr/bin/env node
/**
 * sync-knowledge.mjs — git-diff-knowledge-update 辅助脚本
 * 读取 git diff，解析变更要点，对照 .Agent/knowledge/knowledge.md 输出受影响章节建议；
 * --apply 时自动把一条变更日志追加到 knowledge.md §7。
 *
 * 用法：
 *   node sync-knowledge.mjs                 # 对比 HEAD，仅输出建议
 *   node sync-knowledge.mjs --range=HEAD~3  # 对比最近 3 个提交
 *   node sync-knowledge.mjs --apply         # 对比 HEAD 并追加变更日志
 *
 * 零第三方依赖；Windows/Linux/macOS 均可用。
 */
"use strict";

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* 项目根 = 脚本目录向上 3 级（skills/git-diff-knowledge-update/ -> .Agent/ -> life-system/） */
const ROOT = path.resolve(__dirname, "../../..");
const KNOWLEDGE = path.join(ROOT, ".Agent", "knowledge", "knowledge.md");

/* 参数解析 */
const args = process.argv.slice(2);
const rangeArg = args.find((a) => a.startsWith("--range="));
const RANGE = rangeArg ? rangeArg.slice("--range=".length) : "HEAD";
const APPLY = args.includes("--apply");

/* 文件 → knowledge.md 章节映射（按目录/文件名匹配） */
const CHAPTER_MAP = [
  { match: /js\/rules-config\.js$/, ch: "§2.2 RULES", note: "规则常量可能变化" },
  { match: /js\/engine\.js$/, ch: "§2.3 Engine 函数清单", note: "新增/删除函数需更新清单" },
  { match: /js\/store\.js$/, ch: "§2.4 Store + §3 数据模型", note: "存储键/结构可能变化" },
  { match: /js\/app\.js$/, ch: "§1.1 主壳页面 + §2.5 app 层", note: "page/methods/路由可能变化" },
  { match: /js\/logger\.js$/, ch: "§2.1 Logger", note: "日志接口变化时更新" },
  { match: /server\.js$/, ch: "§1.3 API + §5 server", note: "API 路由/同步策略可能变化" },
  { match: /wealth\/js\/rules-config\.js$/, ch: "§4.1 WDRULES", note: "理财规则块可能变化" },
  { match: /wealth\/js\/engine\.js$/, ch: "§4.2 wealth Engine", note: "档位/仓位/评分函数可能变化" },
  { match: /wealth\/js\/store\.js$/, ch: "§4.3 wealth store", note: "wd_* 存储可能变化" },
  { match: /wealth\/js\/data-loader\.js$/, ch: "§4.3 data-loader", note: "行情加载可能变化" },
  { match: /wealth\/js\/app\.js$/, ch: "§1.2 wealth tab + §4", note: "tab/交互可能变化" },
  { match: /index\.html$/, ch: "§2 加载顺序", note: "script 顺序可能变化" },
  { match: /wealth\/index\.html$/, ch: "§4 加载顺序", note: "script 顺序可能变化" },
  { match: /\.md$/, ch: "文档体系", note: "README/REQUIREMENTS/ARCHITECTURE 变更不自动同步，需人工" }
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
  /* 按 diff 头分文件 */
  const fileBlocks = [];
  const headerRe = /^diff --git a\/(.+?) b\/(.+)$/gm;
  let last = null;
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
    const isMethodFile = /js\/(app|engine|store)\.js$/.test(blk.file) || /wealth\/js\/(app|engine|store|data-loader)\.js$/.test(blk.file);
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
    if (hit) out.push({ file: f.file, ch: hit.ch, note: hit.note });
  }
  return out;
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
console.log("\n[受影响章节]");
for (const c of chapters) console.log("  - " + c.ch + "（" + c.file + "）：" + c.note);
if (!chapters.length) console.log("  （无映射，人工判断）");

/* ---------- --apply：追加变更日志 ---------- */
if (APPLY) {
  if (!existsSync(KNOWLEDGE)) {
    console.log("\n[--apply 失败] 未找到 " + KNOWLEDGE);
    process.exit(1);
  }
  const doc = readFileSync(KNOWLEDGE, "utf8");
  const anchor = "## 7. 变更日志";
  const logLine = "- [" + today + "] " + RANGE + " → " + summary + " → " + affected;
  if (doc.includes(logLine)) {
    console.log("\n[--apply] 变更日志已存在，跳过。");
  } else if (doc.includes(anchor)) {
    /* 在变更日志标题下插入（保留「暂无记录」占位行的处理） */
    const idx = doc.indexOf(anchor) + anchor.length;
    let rest = doc.slice(idx);
    rest = rest.replace(/^[\s\S]*?（暂无记录[\s\S]*?）\n?/, "");
    const nl = rest.startsWith("\n") ? "\n" : "\n\n";
    const next = doc.slice(0, idx) + nl + logLine + "\n" + rest;
    writeFileSync(KNOWLEDGE, next, "utf8");
    console.log("\n[--apply] 已追加变更日志到 knowledge.md §7。");
  } else {
    console.log("\n[--apply 失败] knowledge.md 缺少「## 7. 变更日志」锚点。");
    process.exit(1);
  }
} else {
  console.log("\n[提示] 未使用 --apply，仅输出建议。确认无误后运行：");
  console.log("  node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=" + RANGE + " --apply");
}

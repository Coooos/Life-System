#!/usr/bin/env node
/**
 * sync-knowledge.mjs — git-diff-knowledge-update 辅助脚本
 *
 * 知识库按「一个页面一册」组织（入口 `.agent/knowledge/00-索引.md`）。本脚本：
 *   1. 读 git diff，列出变更文件 / 变更要点 / 受影响页面册（带册名与小节）；
 *   2. --apply 时把一条变更日志追加到「当前月份」的日志册
 *      `.agent/knowledge/08-变更日志-YYYY-MM.md`，该册不存在则自动新建。
 *
 * 用法（SOP-7：任务分支合回 dev 前跑；发版用 main...dev）：
 *   node sync-knowledge.mjs                    # 默认对比 dev...HEAD，仅输出建议
 *   node sync-knowledge.mjs --range=main...dev # 发版前：对比 dev 相对 main 的全部变化
 *   node sync-knowledge.mjs --apply            # 追加一行摘要式变更日志（整行 ≤600 字符）
 *
 * 零第三方依赖；Windows / Linux / macOS 均可用。
 */
"use strict";

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* 项目根 = 脚本目录向上 3 级（skills/git-diff-knowledge-update/ -> .agent/ -> life-system/） */
const ROOT = path.resolve(__dirname, "../../..");
const KNOW_DIR = path.join(ROOT, ".agent", "knowledge");
const INDEX_FILE = path.join(KNOW_DIR, "00-索引.md");

/* 参数解析 */
const args = process.argv.slice(2);
const rangeArg = args.find((a) => a.startsWith("--range="));
const RANGE = rangeArg ? rangeArg.slice("--range=".length) : "dev...HEAD";
const APPLY = args.includes("--apply");

/* 文件 → 章节映射（按分层后的路径匹配；ch 用的仍是原 §编号，跨册通用） */
const CHAPTER_MAP = [
  /* 一个页面一册：匹配到哪个文件，就告诉你「改哪册的哪一节」 */
  { match: /js\/core\/rules-config\.js$/, ch: "07 §2 RULES", book: "07-地基.md", note: "规则常量可能变化（改上限时测试别写死数字）" },
  { match: /js\/core\/wealth-rules-config\.js$/, ch: "04 §4.1 WDRULES", book: "04-理财.md", note: "理财规则块可能变化" },
  { match: /js\/core\/logger\.js$/, ch: "07 §1.2 / 06 §1", book: "07-地基.md / 06-设置与数据.md", note: "日志接口与级别设置" },
  { match: /js\/core\/modules\.js$/, ch: "07 §1.2 加载顺序", book: "07-地基.md", note: "依赖声明/加载顺序变化" },
  { match: /js\/domain\/engine\.js$/, ch: "01 §4 / 02 §4", book: "01-行动中心.md / 02-数据分析.md", note: "打卡/三态/目标归 01，评分/统计/热力图归 02" },
  { match: /js\/domain\/tasks\.js$/, ch: "01 §2", book: "01-行动中心.md", note: "任务模块函数变化" },
  { match: /js\/domain\/points\.js$/, ch: "05 §4", book: "05-奖励.md", note: "积分规则/商品增删变化" },
  { match: /js\/domain\/(dashboard|report)\.js$/, ch: "02 §4", book: "02-数据分析.md", note: "仪表盘聚合或月报生成变化" },
  { match: /js\/domain\/(anniversary|lunar)\.js$/, ch: "01 §4.6", book: "01-行动中心.md", note: "倒数日/农历逻辑变化" },
  { match: /js\/domain\/wealth-engine\.js$/, ch: "04 §4.2", book: "04-理财.md", note: "档位/仓位/评分函数可能变化" },
  { match: /js\/data\/wealth-(store|loader|market|seed)\.js$/, ch: "04 §2/§3", book: "04-理财.md", note: "wd_* 存储与行情加载可能变化" },
  { match: /js\/data\/store\.js$/, ch: "07 §3 + 06 §4", book: "07-地基.md / 06-设置与数据.md", note: "读写机制归 07，导入导出归 06" },
  { match: /js\/ui\/app\.js$/, ch: "00 §1 + 01 §2", book: "00-索引.md / 01-行动中心.md", note: "page/navGroups/锚点可能变化" },
  { match: /js\/ui\/templates\/[\w-]+\.js$/, ch: "各册 §1 页面结构", book: "对应页面册", note: "模板按页一个文件，哪个页面段落变了就改哪册" },
  { match: /css\/0[1-7]-[\w-]+\.css$/, ch: "07 §6 设计系统", book: "07-地基.md", note: "主壳样式按分节拆分，改哪一节就动哪个文件（顺序不能改）" },
  { match: /js\/ui\/app-life\.mixin\.js$/, ch: "01 §2", book: "01-行动中心.md", note: "打卡/目标/热力图交互变化（复盘与趣事在 app-review.mixin.js）" },
  { match: /js\/ui\/app-review\.mixin\.js$/, ch: "03 §2", book: "03-复盘.md", note: "周月复盘/趋势图/趣事交互变化" },
  { match: /js\/ui\/app-finance\.mixin\.js$/, ch: "03 §2", book: "03-复盘.md", note: "收支交互变化" },
  { match: /js\/ui\/app-shop\.mixin\.js$/, ch: "05 §2", book: "05-奖励.md", note: "商城交互变化" },
  { match: /js\/ui\/app-anniversary\.mixin\.js$/, ch: "01 §2", book: "01-行动中心.md", note: "倒数日交互变化" },
  { match: /js\/ui\/app-dashboard\.mixin\.js$/, ch: "02 §2", book: "02-数据分析.md", note: "仪表盘交互变化" },
  { match: /js\/ui\/.*mixin\.js$/, ch: "对应页面册 §2", book: "对应页面册", note: "交互方法变化" },
  { match: /js\/ui\/wealth-panel\.js$/, ch: "04 §1", book: "04-理财.md", note: "内联理财面板变化" },
  { match: /db\/schema\.js$/, ch: "07 §4", book: "07-地基.md", note: "表/列/集合映射变化（SOP-8 三处齐改）" },
  { match: /db\/index\.js$/, ch: "07 §4.3", book: "07-地基.md", note: "生命周期/级联/purge 变化" },
  { match: /server-sync\.js$/, ch: "03 §4 + 07 §5.2", book: "03-复盘.md / 07-地基.md", note: "同步策略变化，跑 server-sync.test.js" },
  { match: /server\.js$/, ch: "07 §5", book: "07-地基.md", note: "API 路由/防护变化（改完必须重启 8848）" },
  { match: /index\.html$/, ch: "07 §1.2", book: "07-地基.md", note: "script 顺序可能变化" },
  { match: /css\/wealth\.css$/, ch: "04 §2", book: "04-理财.md", note: "理财样式只在 .wd-page 作用域内" },
  { match: /css\/style\.css$/, ch: "07 §6 设计系统", book: "07-地基.md", note: "改样式先改 :root 变量" },
  { match: /tests\/.*\.(js|mjs)$/, ch: "测试", book: "—（测的是哪个页面就同步哪册）", note: "新增断言通常对应某条坑位，考虑也写进 experience" },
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
  /* core.quotepath=false：中文文件名原样输出，不转成 \xxx 八进制 */
  return execFileSync("git", ["-c", "core.quotepath=false", ...argsList], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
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
  return "08-变更日志-" + ym + ".md";
}

function logAnchor(ym) {
  return "## 7. 变更日志 · " + ym;
}

function ensureLogFile(ym) {
  const file = path.join(KNOW_DIR, logFileName(ym));
  if (existsSync(file)) return { file, created: false };
  const header = [
    "# 08 · 变更日志 · " + ym,
    "",
    "> 项目事实：代码现在长什么样。**返回索引**：[00-索引.md](00-索引.md)",
    "",
    "> 上一册：[07-地基.md](07-地基.md)",
    "",
    "> 变更日志只留一行摘要（单条 ≤600 字符）；完整改动看 git log，细节看对应知识册。",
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
  console.log("没有检测到变更（范围: " + RANGE + "）。若在任务分支，先 git add + commit 再运行；合并前用默认 dev...HEAD，发版用 main...dev。");
  process.exit(0);
}

const fileBlocks = parseHunks(diffText);
const pts = extractPoints(fileBlocks);
const chapters = suggestChapters(files);

const today = ymdLocal();
function ymdLocal(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
function compact(s, n) { return s.length > n ? s.slice(0, n) + "…" : s; }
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
if (existsSync(INDEX_FILE)) console.log("  入口: .agent/knowledge/00-索引.md");

/* ---------- --apply：追加变更日志 ---------- */
if (APPLY) {
  const ym = ymOf(today);
  const { file: logFile, created } = ensureLogFile(ym);
  if (created) {
    console.log("\n[--apply] 本月日志册不存在，已新建 " + logFileName(ym) + "（记得在 00-索引.md 的「二、册清单」表补一行）");
  }
  const doc = readFileSync(logFile, "utf8");
  const anchor = logAnchor(ym);
  /* 只留一行短摘要：细节看 commit 日志和知识册；整行控制在 600 字符内（agent-lint 会查） */
  const logLine = "- [" + today + "] " + RANGE + " → " + compact(summary, 160);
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
  console.log("  node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=" + RANGE + " --apply");
}

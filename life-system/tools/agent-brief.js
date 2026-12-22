/* agent-brief.js — 交互式 AI（豆包 Agent / 手动对话）到生活系统「AI 周评」的桥接脚本
 *
 * tools/weekly-brief.js 的评语由脚本调用模型 API 生成；但很多场景里评语是
 * 交互式 Agent 写出来的（先出数据包 → Agent 按模板写评语 → 和用户聊几轮）。
 * 缺的只是最后一步「回写」。本脚本补这一步：把 Agent 写好的评语（+ 可选对话纪要）
 * 按 weekly-brief 完全相同的记录格式写入 aiReviews 与 Obsidian 访谈记录。
 *
 * 用法：
 *   node tools/agent-brief.js packet --week 2026-W51
 *   node tools/agent-brief.js submit --week 2026-W51 --file tools/out/2026-W51.review.md [--dialogue tools/out/2026-W51.dialogue.md]
 *   node tools/agent-brief.js list [--limit 5]
 *   node tools/agent-brief.js show --week 2026-W51
 *
 * 依赖：db/index.js（node:sqlite）、js/domain/engine.js、tools/weekly-brief.js、tools/ai-providers.js
 * 零第三方包。与 weekly-brief 共用同一套 packet / record / md 标记格式：
 * 记录 id = 区间|sha1(provider\0model) 前 12 位（同一区间+provider+model 覆盖，换模型并存），
 * 不新增表、不改 schema；旧版明文 id 的历史 marker / 库行仍可识别并在重写时迁移。
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const RULES = require("../js/core/rules-config.js");   // 必须先于 engine（engine 读 global.RULES）
const Engine = require("../js/domain/engine.js");
const { LifeDb, DEFAULT_FILE } = require("../db");
const { loadConfig } = require("./ai-providers.js");
const WB = require("./weekly-brief.js");

const PROVIDER_DEFAULT = "doubao-agent";
const MODEL_DEFAULT = "agent";
const DIALOGUE_HEADING = "### 与 AI 的对话纪要";
const COMMANDS = ["packet", "submit", "list", "show"];

const USAGE = [
  "用法：node tools/agent-brief.js <packet|submit|list|show> [选项]",
  "",
  "  packet   [--week <YYYY-Www> | --since <YYYY-MM-DD> --until <YYYY-MM-DD>]",
  "           生成当周数据包与提示词（等价于 weekly-brief.js --no-llm），不调模型、不回写",
  "  submit   --file <评语.md> [--dialogue <对话纪要.md>] [--week ... | --since/--until ...]",
  "           [--provider doubao-agent] [--model agent] [--out <目录>] [--md-dir <目录>] [--no-md]",
  "           把 Agent 写好的评语回写到 aiReviews + Obsidian 访谈记录（与 weekly-brief 同格式）",
  "  list     [--limit 5]                 最近的回写记录（id / 区间 / 模型 / 时间 / 字数）",
  "  show     --week <YYYY-Www> [--provider <名称>]   打印某区间最近一条评语全文",
  "",
  "通用：--db <文件>（默认 db/life-system.db）、--out <目录>（默认 tools/out）、--help",
  "",
  "流程：先 packet 出数据包 → Agent 按 <区间>.prompt.md 写 <区间>.review.md →",
  "      和用户对话后把纪要写 <区间>.dialogue.md → submit 回写。"
].join("\n");

/* ---------------- 参数 ---------------- */

function parseArgs(args) {
  const out = { cmd: "", dbPath: DEFAULT_FILE, out: WB.DEFAULT_OUT };
  if (!Array.isArray(args) || !args.length) return { help: true };
  if (args[0] === "--help" || args[0] === "-h") return { help: true };
  if (!COMMANDS.includes(args[0])) throw new Error("未知子命令：" + args[0] + "（可选：" + COMMANDS.join(" / ") + "）");
  out.cmd = args[0];
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    const next = () => {
      if (i + 1 >= args.length || String(args[i + 1]).startsWith("--")) throw new Error("参数 " + a + " 缺值");
      return args[++i];
    };
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--week") out.week = next();
    else if (a === "--since") out.since = next();
    else if (a === "--until") out.until = next();
    else if (a === "--file") out.file = next();
    else if (a === "--dialogue") out.dialogue = next();
    else if (a === "--db") out.dbPath = next();
    else if (a === "--provider") out.provider = next();
    else if (a === "--model") out.model = next();
    else if (a === "--out") out.out = next();
    else if (a === "--md-dir") out.mdDir = next();
    else if (a === "--no-md") out.noMd = true;
    else if (a === "--limit") out.limit = Number(next());
    else throw new Error("未知参数：" + a);
  }
  return out;
}

/* ---------------- 工具 ---------------- */

function writeFile(dir, name, content) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  /*  containment：name 可能来自 --provider 等外部输入，禁止 ../ 或绝对路径把文件写到 outDir 之外 */
  const base = path.resolve(dir);
  const file = path.resolve(base, name);
  if (file !== base && !file.startsWith(base + path.sep)) {
    throw new Error("拒绝写出产物目录之外的文件：" + name);
  }
  fs.writeFileSync(file, content, "utf8");
  return file;
}

/* 文件名片段消毒：provider 会进评语副本文件名，只保留文件名安全字符 */
function safeFileToken(s, fallback) {
  const cleaned = String(s == null ? "" : s).replace(/[^0-9A-Za-z._-]/g, "_").slice(0, 60);
  return cleaned || fallback;
}

function readTextFile(file, label) {
  const full = path.resolve(file);
  if (!fs.existsSync(full)) throw new Error(label + "不存在：" + full);
  const text = fs.readFileSync(full, "utf8").trim();
  if (!text) throw new Error(label + "是空的：" + full);
  return text;
}

function openDb(opts) {
  const dbPath = path.resolve(opts.dbPath || DEFAULT_FILE);
  if (!fs.existsSync(dbPath)) throw new Error("数据库不存在：" + dbPath);
  return { db: new LifeDb(dbPath).open(), opened: true };
}

/* ---------------- 子命令 ---------------- */

/* packet：等价于 weekly-brief.js --no-llm，产物为 <区间>.packet.json 与 <区间>.prompt.md */
async function runPacket(opts = {}) {
  return WB.run({
    week: opts.week, since: opts.since, until: opts.until,
    db: opts.db, dbPath: opts.dbPath, out: opts.out, noLlm: true, today: opts.today
  });
}

/* submit：把 Agent 写好的评语（+ 可选对话纪要）回写 aiReviews 与 Obsidian 访谈记录 */
function submitReview(opts = {}) {
  const today = opts.today || Engine.today();
  const range = WB.resolveRange(opts, today);
  if (!opts.file) throw new Error("submit 需要 --file <评语文件>");
  const reviewText = readTextFile(opts.file, "评语文件");
  let dialogueText = "";
  if (opts.dialogue) dialogueText = readTextFile(opts.dialogue, "对话纪要文件");
  const review = dialogueText ? reviewText + "\n\n" + DIALOGUE_HEADING + "\n\n" + dialogueText : reviewText;

  const provider = String(opts.provider || PROVIDER_DEFAULT).trim() || PROVIDER_DEFAULT;
  const model = String(opts.model || MODEL_DEFAULT).trim() || MODEL_DEFAULT;
  const config = opts.config || loadConfig(opts.configPath);
  const mdDir = opts.mdDir || (config.obsidian && config.obsidian.interviewDir) || "";
  /* 先验 md 目录，写库前就停下，避免评语写进库了才发现 Obsidian 目录写不进去 */
  if (!opts.noMd && mdDir && (!fs.existsSync(mdDir) || !fs.statSync(mdDir).isDirectory())) {
    throw new Error("md 目录不存在：" + mdDir + "（改 --md-dir，或配 ai.config.json 的 obsidian.interviewDir，或加 --no-md）");
  }

  let db = opts.db || null;
  let opened = false;
  if (!db) { const h = openDb(opts); db = h.db; opened = h.opened; }
  try {
    const store = db.all();
    const packet = WB.buildPacket(store, range, { today });
    const version = WB.promptVersion(WB.loadTemplate());
    const record = WB.makeRecord(packet, provider, model, version, review);
    writeBackAiReview(db, record);

    const outDir = path.resolve(opts.out || WB.DEFAULT_OUT);
    const safeKey = range.key.replace(/[^0-9A-Za-z~.-]/g, "_");
    const safeProvider = safeFileToken(provider, "provider");
    const reviewPath = writeFile(outDir, safeKey + "." + safeProvider + ".review.md", review + "\n");

    const result = { range, record, reviewPath, wroteDb: true, wroteMd: null };
    if (!opts.noMd && mdDir) result.wroteMd = WB.upsertReviewBlock(mdDir, record, range.since);
    else if (!opts.noMd) result.mdSkipped = "没配置 Obsidian 访谈目录（--md-dir 或 ai.config.json 的 obsidian.interviewDir），只回写了数据库";
    return result;
  } finally {
    if (opened) db.close();
  }
}

/* 与 weekly-brief.writeBackDb 同语义：读全量 → 换同一身份（新旧 id 都认）→ 整表 replace；source 记成 agent-brief 方便审计 */
function writeBackAiReview(db, record) {
  const rows = db.read("aiReviews") || [];
  const next = rows.filter((r) => !WB.sameReviewIdentity(r, record)).concat([record]);
  return db.replace("aiReviews", next, { source: "agent-brief", sourceRef: record.rangeKey, note: "tools/agent-brief.js" });
}

function rowsOf(db) {
  return (db.read("aiReviews") || []).filter(Boolean).slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

function listReviews(opts = {}) {
  let db = opts.db || null;
  let opened = false;
  if (!db) { const h = openDb(opts); db = h.db; opened = h.opened; }
  try {
    const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? opts.limit : 5;
    return rowsOf(db).slice(0, limit).map((r) => ({
      id: r.id, rangeKey: r.rangeKey, weekKey: r.weekKey, since: r.since, until: r.until,
      provider: r.provider, model: r.model, promptVersion: r.promptVersion, createdAt: r.createdAt,
      chars: String(r.review || "").length
    }));
  } finally {
    if (opened) db.close();
  }
}

function showReview(opts = {}) {
  const key = opts.week || opts.rangeKey || (opts.since && opts.until ? opts.since + "~" + opts.until : "");
  if (!key) throw new Error("show 需要 --week <YYYY-Www>（或 --since/--until）");
  let db = opts.db || null;
  let opened = false;
  if (!db) { const h = openDb(opts); db = h.db; opened = h.opened; }
  try {
    const hits = rowsOf(db).filter((r) => (r.rangeKey === key || r.weekKey === key)
      && (!opts.provider || r.provider === opts.provider));
    return hits[0] || null;
  } finally {
    if (opened) db.close();
  }
}

/* ---------------- CLI ---------------- */

async function main(argv) {
  let opts;
  try { opts = parseArgs(argv); }
  catch (e) { console.error(e.message + "\n\n" + USAGE); process.exitCode = 1; return; }
  if (opts.help) { console.log(USAGE); return; }
  try {
    if (opts.cmd === "packet") {
      const r = await runPacket(opts);
      console.log("区间：" + r.range.since + " ~ " + r.range.until + "（" + r.range.weekKeys.join("、") + "）");
      console.log("数据包：" + r.packetPath);
      console.log("提示词：" + r.promptPath + "（" + r.promptVersion + "）");
      console.log("缺数据：" + (r.packet.missing.length ? r.packet.missing.join("；") : "无"));
      console.log("-- 未调模型、未回写；写好评语后用 submit 回写。");
      return;
    }
    if (opts.cmd === "submit") {
      const r = submitReview(opts);
      console.log("区间：" + r.range.since + " ~ " + r.range.until + "（" + r.range.weekKeys.join("、") + "）");
      console.log("评语副本：" + r.reviewPath);
      console.log("回写数据库：" + (r.wroteDb ? "aiReviews 已写入（" + r.record.id + "）" : "未写入"));
      if (r.wroteMd) console.log("回写 md：" + r.wroteMd.file + (r.wroteMd.created ? "（新建）" : "（追加 / 更新小节）"));
      else if (r.mdSkipped) console.log("回写 md：跳过 —— " + r.mdSkipped);
      return;
    }
    if (opts.cmd === "list") {
      const rows = listReviews(opts);
      if (!rows.length) { console.log("aiReviews 还没有记录。"); return; }
      for (const r of rows) console.log(r.createdAt + " | " + r.id + " | " + r.chars + " 字");
      return;
    }
    if (opts.cmd === "show") {
      const r = showReview(opts);
      if (!r) { console.log("没找到对应区间的 AI 评语。"); return; }
      console.log("# " + r.id + " · " + r.createdAt + " · " + r.promptVersion);
      console.log("");
      console.log(r.review);
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = {
  USAGE, COMMANDS, PROVIDER_DEFAULT, MODEL_DEFAULT, DIALOGUE_HEADING,
  parseArgs, runPacket, submitReview, listReviews, showReview
};
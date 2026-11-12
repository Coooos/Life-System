"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { LifeDb, DEFAULT_FILE } = require("../../db");

function classifyImage(name) {
  const lower = String(name).toLowerCase();
  if (/^(summary-contact|contact)\./.test(lower)) return { kind: "contact-sheet", group: null };
  if (/^u_/.test(lower)) return { kind: "processed-u", group: name.slice(2) };
  if (/^v_/.test(lower)) return { kind: "processed-v", group: name.slice(2) };
  return { kind: "original", group: name };
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function buildInventory(sourceDir, names) {
  const files = names.map((name) => {
    const kind = classifyImage(name);
    const file = path.join(sourceDir, name);
    const exists = fs.existsSync(file);
    return {
      name,
      path: file,
      kind: kind.kind,
      derivativeOf: kind.group,
      size: exists ? fs.statSync(file).size : null,
      sha256: exists ? sha256(file) : null,
      pageType: "unknown",
      period: null,
      reviewStatus: "pending",
      reviewNote: "需要人工确认页面类型、日期和可读内容"
    };
  });
  return { version: 1, sourceDir, generatedAt: new Date().toISOString(), files };
}

function scanInventory(sourceDir) {
  const names = fs.readdirSync(sourceDir).filter((name) => /\.(?:jpg|jpeg|png)$/i.test(name)).sort();
  return buildInventory(sourceDir, names);
}

function previewManifest(manifest, dbPath = DEFAULT_FILE) {
  const result = {
    version: 1,
    mode: "preview",
    generatedAt: new Date().toISOString(),
    sourceDir: manifest.sourceDir || "",
    counts: { add: 0, update: 0, conflict: 0, skip: 0, pending: 0 },
    records: []
  };
  const db = fs.existsSync(dbPath) ? new LifeDb(dbPath).open() : null;
  try {
    for (const item of (manifest.records || [])) {
      const action = item.reviewStatus === "approved" ? "add" : "pending";
      const row = { ...item, action, reason: action === "pending" ? "未通过人工确认，禁止写入" : "待执行" };
      result.records.push(row);
      result.counts[action]++;
    }
    if (db) result.databaseCounts = Object.fromEntries(Object.entries(db.stats().collections).map(([k, v]) => [k, v.active]));
  } finally { if (db) db.close(); }
  return result;
}

async function applyManifest(manifest, dbPath = DEFAULT_FILE) {
  const approved = (manifest.records || []).filter((x) => x.reviewStatus === "approved");
  if (!approved.length) return { mode: "apply", applied: 0, skipped: (manifest.records || []).length, reason: "没有 approved 记录" };
  const db = new LifeDb(dbPath).open();
  try {
    const bakDir = path.join(path.dirname(path.resolve(dbPath)), "backups");
    if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
    const backup = path.join(bakDir, path.basename(dbPath) + ".bak-handwritten-history-" + new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14));
    await db.backupTo(backup);
    const applied = [];
    for (const item of approved) {
      if (!item.collection || item.value === undefined) throw new Error("approved 记录缺少 collection/value");
      db.replace(item.collection, item.value, {
        source: "handwritten", sourceRef: item.sourceRef || manifest.sourceDir || "",
        importBatchId: manifest.importBatchId || "handwritten-history", confidence: item.confidence,
        note: item.note || "人工确认的纸笔迁移", reason: "handwritten-history"
      });
      applied.push({ collection: item.collection, recordKey: item.recordKey || "" });
    }
    const integrity = db.integrityCheck();
    if (integrity !== "ok") throw new Error("迁移后完整性检查失败：" + integrity);
    return { mode: "apply", applied: applied.length, backup, integrity, records: applied };
  } finally { db.close(); }
}

function writeReports(sourceDir, inventory, preview) {
  const outDir = path.join(__dirname, "..", "..", "docs", "data");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "handwritten-history-inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
  const lines = ["# 往年纸笔资料清单", "", `来源：${sourceDir}`, `生成时间：${inventory.generatedAt}`, "", "| 类型 | 数量 |", "|---|---:|"];
  for (const [kind, rows] of Object.entries(Object.groupBy(inventory.files, (x) => x.kind))) lines.push(`| ${kind} | ${rows.length} |`);
  lines.push("", "所有页面初始状态为 pending；完成页面类型、日期和内容复核后，才能加入 approved 迁移清单。", "", "## 当前预览", "", "```json", JSON.stringify(preview.counts, null, 2), "```", "");
  fs.writeFileSync(path.join(outDir, "handwritten-history-review.md"), lines.join("\n"));
  fs.writeFileSync(path.join(outDir, "handwritten-history-preview.json"), JSON.stringify(preview, null, 2) + "\n");
}

async function main(args) {
  let sourceDir = "D:/桌面/往年笔记";
  let dbPath = DEFAULT_FILE;
  let manifestPath = "";
  let apply = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--apply") apply = true;
    else if (args[i] === "--db" && args[i + 1]) dbPath = args[++i];
    else if (args[i] === "--manifest" && args[i + 1]) manifestPath = args[++i];
    else if (!args[i].startsWith("--")) sourceDir = args[i];
  }
  if (apply) {
    if (!manifestPath) throw new Error("--apply 必须同时提供 --manifest");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    console.log(JSON.stringify(await applyManifest(manifest, dbPath), null, 2));
    return;
  }
  const inventory = scanInventory(sourceDir);
  const preview = previewManifest({
    sourceDir,
    records: inventory.files.map((file) => ({
      collection: null, recordKey: file.name, sourceRef: file.path, confidence: null,
      reviewStatus: "pending", note: file.reviewNote
    }))
  }, dbPath);
  writeReports(sourceDir, inventory, preview);
  console.log(JSON.stringify({ inventory: inventory.files.length, preview: preview.counts }, null, 2));
}

if (require.main === module) main(process.argv.slice(2)).catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });

module.exports = { classifyImage, buildInventory, scanInventory, previewManifest, applyManifest };

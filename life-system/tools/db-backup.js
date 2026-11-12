"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync, backup } = require("node:sqlite");

function integrity(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try { return db.prepare("PRAGMA integrity_check").get().integrity_check; }
  finally { db.close(); }
}

function stamp() { return new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14); }

async function backupDatabase(dbPath, options = {}) {
  const absolute = path.resolve(dbPath);
  if (!fs.existsSync(absolute)) throw new Error("数据库不存在：" + absolute);
  if (integrity(absolute) !== "ok") throw new Error("源数据库完整性检查未通过");
  const keep = Number.isInteger(options.keep) ? options.keep : 5;
  if (keep < 1 || keep > 20) throw new Error("keep 必须是 1–20 的整数");
  const dir = path.dirname(absolute), base = path.basename(absolute);
  /* 备份统一落到 <库目录>/backups/，保持数据目录干净 */
  const bakDir = path.join(dir, "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  let target = path.join(bakDir, base + ".bak-" + stamp()), n = 1;
  while (fs.existsSync(target)) target = path.join(bakDir, base + ".bak-" + stamp() + "-" + n++);
  const db = new DatabaseSync(absolute);
  try { await backup(db, target); }
  finally { db.close(); }
  const files = fs.readdirSync(bakDir).filter((x) => x.startsWith(base + ".bak-")).map((x) => path.join(bakDir, x))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const removed = [];
  for (const old of files.slice(keep)) { fs.rmSync(old, { force: true }); removed.push(old); }
  return { file: target, removed, integrity: integrity(target) };
}

function restoreDatabase(backupPath, targetPath) {
  const source = path.resolve(backupPath), target = path.resolve(targetPath);
  if (!fs.existsSync(source)) throw new Error("备份不存在：" + source);
  if (integrity(source) !== "ok") throw new Error("备份完整性检查未通过");
  if (!fs.existsSync(target)) throw new Error("目标数据库不存在：" + target);
  const bakDir = path.join(path.dirname(target), "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  const guard = path.join(bakDir, path.basename(target) + ".before-restore-" + stamp());
  fs.copyFileSync(target, guard);
  try {
    fs.copyFileSync(source, target);
    if (integrity(target) !== "ok") throw new Error("恢复后的数据库完整性检查未通过");
  } catch (e) {
    fs.copyFileSync(guard, target);
    throw e;
  }
  return { target, guard, source };
}

module.exports = { integrity, backupDatabase, restoreDatabase };

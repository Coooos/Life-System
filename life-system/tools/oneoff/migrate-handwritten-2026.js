"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync, backup } = require("node:sqlite");
const { DEFAULT_FILE } = require("../../db");

/* 示例转录数据 —— 演示「手写月度小结 → 结构化字段」的转换格式。
 * 真实使用时把这里换成你自己的手写内容；本文件在开源仓库里只保留虚构样例。
 */
const HANDWRITTEN_MONTHS = {
  "2026-01": {
    highlights: "完成了年初定的第一件事；作息比上个月规律；开始用表格记录每天的时间去向。",
    shortcomings: "计划列得多、执行得少；专注时长偏短；月末有几天完全没动。",
    nextPlan: "总结：开局一般但有起色（示例文本）。手写自评分：6.5。",
    score: 6.5
  },
  "2026-02": {
    highlights: "过年期间休息得比较充分；和家人的相处时间变多；重新整理了一遍年度目标。",
    shortcomings: "节奏被打断后没接上；学习任务零进度；情绪起伏比较大。",
    nextPlan: "总结：压力都堆到月底才处理，拖延明显。手写自评分：3.75（(7+8+6+4)/4 - 2.5）。",
    score: 3.75
  },
  "2026-03": {
    highlights: "状态回升；运动频率恢复到每周三次；用工具记录后复盘更省力。",
    shortcomings: "主次不分，重要的事总往后排；消费比预算高。",
    nextPlan: "总结：中规中矩的一个月，学习方面仍不满意。手写自评分：7.25。",
    score: 7.25
  },
  "2026-04": {
    highlights: "心态保持得不错；运动回暖；把手上的项目收了尾。",
    shortcomings: "规划没落实；任务完成率低；月底赶截止日期。",
    nextPlan: "总结：下个月先把学习状态拉回来（示例文本）。手写自评分：6。",
    score: 6
  },
  "2026-05": {
    highlights: "做了一次心态调整；回家期间作息和活动都改善了一些。",
    shortcomings: "月度目标完成不足；睡得偏晚；运动量不够。",
    nextPlan: "总结：下月继续改善上述问题。手写自评分：7（7 + 0）。",
    score: 7
  },
  "2026-06": {
    highlights: "睡眠质量恢复；学习中的卡点变少；完成了两个既定目标。",
    shortcomings: "某件事占用了太多精力；前期投入不够；注意力容易被打断。",
    nextPlan: "总结：一步一个脚印，别急。手写自评分：8.5。",
    score: 8.5
  },
  "2026-07": {
    highlights: "照片未记录明确优点。",
    shortcomings: "起床时间不稳定；运动少；复盘断档；学习投入不足。",
    nextPlan: "总结：用暑假这一个月把节奏调回来（示例文本）。手写自评分：5.6。",
    score: 5.6
  }
};

function createMigrationPlan(existing) {
  const updates = {};
  const missing = [];
  for (const [ym, next] of Object.entries(HANDWRITTEN_MONTHS)) {
    if (!existing[ym]) {
      missing.push(ym);
      continue;
    }
    const before = existing[ym];
    if (before.highlights !== next.highlights || before.shortcomings !== next.shortcomings || before.nextPlan !== next.nextPlan || before.score !== next.score) {
      updates[ym] = { before, after: next };
    }
  }
  return { updates, missing };
}

function mergeHandwrittenMonths(existing) {
  const result = { ...(existing || {}) };
  for (const [ym, entry] of Object.entries(HANDWRITTEN_MONTHS)) result[ym] = { ...entry };
  return result;
}

function integrityCheck(db) {
  const result = db.prepare("PRAGMA integrity_check").get();
  return result.integrity_check;
}

function previewReadOnly(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));
    if (!tables.has("month_summaries")) throw new Error("目标数据库不包含 month_summaries 表");
    const columns = new Set(db.prepare("PRAGMA table_info(month_summaries)").all().map((row) => row.name));
    for (const column of ["ym", "highlights", "shortcomings", "next_plan", "deleted_at"]) {
      if (!columns.has(column)) throw new Error("month_summaries 缺少字段：" + column);
    }
    const integrity = db.prepare("PRAGMA integrity_check").get().integrity_check;
    if (integrity !== "ok") throw new Error("迁移前 SQLite 完整性检查未通过：" + integrity);
    const rows = db.prepare(
      "SELECT ym, highlights, shortcomings, next_plan, " + (columns.has("score") ? "score" : "NULL AS score") + " FROM month_summaries WHERE deleted_at IS NULL"
    ).all();
    const existing = {};
    for (const row of rows) {
      existing[row.ym] = { highlights: row.highlights, shortcomings: row.shortcomings, nextPlan: row.next_plan, score: row.score === null ? null : Number(row.score) };
    }
    const plan = createMigrationPlan(existing);
    if (plan.missing.length) throw new Error("缺少待校正的现有月份，已中止：" + plan.missing.join(", "));
    return {
      mode: "dry-run",
      database: dbPath,
      changedMonths: Object.keys(plan.updates),
      preservedMonths: Object.keys(existing).filter((ym) => !Object.hasOwn(HANDWRITTEN_MONTHS, ym)),
      changes: plan.updates,
      backup: null,
      integrity
    };
  } finally {
    db.close();
  }
}

function defaultBackupPath(dbPath) {
  /* 迁移前备份统一落到 <库目录>/backups/，不与主库混在同一层 */
  const dir = path.dirname(path.resolve(dbPath));
  const bakDir = path.join(dir, "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return path.join(bakDir, path.basename(dbPath) + ".bak-handwritten-reviewed-" + stamp);
}

async function runMigration({ dbPath = DEFAULT_FILE, apply = false, backupPath } = {}) {
  const absoluteDbPath = path.resolve(dbPath);
  if (!fs.existsSync(absoluteDbPath)) {
    throw new Error("目标数据库不存在；此迁移仅更新现有数据库：" + absoluteDbPath);
  }
  const preflight = previewReadOnly(absoluteDbPath);
  if (!apply) return preflight;
  if (!Object.keys(preflight.changes).length) return { ...preflight, mode: "apply" };

  const db = new DatabaseSync(absoluteDbPath);
  try {
    const result = {
      mode: apply ? "apply" : "dry-run",
      database: absoluteDbPath,
      changedMonths: Object.keys(preflight.changes),
      preservedMonths: preflight.preservedMonths,
      changes: preflight.changes,
      backup: null
    };

    const actualBackupPath = path.resolve(backupPath || defaultBackupPath(absoluteDbPath));
    if (fs.existsSync(actualBackupPath)) throw new Error("备份文件已存在，拒绝覆盖：" + actualBackupPath);
    await backup(db, actualBackupPath);
    result.backup = actualBackupPath;

    const columns = new Set(db.prepare("PRAGMA table_info(month_summaries)").all().map((row) => row.name));
    if (!columns.has("score")) db.exec("ALTER TABLE month_summaries ADD COLUMN score REAL");
    const update = db.prepare(
      "UPDATE month_summaries SET highlights=?, shortcomings=?, next_plan=?, score=?, updated_at=datetime('now') " +
      "WHERE ym=? AND deleted_at IS NULL"
    );
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const [ym, change] of Object.entries(preflight.changes)) {
        const entry = change.after;
        const changed = update.run(entry.highlights, entry.shortcomings, entry.nextPlan, entry.score, ym);
        if (Number(changed.changes) !== 1) throw new Error("月份写入行数异常：" + ym);
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='record_metadata'").get()) {
          db.prepare(
            "INSERT INTO record_metadata(id, collection, record_key, source, source_ref, import_batch_id, confidence, note, created_at, updated_at) " +
            "VALUES(?, 'monthSummaries', ?, 'handwritten', ?, ?, 1, '仅写入照片中可确认的月总结字段', datetime('now'), datetime('now')) " +
            "ON CONFLICT(collection, record_key) DO UPDATE SET source=excluded.source, source_ref=excluded.source_ref, import_batch_id=excluded.import_batch_id, confidence=excluded.confidence, note=excluded.note, updated_at=excluded.updated_at"
          ).run("monthSummaries@" + ym, ym, "D:/桌面/往年笔记/", "handwritten-2026-reviewed");
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    result.integrity = integrityCheck(db);
    if (result.integrity !== "ok") throw new Error("迁移后 SQLite 完整性检查未通过：" + result.integrity);
    const verify = db.prepare("SELECT highlights, shortcomings, next_plan, score FROM month_summaries WHERE ym=? AND deleted_at IS NULL");
    for (const [ym, entry] of Object.entries(HANDWRITTEN_MONTHS)) {
      const row = verify.get(ym);
      if (!row || row.highlights !== entry.highlights || row.shortcomings !== entry.shortcomings || row.next_plan !== entry.nextPlan || Number(row.score) !== entry.score) {
        throw new Error("迁移后数据核验失败：" + ym);
      }
    }
    return result;
  } finally {
    db.close();
  }
}

function parseArgs(args) {
  const options = { apply: false, dbPath: DEFAULT_FILE };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--apply") options.apply = true;
    else if (args[i] === "--db" && args[i + 1]) options.dbPath = args[++i];
    else if (args[i] === "--backup" && args[i + 1]) options.backupPath = args[++i];
    else if (args[i] === "--help") options.help = true;
    else throw new Error("未知参数：" + args[i]);
  }
  return options;
}

if (require.main === module) {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log("默认只预览。写入用法：node tools/oneoff/migrate-handwritten-2026.js --apply [--db 文件] [--backup 备份文件]");
  } else {
    runMigration(options)
      .then((result) => console.log(JSON.stringify(result, null, 2)))
      .catch((error) => {
        console.error(error.stack || error.message);
        process.exitCode = 1;
      });
  }
}

module.exports = { HANDWRITTEN_MONTHS, createMigrationPlan, mergeHandwrittenMonths, runMigration };

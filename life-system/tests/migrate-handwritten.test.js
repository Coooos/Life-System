"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { LifeDb } = require("../db");
const {
  HANDWRITTEN_MONTHS,
  mergeHandwrittenMonths,
  runMigration
} = require("../tools/oneoff/migrate-handwritten-2026.js");

assert.equal(typeof mergeHandwrittenMonths, "function", "迁移模块应提供受范围约束的总结合并函数");
assert.deepEqual(Object.keys(HANDWRITTEN_MONTHS), [
  "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"
]);
assert.match(HANDWRITTEN_MONTHS["2026-02"].nextPlan, /3\.75/);
assert.doesNotMatch(HANDWRITTEN_MONTHS["2026-02"].nextPlan, /约 6\.25/);
assert.equal(HANDWRITTEN_MONTHS["2026-01"].score, 6.5);
assert.equal(HANDWRITTEN_MONTHS["2026-07"].score, 5.6);

const existing = {
  "2026-02": { highlights: "旧摘要", shortcomings: "旧缺点", nextPlan: "旧评分" },
  "2026-08": { highlights: "八月摘要", shortcomings: "八月不足", nextPlan: "八月计划" },
  "2026-09": { highlights: "九月摘要", shortcomings: "九月不足", nextPlan: "九月计划" }
};
const merged = mergeHandwrittenMonths(existing);
assert.equal(merged["2026-02"].highlights, HANDWRITTEN_MONTHS["2026-02"].highlights);
assert.deepEqual(merged["2026-08"], existing["2026-08"]);
assert.deepEqual(merged["2026-09"], existing["2026-09"]);
assert.equal(mergeHandwrittenMonths(merged)["2026-02"].nextPlan, merged["2026-02"].nextPlan);

async function verifyDatabaseMigration() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-handwritten-migration-"));
  const dbPath = path.join(dir, "fixture.db");
  const backupPath = path.join(dir, "fixture.backup.db");
  const missingPath = path.join(dir, "must-not-be-created.db");
  await assert.rejects(runMigration({ dbPath: missingPath }), /数据库不存在/);
  assert.equal(fs.existsSync(missingPath), false, "预览不得创建不存在的数据库文件");
  const emptyPath = path.join(dir, "empty.db");
  new DatabaseSync(emptyPath).close();
  const emptySize = fs.statSync(emptyPath).size;
  await assert.rejects(runMigration({ dbPath: emptyPath }), /month_summaries/);
  assert.equal(fs.statSync(emptyPath).size, emptySize, "无效数据库预览不得初始化表结构");
  const emptyCheck = new DatabaseSync(emptyPath, { readOnly: true });
  assert.equal(emptyCheck.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n, 0);
  emptyCheck.close();
  const seed = new LifeDb(dbPath).open();
  const months = {};
  for (let month = 1; month <= 9; month++) {
    const ym = "2026-" + String(month).padStart(2, "0");
    months[ym] = { highlights: "原优点 " + ym, shortcomings: "原不足 " + ym, nextPlan: "原计划 " + ym, score: null };
  }
  seed.replace("monthSummaries", months);
  seed.replace("habits", [{ id: "keep-habit", name: "保留习惯", group: "健康", active: true }]);
  seed.replace("habitLogs", { "keep-habit": { "2026-01-01": true } });
  const untouchedRows = seed.db.prepare("SELECT ym, updated_at, highlights, shortcomings, next_plan, score FROM month_summaries WHERE ym IN ('2026-08','2026-09') ORDER BY ym").all();
  const beforeHabits = seed.read("habits");
  const beforeLogs = seed.read("habitLogs");
  seed.close();

  const dryRun = await runMigration({ dbPath });
  assert.equal(dryRun.mode, "dry-run");
  assert.deepEqual(dryRun.changedMonths, Object.keys(HANDWRITTEN_MONTHS));
  let check = new LifeDb(dbPath).open();
  assert.equal(check.read("monthSummaries")["2026-02"].nextPlan, "原计划 2026-02");
  check.close();

  const applied = await runMigration({ dbPath, apply: true, backupPath });
  assert.equal(applied.integrity, "ok");
  assert.equal(fs.existsSync(backupPath), true);
  check = new LifeDb(dbPath).open();
  const after = check.all();
  assert.equal(after.monthSummaries["2026-02"].nextPlan, HANDWRITTEN_MONTHS["2026-02"].nextPlan);
  assert.equal(after.monthSummaries["2026-02"].score, HANDWRITTEN_MONTHS["2026-02"].score);
  assert.equal(check.getRecordMetadata("monthSummaries", "2026-02").source, "handwritten");
  assert.deepEqual(after.monthSummaries["2026-08"], months["2026-08"]);
  assert.deepEqual(after.monthSummaries["2026-09"], months["2026-09"]);
  assert.deepEqual(check.db.prepare("SELECT ym, updated_at, highlights, shortcomings, next_plan, score FROM month_summaries WHERE ym IN ('2026-08','2026-09') ORDER BY ym").all(), untouchedRows);
  assert.deepEqual(after.habits, beforeHabits);
  assert.deepEqual(after.habitLogs, beforeLogs);
  check.close();

  const backupDb = new LifeDb(backupPath).open();
  assert.equal(backupDb.read("monthSummaries")["2026-02"].nextPlan, "原计划 2026-02");
  backupDb.close();
  const repeated = await runMigration({ dbPath, apply: true, backupPath: path.join(dir, "unused.backup.db") });
  assert.deepEqual(repeated.changedMonths, []);
  assert.equal(repeated.backup, null);
  fs.rmSync(dir, { recursive: true, force: true });
}

verifyDatabaseMigration()
  .then(() => console.log("结果：范围、评分、预览、备份、保留数据和幂等性检查通过"))
  .catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });

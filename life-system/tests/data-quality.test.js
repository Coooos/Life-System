/* data-quality.test.js — 评分、来源元数据、诊断与审计契约 */
"use strict";
const assert = require("node:assert/strict");
const { LifeDb, now } = require("../db");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { run: runDiagnostic } = require("../tools/diagnose-data.js");
const { backupDatabase, restoreDatabase, integrity } = require("../tools/db-backup.js");

function fresh() { return new LifeDb(":memory:").open(); }

{
  const db = fresh();
  db.replace("monthSummaries", { "2026-01": { highlights: "好", shortcomings: "少运动", nextPlan: "继续", score: 6.5 } });
  assert.equal(db.read("monthSummaries")["2026-01"].score, 6.5);
  db.close();
}

{
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "life-diagnose-")), "fixture.db");
  const db = new LifeDb(file).open();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.close();
  assert.equal(runDiagnostic({ dbPath: file }).integrity, "ok");
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
}

{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }], {
    source: "handwritten", sourceRef: "D:/照片/2026-01.jpg", importBatchId: "batch-1", confidence: 0.8
  });
  const meta = db.getRecordMetadata("habits", "h1");
  assert.equal(meta.source, "handwritten");
  assert.equal(meta.sourceRef, "D:/照片/2026-01.jpg");
  assert.equal(meta.importBatchId, "batch-1");
  assert.equal(meta.confidence, 0.8);
  db.close();
}

{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2099-99-99": true, "2099-01-01": true } });
  const report = db.diagnose(new Date("2026-10-22T00:00:00Z"));
  assert.ok(report.errors.some((x) => /日期格式/.test(x.message)));
  assert.ok(report.warnings.some((x) => /未来日期/.test(x.message)));
  db.close();
}

{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.softDelete("habits", ["h1"], "用户删除测试");
  db.restore("habits", ["h1"], "恢复测试");
  const actions = db.db.prepare("SELECT action, reason FROM audit_log ORDER BY id").all();
  assert.deepEqual(actions.map((x) => x.action), ["soft-delete", "restore"]);
  assert.equal(actions[0].reason, "用户删除测试");
  assert.equal(actions[1].reason, "恢复测试");
  db.close();
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-backup-"));
  const source = path.join(dir, "source.db");
  const target = path.join(dir, "target.db");
  const db = new LifeDb(source).open();
  db.replace("habits", [{ id: "h1", name: "备份测试", group: "健康", active: true }]);
  db.close();
  fs.copyFileSync(source, target);
  const made = await backupDatabase(source, { keep: 2 });
  assert.equal(made.integrity, "ok");
  const restored = restoreDatabase(made.file, target);
  assert.equal(integrity(restored.target), "ok");
  const restoredDb = new LifeDb(target).open();
  assert.equal(restoredDb.read("habits")[0].name, "备份测试");
  restoredDb.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("结果：数据质量契约通过");
})().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });

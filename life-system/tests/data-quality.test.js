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

/* 诊断扩展：周期任务记录、健康四集合、兑换关联；「今天」按本地日期算 */
{
  const db = fresh();
  db.replace("tasks", [{ id: "t1", title: "每周复盘", status: "todo", schedType: "weekly", schedN: 1 }]);
  db.replace("taskLogs", { t1: { "2099-01-01": true, "2026-13-01": true } });
  db.replace("bodyMetrics", [
    { id: "b1", date: "2026-01-01", weight: 78 },
    { id: "b2", date: "2026-01-01", weight: 78.5 },
    { id: "b3", date: "2026-02-30", weight: 77 }
  ]);
  db.replace("injuries", [{ id: "i1", part: "右踝", startedDate: "2026-01-01", endedDate: "" }]);
  /* 外键开着写不出孤儿行，这里临时关掉，模拟历史脏数据 */
  db.db.exec("PRAGMA foreign_keys = OFF");
  db.db.prepare("INSERT INTO redemptions(id, item_id, date, name, cost, point_log_id) VALUES('r1','missing-item','2026-01-03','奶茶',10,'missing-log')").run();
  db.db.exec("PRAGMA foreign_keys = ON");
  const report = db.diagnose(new Date("2026-10-22T00:00:00Z"));
  assert.ok(report.errors.some((x) => x.code === "invalid-date" && /周期任务/.test(x.message)), "周期任务日期格式非法被报错");
  assert.ok(report.warnings.some((x) => x.code === "future-date" && /周期任务/.test(x.message)), "周期任务未来日期被提醒");
  assert.ok(report.errors.some((x) => x.code === "invalid-date" && /body_metrics/.test(x.message)), "体重记录日期格式非法被报错");
  assert.ok(report.warnings.some((x) => x.code === "duplicate-body-metric"), "同一天多条体重记录被提醒");
  assert.ok(!report.warnings.some((x) => x.code === "missing-date" && /injuries/.test(x.message)), "未恢复的伤病（结束日期为空）不误报");
  assert.ok(report.warnings.some((x) => x.code === "orphan-redemption-log"), "兑换关联不到积分流水被提醒");
  assert.ok(report.warnings.some((x) => x.code === "orphan-redemption-item"), "兑换关联不到商品被提醒");
  assert.match(report.today, /^\d{4}-\d{2}-\d{2}$/);
  /* 东八区凌晨：本地日期还是昨天，UTC 已经翻篇 —— 用本地日期才不会被误报成未来日期 */
  const early = new Date(2026, 9, 22, 0, 30, 0);
  assert.equal(db.diagnose(early).today, "2026-10-22");
  db.close();
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "life-backup-"));
  const source = path.join(dir, "source.db");
  const target = path.join(dir, "target.db");
  const db = new LifeDb(source).open();
  db.replace("habits", [{ id: "h1", name: "备份测试", group: "健康", active: true }]);
  db.close();
  /* 这里能裸拷主文件：LifeDb.close() 已做 wal_checkpoint(TRUNCATE) 并删除 -wal/-shm，
   * 主文件本身是完整一致副本；连接打开期间不能这样拷（会漏 WAL 里的最新写入）。 */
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

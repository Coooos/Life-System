/* hc-backend-tools.test.js — 后端/数据域体检：CLI 工具回归
 * 运行：node tests/hc-backend-tools.test.js
 * 覆盖：agent-brief submit 的评语副本文件名不得被 --provider 里的 ../ 带出产物目录。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

require("../js/core/rules-config.js");
const { LifeDb } = require("../db/index.js");
const AB = require("../tools/agent-brief.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hc-tools-"));
const WEEK = "2026-W51";
const TODAY = "2026-12-21";

function seed(db) {
  db.replace("habits", [{ id: "h1", name: "阅读", group: "学习", active: true }]);
  db.replace("habitLogs", { h1: { "2026-12-15": true } });
  db.replace("weekScores", { [WEEK]: { 健康: 8 } });
  db.replace("weekSummaries", { [WEEK]: { highlights: "推进" } });
  return db;
}

async function main() {
  const db = seed(new LifeDb(":memory:").open());
  const outDir = path.join(TMP, "out");
  fs.mkdirSync(outDir, { recursive: true });
  const review = path.join(TMP, "review.md");
  fs.writeFileSync(review, "本周评语正文。", "utf8");

  /* 恶意 provider：旧实现直接拼进文件名，path.join 归一化后写到 outDir 之外 */
  const evil = "../../../pwn";
  let r;
  let threw = null;
  try {
    r = AB.submitReview({ db, week: WEEK, today: TODAY, file: review, out: outDir, noMd: true, provider: evil });
  } catch (e) { threw = e; }
  ok(!threw, "恶意 provider 不抛异常（被消毒为安全文件名）", threw && threw.message);
  if (r) {
    const base = path.resolve(outDir);
    const resolvedReview = path.resolve(r.reviewPath);
    ok(resolvedReview.startsWith(base + path.sep), "评语副本仍写在 outDir 内，未被 ../ 带出", { reviewPath: r.reviewPath, base });
    ok(!/[\\/]/.test(path.basename(r.reviewPath)), "文件名不含路径分隔符", path.basename(r.reviewPath));
    ok(fs.existsSync(r.reviewPath), "消毒后的评语副本确实落盘");
  }

  /* 默认 provider 文件名保持可读且在目录内（回归保护） */
  const r2 = AB.submitReview({ db, week: WEEK, today: TODAY, file: review, out: outDir, noMd: true });
  ok(path.resolve(r2.reviewPath).startsWith(path.resolve(outDir) + path.sep), "默认 provider 副本在 outDir 内", r2.reviewPath);
  ok(/doubao-agent/.test(path.basename(r2.reviewPath)), "默认文件名保留 doubao-agent 标识", path.basename(r2.reviewPath));

  db.close();
  fs.rmSync(TMP, { recursive: true, force: true });

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

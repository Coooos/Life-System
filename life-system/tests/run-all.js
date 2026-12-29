/* run-all.js — 一键跑全部测试
 * 运行：node tests/run-all.js
 * 逐个 spawn 每个测试文件（各自进程、互不污染 global），汇总退出码与末尾摘要行。
 * 退出码：全部通过 0，任一失败 1。
 */
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const HERE = __dirname;
const ROOT = path.join(HERE, "..");

/* 顺序：纯函数引擎 → 存储 → 积分 → 报告 → 同步 → 一致性 → 拆分完整性 */
const SUITES = [
  "deps.test.js",
  "tasks.test.js",
  "holiday.test.js",
  "anniversary.test.js",
  "hc2-data-anni-lunar-crossyear.test.js",
  "hc2-data-holiday-guard.test.js",
  "engine.test.js",
  "store.test.js",
  "store-save.test.js",
  "points.test.js",
  "hc2-data-points-streak.test.js",
  "report.test.js",
  "dashboard.test.js",
  "hc2-data-month-guard.test.js",
  "hc2-data-health-weight.test.js",
  "health.test.js",
  "server-sync.test.js",
  "consistency.test.js",
  "schema-consistency.test.js",
  "syntax.test.js",
  "db.test.js",
  "data-quality.test.js",
  "migrate-handwritten.test.js",
  "handwritten-history.test.js",
  "server-http.test.js",
  "service-runtime.test.js",
  "service-jobs.test.js",
  "weekly-brief.test.js",
  "agent-brief.test.js",
  "daily-brief.test.js",
  "hc-backend-store.test.js",
  "hc-backend-db.test.js",
  "hc-backend-server.test.js",
  "hc-backend-tools.test.js",
  "hc-backend-sync.test.js",
  "hc-backend-wealth.test.js",
  "hc2-data-wealth-store.test.js",
  "hc2-data-wealth-engine.test.js",
  "hc-backend-weekly.test.js",
  "hc2-backend-db.test.js",
  "hc2-backend-server.test.js",
  "hc2-backend-store.test.js",
  "hc2-backend-sync.test.js",
  "hc2-backend-tools.test.js",
  "clean-streak-points.test.js",
  "migrate-fun-events.test.js",
  "template.test.js",
  "hc-ui-edge.test.js",
  "hc2-ui-interaction.test.js",
  "mcp.test.js",
  "verify-split.mjs"
];

/* 取输出末尾的非空行作为摘要（各测试文件约定最后一行写「结果：x 通过 / y 失败」之类） */
function summary(stdout) {
  const lines = String(stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : "(无输出)";
}

let failed = 0;
const rows = [];

for (const f of SUITES) {
  const full = path.join(HERE, f);
  if (!fs.existsSync(full)) {
    rows.push({ f, ok: false, note: "文件不存在" });
    failed++;
    continue;
  }
  const r = spawnSync(process.execPath, [full], { cwd: ROOT, encoding: "utf8" });
  const ok = r.status === 0;
  if (!ok) failed++;
  rows.push({ f, ok, note: ok ? summary(r.stdout) : summary(r.stdout) || summary(r.stderr) });
}

const pad = Math.max(...rows.map((r) => r.f.length));
console.log("");
for (const r of rows) {
  console.log((r.ok ? "  PASS  " : "  FAIL  ") + r.f.padEnd(pad) + "   " + r.note);
}
console.log("");
console.log(failed ? "结果：" + (rows.length - failed) + " 个套件通过 / " + failed + " 个失败" : "结果：全部 " + rows.length + " 个套件通过");
process.exit(failed ? 1 : 0);

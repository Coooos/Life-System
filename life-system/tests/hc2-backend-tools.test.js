/* hc2-backend-tools.test.js — 体检第二轮【CLI 小修】回归
 * 运行：node tests/hc2-backend-tools.test.js
 * 覆盖：
 *  1. diagnose-data.js --db 缺值 / 下一个 token 是 flag 时必须报错（旧逻辑把 --help 当路径）。
 *  2. backup-db.js keep 非法值（abc/0/21/小数）快速失败，不再被静默回退成 5；require 不触发 main。
 *  3. restore-db.js 无参数时 CLI 退出码非 0 并打印用法（既有行为锁定，本轮不改实现）。
 */
"use strict";
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const diag = require("../tools/diagnose-data.js");
const backup = require("../tools/backup-db.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 1. diagnose-data parseArgs */
{
  const a = diag.parseArgs(["--db", "x.db"]);
  ok(a.dbPath === "x.db", "--db 正常取值", a);
  const h = diag.parseArgs(["--help"]);
  ok(h.help === true && typeof h.dbPath === "string", "--help 置位且保留默认路径");
  for (const args of [["--db"], ["--db", "--help"], ["--db", "--unknown"], ["--unknown"]]) {
    let threw = false;
    try { diag.parseArgs(args); } catch (e) { threw = true; }
    ok(threw, "非法参数报错：" + args.join(" "));
  }
}

/* 2. backup-db parseArgs */
{
  const d = backup.parseArgs([]);
  ok(d.keep === 5 && typeof d.dbPath === "string", "缺省 keep=5、dbPath=默认", d);
  const d2 = backup.parseArgs(["a.db", "3"]);
  ok(d2.dbPath === "a.db" && d2.keep === 3, "位置参数 dbPath/keep 正常解析", d2);
  for (const keep of ["abc", "0", "21", "1.5", "-1"]) {
    let threw = false;
    try { backup.parseArgs(["a.db", keep]); } catch (e) { threw = true; }
    ok(threw, "非法 keep 快速失败：" + keep);
  }
  ok(typeof backup.main === "function", "backup-db 导出 main（require 不再自动执行）");
}

/* 3. restore-db 无参 CLI */
{
  const r = spawnSync(process.execPath, [path.join("tools", "restore-db.js")], {
    cwd: path.resolve(__dirname, ".."),
    encoding: "utf8"
  });
  ok(r.status !== 0, "restore-db 无参数退出码非 0", r.status);
  const out = (r.stdout || "") + (r.stderr || "");
  ok(/用法/.test(out), "restore-db 打印用法", out.slice(0, 120));
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

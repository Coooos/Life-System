/* syntax.test.js — 全部源码过一遍 node --check（抓括号不匹配这类整页白屏级语法错）
 * 运行：node tests/syntax.test.js
 * 范围：js/（不含第三方 lib）、db/、tools/、mcp/、server.js、server-sync.js、sw.js
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const files = [];

function walk(dir, skip) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (skip && skip.some((s) => ent.name === s)) continue;
      walk(full, skip);
    } else if (/\.(js|mjs)$/.test(ent.name)) {
      files.push(full);
    }
  }
}

walk(path.join(ROOT, "js"), ["lib"]);
walk(path.join(ROOT, "db"));
walk(path.join(ROOT, "tools"));
walk(path.join(ROOT, "mcp"), ["node_modules"]);
for (const f of ["server.js", "server-sync.js", "sw.js"]) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) files.push(p);
}

let fail = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (r.status !== 0) {
    fail++;
    const msg = String(r.stderr || r.stdout || "").split(/\r?\n/).filter(Boolean).slice(0, 3).join(" | ");
    console.log("✗ " + path.relative(ROOT, f) + "  " + msg);
  }
}
const pass = files.length - fail;
console.log("结果：" + pass + " 个文件通过 / " + fail + " 个失败");
process.exit(fail ? 1 : 0);
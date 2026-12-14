"use strict";
/*
 * deps.test.js — 依赖声明契约
 *
 * 它检查的不是"代码能不能跑"，而是"每个模块有没有把自己的依赖说清楚"：
 *   1. js/ 下每个 .js 都必须有一行 LS.register(...)，不许有匿名模块
 *   2. 声明里写到的依赖必须真实存在，不许悬空
 *   3. 依赖图不许成环
 *   4. 模块名不许重复
 *
 * 这解决了零构建最大的可读性问题：依赖不再只藏在 index.html 的加载顺序里。
 */

const fs = require("node:fs");
const path = require("node:path");

const JS_DIR = path.join(__dirname, "..", "js");
const RE = /LS\.register\(\s*"([^"]+)"\s*,\s*\[([^\]]*)\]\s*,\s*(.+?)\s*\);/;

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(path.join(dir, e.name))
      : e.name.endsWith(".js")
        ? [path.join(dir, e.name)]
        : []
  );
}

const files = walk(JS_DIR);
const mods = new Map();
const problems = [];

/* 纯数据文件：只往 window 挂一份数据对象、没有 API，不需要模块身份 */
const DATA_ONLY = new Set(["data/wealth-market.js", "data/wealth-seed.js"]);

for (const f of files) {
  const rel = path.relative(JS_DIR, f).replace(/\\/g, "/");
  const src = fs.readFileSync(f, "utf8");
  const all = [...src.matchAll(new RegExp(RE.source, "g"))];
  const m = all.length ? all[all.length - 1] : null;
  if (!m) {
    if (DATA_ONLY.has(rel)) continue;
    problems.push(rel + " 没有 LS.register 声明（模块身份未登记）");
    continue;
  }
  const name = m[1];
  const deps = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  if (mods.has(name)) problems.push("模块名重复：" + name + "（" + rel + "）");
  mods.set(name, { rel, deps });
}

/* 1) 悬空依赖 */
for (const [name, info] of mods) {
  for (const d of info.deps) {
    if (!mods.has(d)) problems.push(name + " 依赖的 " + d + " 不存在");
  }
}

/* 2) 成环检测（三色标记） */
function findCycle() {
  const state = new Map();
  function dfs(n, stack) {
    if (state.get(n) === "done") return null;
    if (state.get(n) === "visiting") return stack.concat(n);
    state.set(n, "visiting");
    for (const d of (mods.get(n) || { deps: [] }).deps) {
      if (!mods.has(d)) continue;
      const cyc = dfs(d, stack.concat(n));
      if (cyc) return cyc;
    }
    state.set(n, "done");
    return null;
  }
  for (const n of mods.keys()) {
    const cyc = dfs(n, []);
    if (cyc) return cyc;
  }
  return null;
}

const cycle = problems.length ? null : findCycle();
if (cycle) problems.push("依赖成环：" + cycle.join(" → "));

console.log("模块依赖图（" + mods.size + " 个模块）：");
for (const [name, info] of [...mods].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log("  " + name.padEnd(22) + "← " + (info.deps.length ? info.deps.join(", ") : "(无)"));
}

if (problems.length) {
  console.error("");
  problems.forEach((p) => console.error("  ✗ " + p));
  console.error("结果：" + problems.length + " 项依赖声明问题");
  process.exit(1);
}

console.log("结果：依赖声明完整、无成环、无悬空依赖");

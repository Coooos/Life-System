/* mcp.test.js — 把 mcp/ 包的测试桥接进主套件（可选组件：没装 node_modules 就跳过）
 * mcp 自己带 package.json 与依赖（@modelcontextprotocol/sdk、zod），主应用保持零依赖。
 * 装了 mcp/node_modules 时这里跑 node --test（mcp/test/*.test.js）；没装就打印跳过并视为通过。
 */
"use strict";
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const ROOT = path.join(__dirname, "..");
const MCP = path.join(ROOT, "mcp");

function run() {
  const sdk = path.join(MCP, "node_modules", "@modelcontextprotocol", "sdk");
  const testDir = path.join(MCP, "test");
  if (!fs.existsSync(sdk) || !fs.existsSync(testDir)) {
    console.log("跳过：未安装 mcp 依赖（cd mcp && npm install）");
    console.log("结果：mcp 套件跳过（未安装依赖）");
    return 0;
  }
  const files = fs.readdirSync(testDir).filter((f) => f.endsWith(".test.js")).map((f) => path.join(testDir, f));
  const r = spawnSync(process.execPath, ["--test", ...files], { cwd: MCP, encoding: "utf8" });
  const out = `${r.stdout || ""}\n${r.stderr || ""}`;
  const tail = out.trim().split(/\r?\n/).slice(-14).join("\n");
  console.log(tail);
  if (r.status === 0) {
    console.log("结果：mcp 套件通过");
    return 0;
  }
  console.log("结果：mcp 套件失败");
  return 1;
}

process.exit(run());
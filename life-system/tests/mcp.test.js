/* mcp.test.js — 把 mcp/ 包的测试桥接进主套件（可选组件：没装 node_modules 就跳过）
 * mcp 自己带 package.json 与依赖（@modelcontextprotocol/sdk、zod），主应用保持零依赖。
 * 装了 mcp/node_modules 时这里跑 node --test（mcp/test/*.test.js）；没装就打印跳过并视为通过。
 *
 * P0④ 补充：桥接之外，本文件还在同一进程内动态 import mcp/src/tools.js，
 * 直接回归 life_update_task 的周期起始日锚点守卫（清空 / 改到过去 / 相同旧值 / 单次清空）。
 * 真正的 node:test 用例仍在 mcp/test/tools.test.js（由上面的桥接 spawn 执行）。
 */
"use strict";
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const MCP = path.join(ROOT, "mcp");

function runBridge() {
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

/* P0④ 周期起始日锚点守卫内联回归（与 mcp/test/tools.test.js 同款 fakeClient/harness） */
async function runAnchorGuardTests() {
  if (!fs.existsSync(path.join(MCP, "node_modules", "zod"))) {
    console.log("跳过：mcp 锚点守卫内联回归（未安装 mcp 依赖）");
    return 0;
  }
  const { toolDefinitions, executeTool } = await import(pathToFileURL(path.join(MCP, "src", "tools.js")).href);
  const { Engine } = await import(pathToFileURL(path.join(MCP, "src", "domain.js")).href);
  const today = Engine.today();
  const yesterday = Engine.shiftDateDays(today, -1);
  const future = Engine.shiftDateDays(today, 5);
  const oldPast = Engine.shiftDateDays(today, -40);

  function fakeClient(initial = {}) {
    const state = structuredClone(initial);
    const calls = [];
    return {
      state, calls, baseUrl: "http://127.0.0.1:8852",
      async getAll() { calls.push(["getAll"]); return structuredClone(state); },
      async getCollection(key) { calls.push(["get", key]); return key in state ? structuredClone(state[key]) : undefined; },
      async saveCollection(key, value) { calls.push(["save", key]); state[key] = structuredClone(value); return { ok: true }; }
    };
  }
  function harness(initial) {
    const client = fakeClient(initial);
    const tools = toolDefinitions(client);
    const call = (name, args) => executeTool(tools.find((t) => t.name === name), args);
    const dataOf = (result) => { assert.ok(!result.isError, JSON.stringify(result.content)); return result.structuredContent.data; };
    const errorOf = (result) => { assert.equal(result.isError, true); return JSON.parse(result.content[0].text).error; };
    const saves = () => client.calls.filter((c) => c[0] === "save").length;
    return { client, call, dataOf, errorOf, saves };
  }
  const monthly = (over = {}) => Object.assign({
    id: "rec-monthly", title: "每月锚点", listId: "default", status: "todo",
    dueDate: oldPast, priority: "none", note: "", source: "manual",
    createdAt: Engine.shiftDateDays(oldPast, -34), completedAt: "", sortOrder: 1,
    schedType: "monthly", schedN: 1, active: true
  }, over);
  const lists = [{ id: "default", name: "默认清单" }];

  let pass = 0;
  const check = (name, fn) => Promise.resolve(fn()).then(() => { pass++; console.log("✓ " + name); });

  /* 1. 周期任务 due_date:'' → validation_error，无 save、模型不变 */
  await check("周期任务清空起始日被拒（validation_error + 无 save + 原值不变）", async () => {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const before = h.client.state.tasks[0].dueDate;
    const err = h.errorOf(await h.call("life_update_task", { id: "rec-monthly", patch: { due_date: "" } }));
    assert.equal(err.code, "validation_error");
    assert.match(err.message, /不能为空/);
    assert.equal(h.saves(), 0, "拒绝时一次都不写库");
    assert.equal(h.client.state.tasks[0].dueDate, before, "内存状态不变");
  });

  /* 2. 既有 monthly（旧锚点在过去）改到昨天 → past 拒绝，不写库 */
  await check("monthly 既有任务改到昨天被拒（past + 无 save + 原值不变）", async () => {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const before = h.client.state.tasks[0].dueDate;
    const err = h.errorOf(await h.call("life_update_task", { id: "rec-monthly", patch: { due_date: yesterday } }));
    assert.equal(err.code, "validation_error");
    assert.match(err.message, /过去/);
    assert.equal(h.saves(), 0);
    assert.equal(h.client.state.tasks[0].dueDate, before);
  });

  /* 3a. 改到今天（边界 nextValue === today）→ 成功 */
  await check("monthly 改到今天允许（边界 === today）", async () => {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const data = h.dataOf(await h.call("life_update_task", { id: "rec-monthly", patch: { due_date: today } }));
    assert.equal(data.dueDate, today);
    assert.equal(h.saves(), 1);
    assert.equal(h.client.state.tasks[0].dueDate, today);
  });

  /* 3b. 改到未来 today+5 → 成功并落库 */
  await check("monthly 改到未来允许并落库", async () => {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const data = h.dataOf(await h.call("life_update_task", { id: "rec-monthly", patch: { due_date: future } }));
    assert.equal(data.dueDate, future);
    assert.equal(h.client.state.tasks[0].dueDate, future);
  });

  /* 4. 传入与当前相同的旧日期（即使旧锚点本身在过去）→ 视为无变化，不拦 */
  await check("传入与当前相同的旧锚点日期不拦（无变化）", async () => {
    const h = harness({ tasks: [monthly({ dueDate: oldPast })], taskLists: lists });
    const data = h.dataOf(await h.call("life_update_task", { id: "rec-monthly", patch: { due_date: oldPast } }));
    assert.equal(data.dueDate, oldPast);
    assert.equal(h.client.state.tasks[0].dueDate, oldPast);
  });

  /* 5. 单次任务 due_date:'' 仍允许（mcp/test 里 reopened 已覆盖，这里同进程补一条） */
  await check("单次任务清空日期仍允许", async () => {
    const once = { id: "once", title: "单次", listId: "default", status: "todo", dueDate: today, priority: "none", note: "", source: "manual", createdAt: today, completedAt: "", sortOrder: 0 };
    const h = harness({ tasks: [once], taskLists: lists });
    const data = h.dataOf(await h.call("life_update_task", { id: "once", patch: { due_date: "" } }));
    assert.equal(data.dueDate, "");
    assert.equal(h.client.state.tasks[0].dueDate, "");
  });

  /* 6. daily 滚动型改到过去允许（固定日守卫不误伤 daily/weekly） */
  await check("daily 周期任务改到过去允许（非固定日类型）", async () => {
    const h = harness({ tasks: [monthly({ id: "rec-daily", schedType: "daily", schedN: 1, dueDate: today })], taskLists: lists });
    const data = h.dataOf(await h.call("life_update_task", { id: "rec-daily", patch: { due_date: oldPast } }));
    assert.equal(data.dueDate, oldPast);
  });

  console.log("结果：mcp 锚点守卫内联回归 " + pass + " 项通过");
  return pass;
}

(async () => {
  let code = runBridge();
  try {
    await runAnchorGuardTests();
  } catch (e) {
    console.error("mcp 锚点守卫内联回归失败：", (e && e.stack) || e);
    code = 1;
  }
  process.exit(code);
})();

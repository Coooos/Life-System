/* service-jobs.test.js — 服务端后台任务测试
 * 覆盖：提醒引擎 / toast 脚本生成 / 状态持久化 / 默认行情抓取 / 调度器单元 / 优雅退出 beforeExit / 子进程集成。
 * 全部用临时目录与假实现：不跑真实行情脚本、不真弹 toast、不碰真实 db/ 与 logs/。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const { planReminders } = require("../tools/reminder-engine.js");
const { buildToastScript, sendToast, POWERSHELL_APP_ID } = require("../tools/toast.js");
const {
  localDate, loadState, saveState, pruneNotified,
  defaultFetchWealth, createServiceScheduler
} = require("../tools/service-jobs.js");
const { shutdown, STATE_FILE, hasTodaySnapshot } = require("../server.js");

const ROOT = path.join(__dirname, "..");
const NOW = new Date(2026, 0, 15, 9, 0, 0);
const TODAY = localDate(NOW);
const NEXT_DAY = new Date(2026, 0, 16, 9, 0, 0);

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), "life-system-jobs-")); }

/* 造一个假 db：map 里按集合名取 */
function fakeDb(map) {
  return { open() {}, read(k) { return map[k]; } };
}

/* 造调度器；deps 可覆盖，默认假实现不产生副作用 */
function makeScheduler(deps) {
  const map = deps.dbMap || {};
  const scheduler = createServiceScheduler({
    db: fakeDb(map),
    stateFile: deps.stateFile,
    notify: deps.notify || (async () => ({ ok: true })),
    fetchWealth: deps.fetchWealth || (async () => ({ status: "ok", error: "" })),
    ensureDailyBackup: deps.ensureDailyBackup,
    hasTodaySnapshot: deps.hasTodaySnapshot,
    now: deps.now || (() => NOW),
    log: { log() {}, error() {} },
    config: deps.config || {}
  });
  return scheduler;
}

/* 测试用任务：单次、今天到点、提醒时间 08:00 */
function dueTask(id, title) {
  return { id, title: title || "任务" + id, status: "inbox", dueDate: TODAY, remindTime: "08:00" };
}

async function main() {
  /* ========== 1. reminder-engine ========== */
  {
    const tasks = [
      dueTask("t1", "写论文"),
      { id: "t2", title: "晚点评", status: "inbox", dueDate: TODAY, remindTime: "20:00" },
      { id: "t3", title: "已归档", status: "archived", dueDate: TODAY, remindTime: "08:00" },
      { id: "t4", title: "暂停的周期任务", schedType: "daily", active: false, status: "inbox", remindTime: "08:00" },
      { id: "t5", title: "已归档周期任务", schedType: "daily", status: "archived", remindTime: "08:00" }
    ];
    const anniversaries = [
      { id: "a1", name: "Lulu", type: "birthday", year: 2000, month: 1, day: 15, note: "订蛋糕" },
      { id: "a2", name: "领证", type: "anniversary", year: 2023, month: 1, day: 18 },
      { id: "a3", name: "很远的生日", type: "birthday", month: 1, day: 25 }
    ];
    const items = planReminders({ tasks, taskLogs: {}, anniversaries, today: TODAY, nowHHMM: "09:00" });
    const taskItems = items.filter((x) => x.kind === "task");
    const anniItems = items.filter((x) => x.kind === "anni");

    ok(taskItems.length === 1, "只有 08:00 到点的单次任务进清单", taskItems);
    ok(taskItems[0].key === "task:t1@" + TODAY + "@08:00", "任务 key 含 id/日期/提醒时间", taskItems[0] && taskItems[0].key);
    ok(taskItems[0].title === "⏰ 写论文", "任务标题带 ⏰", taskItems[0] && taskItems[0].title);
    ok(taskItems[0].body === "提醒时间到了（08:00）", "任务正文含提醒时间", taskItems[0] && taskItems[0].body);
    ok(!taskItems.some((x) => /t2|t3|t4|t5/.test(x.key)), "未到点 / 归档 / 暂停的任务都不提醒");

    ok(anniItems.length === 2, "提前 5 天窗口内的纪念日进清单", anniItems);
    const a1 = anniItems.find((x) => x.key === "anni:a1@2026-01-15");
    const a2 = anniItems.find((x) => x.key === "anni:a2@2026-01-18");
    ok(!!a1, "今天的生日在清单里", a1 && a1.key);
    ok(a1.title.includes("今天是"), "今天生日标题含「今天是」", a1 && a1.title);
    ok(a1.body.includes("2026-01-15") && a1.body.includes("订蛋糕"), "纪念日正文含日期与备注", a1 && a1.body);
    ok(a2.title.includes("还有 3 天"), "纪念日倒计时标题", a2 && a2.title);
    ok(a2.body.includes("周年"), "周年纪念日正文含周年数", a2 && a2.body);
    ok(!anniItems.some((x) => x.key.includes("a3")), "窗口外的纪念日不提醒");

    /* 睡眠补弹：before remindTime 时不生成，now 越过 remindTime 后生成 */
    const before = planReminders({ tasks: [dueTask("t1")], taskLogs: {}, anniversaries: [], today: TODAY, nowHHMM: "07:00" });
    ok(before.length === 0, "提醒时间未到不生成", before);
    const after = planReminders({ tasks: [dueTask("t1")], taskLogs: {}, anniversaries: [], today: TODAY, nowHHMM: "09:00" });
    ok(after.length === 1, "越过提醒时间后当天补弹一次", after);

    /* notified 命中跳过 */
    const notified = { ["task:t1@" + TODAY + "@08:00"]: "ok", "anni:a1@2026-01-15": "ok" };
    const skipped = planReminders({ tasks: [dueTask("t1")], taskLogs: {}, anniversaries, today: TODAY, nowHHMM: "09:00", notified });
    ok(skipped.length === 1 && !skipped.some((x) => x.key.includes("t1") || x.key.includes("a1")), "已弹 key 跳过", skipped);

    /* 只有 ok / skipped 算已处理；fail 的下一轮还要补 */
    const failed = planReminders({ tasks: [dueTask("t1")], taskLogs: {}, anniversaries: [], today: TODAY, nowHHMM: "09:00", notified: { ["task:t1@" + TODAY + "@08:00"]: "fail" } });
    ok(failed.length === 1, "notified 里记 fail 的不算已弹", failed);
    const skipMark = planReminders({ tasks: [dueTask("t1")], taskLogs: {}, anniversaries: [], today: TODAY, nowHHMM: "09:00", notified: { ["task:t1@" + TODAY + "@08:00"]: "skipped" } });
    ok(skipMark.length === 0, "notified 里记 skipped 的算已处理", skipMark);

    /* 脏数据不抛 */
    let dirty = null;
    try {
      dirty = planReminders(null);
      dirty = dirty.concat(planReminders({ tasks: "x", anniversaries: null, taskLogs: 123, today: 1, nowHHMM: null }));
      dirty = dirty.concat(planReminders({ tasks: [{ id: 1 }, null, {}], anniversaries: [{ id: 2, type: "birthday" }] }));
    } catch (e) { dirty = null; }
    ok(Array.isArray(dirty), "null / 非数组 / 缺字段等脏数据不抛异常", dirty);
  }

  /* ========== 2. toast ========== */
  {
    const title = "提醒标题 🎂";
    const body = "正文内容：今天是 Lulu 的生日";
    const script = buildToastScript({ title, body, appId: POWERSHELL_APP_ID });
    ok(script.includes(POWERSHELL_APP_ID), "脚本里含 AUMID");
    ok(script.includes("ToastText02"), "脚本用 ToastText02 模板");
    const b64s = [...script.matchAll(/FromBase64String\('([^']+)'\)/g)].map((m) => m[1]);
    ok(b64s.length === 2, "标题与正文都走 base64 嵌入", b64s.length);
    const decoded = b64s.map((b) => Buffer.from(b, "base64").toString("utf8"));
    ok(decoded[0] === title && decoded[1] === body, "base64 还原后是原文中文", decoded);

    const oldFlag = process.env.LIFE_NO_TOAST;
    process.env.LIFE_NO_TOAST = "1";
    let res;
    try { res = await sendToast({ title, body }); } catch (e) { res = { ok: false, error: String(e) }; }
    process.env.LIFE_NO_TOAST = oldFlag;
    ok(res.ok === false && res.skipped === true, "LIFE_NO_TOAST=1 跳过不启动进程", res);
  }

  /* ========== 3. 状态持久化 ========== */
  {
    const dir = tmpDir();
    const file = path.join(dir, "state.json");

    let st = loadState(file);
    ok(st.backup === null && st.wealthFetch === null && Object.keys(st.notified).length === 0, "状态文件不存在 → 默认状态", st);

    fs.writeFileSync(file, "{ 损坏的 json", "utf8");
    st = loadState(file);
    ok(st.backup === null && Object.keys(st.notified).length === 0, "损坏文件 → 默认状态", st);

    const saved = { version: 1, backup: { date: TODAY, at: "2026-01-15T09:00:00.000Z" }, wealthFetch: null, notified: { [TODAY]: { ["task:x@" + TODAY + "@08:00"]: "ok" } } };
    ok(saveState(file, saved), "saveState 落盘成功");
    const back = loadState(file);
    ok(back.backup.date === TODAY && back.notified[TODAY]["task:x@" + TODAY + "@08:00"] === "ok", "saveState 后 loadState 读回", back);

    const notified = {
      "2026-01-13": { a: "ok" },
      "2026-01-14": { b: "ok" },
      "2026-01-15": { c: "ok" },
      "2026-01-20": { d: "ok" }
    };
    const pruned = pruneNotified(notified, "2026-01-20", 7);
    ok(!("2026-01-13" in pruned) && "2026-01-14" in pruned && "2026-01-15" in pruned && "2026-01-20" in pruned,
      "pruneNotified 保留最近 7 天、删掉更早", pruned);
    ok(Object.keys(pruneNotified(null, TODAY)).length === 0, "脏输入 prune 返回空对象");
  }

  /* ========== 4. defaultFetchWealth ========== */
  {
    const dir = tmpDir();
    const okScript = path.join(dir, "ok.js");
    const failScript = path.join(dir, "fail.js");
    const hangScript = path.join(dir, "hang.js");
    fs.writeFileSync(okScript, "console.log('ok');", "utf8");
    fs.writeFileSync(failScript, "process.exit(3);", "utf8");
    fs.writeFileSync(hangScript, "setTimeout(() => {}, 5000);", "utf8");

    const okRes = await defaultFetchWealth({ python: process.execPath, script: okScript, cwd: dir, timeoutMs: 60000, log: { log() {}, error() {} } });
    ok(okRes.status === "ok" && okRes.error === "", "子进程 exit 0 → ok", okRes);

    const failRes = await defaultFetchWealth({ python: process.execPath, script: failScript, cwd: dir, timeoutMs: 60000, log: { log() {}, error() {} } });
    ok(failRes.status === "fail" && /exit 3/.test(failRes.error), "非零退出 → fail 带退出码", failRes);

    const hangRes = await defaultFetchWealth({ python: process.execPath, script: hangScript, cwd: dir, timeoutMs: 300, log: { log() {}, error() {} } });
    ok(hangRes.status === "fail" && /超时/.test(hangRes.error), "超时 → fail 带超时说明", hangRes);
  }

  /* ========== 5. 调度器单元 ========== */
  /* 5a. 每日快照 */
  {
    const dir = tmpDir();
    const stateFile = path.join(dir, "state.json");
    let backupCalls = 0, snapshotCalls = 0;
    const ensureBackup = async () => { backupCalls++; return { file: "x" }; };
    const hasSnapshot = () => { snapshotCalls++; return true; };

    const s = makeScheduler({ stateFile, ensureDailyBackup: ensureBackup, hasTodaySnapshot: hasSnapshot });
    const r1 = await s.tick(NOW);
    ok(r1.backup === "made", "首轮 tick 补出当日快照", r1.backup);
    ok(backupCalls === 1, "首轮调了一次备份", backupCalls);
    ok(s.getState().backup.date === TODAY, "状态里记下当天快照日期", s.getState().backup);

    const r2 = await s.tick(NOW);
    ok(r2.backup === "skip" && backupCalls === 1, "同一天不再重复备份", r2.backup);

    const r3 = await s.tick(NEXT_DAY);
    ok(r3.backup === "made" && backupCalls === 2, "跨天后再次补快照", r3.backup);

    /* 失败路径：当天没有快照 → fail，重试间隔内不重试，过间隔后再试 */
    const stateFile2 = path.join(dir, "state2.json");
    backupCalls = 0;
    const hasSnapshotNo = () => false;
    const s2 = makeScheduler({ stateFile: stateFile2, ensureDailyBackup: ensureBackup, hasTodaySnapshot: hasSnapshotNo });
    const f1 = await s2.tick(NOW);
    ok(f1.backup === "fail", "快照不存在 → fail", f1.backup);
    const f2 = await s2.tick(NOW);
    ok(backupCalls === 1, "重试间隔内不再调备份", backupCalls);
    const later = new Date(NOW.getTime() + 3600000 + 1000);
    const f3 = await s2.tick(later);
    ok(backupCalls === 2, "过重试间隔后再次尝试", f3.backup);
  }

  /* 5b. 提醒：到点弹一次、重启不重弹、新增才弹、失败记账、跨天再弹、纪念日同样一次 */
  {
    const dir = tmpDir();
    const stateFile = path.join(dir, "state.json");
    const calls = [];
    const notify = async (n) => { calls.push(n); return { ok: true }; };
    const map = { tasks: [dueTask("t1", "写论文")], taskLogs: {}, anniversaries: [] };

    const s = makeScheduler({ stateFile, dbMap: map, notify });
    await s.tick(NOW);
    ok(calls.length === 1, "到点任务弹一次", calls.length);
    const key = Object.keys(s.getState().notified[TODAY])[0];
    ok(key === "task:t1@" + TODAY + "@08:00", "落盘的 key 正确", key);

    await s.tick(NOW);
    ok(calls.length === 1, "同一天第二次 tick 不重弹", calls.length);

    /* 模拟服务重启：新实例读同一状态文件 */
    const s2 = makeScheduler({ stateFile, dbMap: map, notify });
    await s2.tick(NOW);
    ok(calls.length === 1, "重启后仍不重弹", calls.length);

    /* 新增第二个任务：只弹新的 */
    map.tasks.push(dueTask("t2", "交材料"));
    await s2.tick(NOW);
    ok(calls.length === 2, "新增任务只弹新的", calls.length);
    ok(calls[1].title.includes("交材料"), "第二次弹的是新任务", calls[1]);

    /* 通知抛异常：不崩溃、记 fail；隔重试间隔补试，连续失败 3 次后当天不再试 */
    const dir2 = tmpDir();
    const stateFile2 = path.join(dir2, "state.json");
    const map2 = { tasks: [{ id: "t9", title: "会崩的任务", schedType: "daily", status: "inbox", remindTime: "08:00", dueDate: TODAY }], taskLogs: {}, anniversaries: [] };
    let failAttempts = 0;
    const failNotify = async () => { failAttempts++; throw new Error("boom"); };
    const sf = makeScheduler({ stateFile: stateFile2, dbMap: map2, notify: failNotify });
    await sf.tick(NOW);
    const st = sf.getState();
    const failKeys = Object.keys(st.notified[TODAY] || {});
    ok(failAttempts === 1 && failKeys.length === 1 && st.notified[TODAY][failKeys[0]] === "fail", "通知失败记为 fail", st.notified);
    await sf.tick(new Date(NOW.getTime() + 1000));
    ok(failAttempts === 1, "失败后在重试间隔内不重复拉通知", failAttempts);
    await sf.tick(new Date(NOW.getTime() + 61000));
    ok(failAttempts === 2, "过重试间隔后补试失败的通知", failAttempts);
    await sf.tick(new Date(NOW.getTime() + 122000));
    ok(failAttempts === 3, "失败第二次后仍会再试", failAttempts);
    await sf.tick(new Date(NOW.getTime() + 183000));
    ok(failAttempts === 3, "连续失败 3 次后当天不再重试", failAttempts);
    await sf.tick(new Date(NOW.getTime() + 244000));
    ok(failAttempts === 3, "达到上限后后续 tick 不再拉通知", failAttempts);

    /* 跨天：同一任务新日期再弹一次 */
    await sf.tick(NEXT_DAY);
    const nextKeys = Object.keys(sf.getState().notified[localDate(NEXT_DAY)] || {});
    ok(nextKeys.length === 1, "跨天后同一任务再次提醒", nextKeys);

    /* 纪念日：窗口内弹一次 */
    const dir3 = tmpDir();
    const stateFile3 = path.join(dir3, "state.json");
    const anniCalls = [];
    const anni = { id: "a1", name: "Lulu", type: "birthday", year: 2000, month: 1, day: 15 };
    const map3 = { tasks: [], taskLogs: {}, anniversaries: [anni] };
    const sa = makeScheduler({ stateFile: stateFile3, dbMap: map3, notify: async (n) => { anniCalls.push(n); return { ok: true }; } });
    await sa.tick(NOW);
    ok(anniCalls.length === 1 && anniCalls[0].title.includes("今天是"), "当天生日纪念日弹一次", anniCalls);
    await sa.tick(NOW);
    ok(anniCalls.length === 1, "纪念日同一天不重弹", anniCalls);
  }

  /* 5b-2. 通知卡住不返回：单条超时按失败处理，同一轮其它步骤照常执行 */
  {
    const dir = tmpDir();
    const stateFile = path.join(dir, "state.json");
    let fetchCalls = 0;
    const map = { tasks: [dueTask("t1")], taskLogs: {}, anniversaries: [] };
    const hangNotify = () => new Promise(() => {});
    const s = makeScheduler({
      stateFile, dbMap: map, notify: hangNotify,
      fetchWealth: async () => { fetchCalls++; return { status: "ok", error: "" }; },
      config: { notifyTimeoutMs: 60 }
    });
    const t0 = Date.now();
    const r = await s.tick(NOW);
    ok(Date.now() - t0 < 2000, "notify 永不返回时 tick 也能按时结束", Date.now() - t0);
    ok(r.reminded.length === 1 && r.reminded[0].ok === false, "超时按失败处理", r.reminded);
    ok(r.wealth === "started", "提醒超时不拖累同轮行情抓取", r.wealth);
    ok(s.getState().notified[TODAY]["task:t1@" + TODAY + "@08:00"] === "fail", "超时记 fail", s.getState().notified);
    await sleep(40);
    ok(fetchCalls === 1, "行情照常抓了一次", fetchCalls);
  }

  /* 5c. 行情抓取：启动先跑、当天不重复、按点、失败留档、进行中不并发 */
  {
    const dir = tmpDir();
    const stateFile = path.join(dir, "state.json");
    let fetchCalls = 0;
    const fetchWealth = async () => { fetchCalls++; await sleep(30); return { status: "ok", error: "" }; };
    const s = makeScheduler({ stateFile, fetchWealth, config: { wealthFetchAt: "09:05" } });

    const r1 = await s.tick(NOW);
    ok(r1.wealth === "started" && fetchCalls === 1, "启动后当天未跑先跑一次", r1.wealth);
    await s.tick(NOW);
    await sleep(50); /* 等首轮抓取落定，避免下一轮 tick 还看到进行中 */
    ok(fetchCalls === 1, "当天已跑不重复", fetchCalls);

    const early = new Date(2026, 0, 16, 8, 0, 0);
    await s.tick(early);
    ok(fetchCalls === 1, "时间未到不跑", fetchCalls);
    const late = new Date(2026, 0, 16, 9, 30, 0);
    await s.tick(late);
    ok(fetchCalls === 2, "过了抓取时间点再跑一次", fetchCalls);

    /* 失败也记当天，不重试 */
    const dir2 = tmpDir();
    const stateFile2 = path.join(dir2, "state2.json");
    let failFetch = 0;
    const fetchFail = async () => { failFetch++; return { status: "fail", error: "脚本报错" }; };
    const sf = makeScheduler({ stateFile: stateFile2, fetchWealth: fetchFail });
    await sf.tick(NOW);
    await sleep(50);
    ok(failFetch === 1, "失败当天也只跑一次", failFetch);
    ok(sf.getState().wealthFetch.status === "fail" && sf.getState().wealthFetch.date === TODAY, "失败结果落档", sf.getState().wealthFetch);
    await sf.tick(NOW);
    ok(failFetch === 1, "失败项当天不重试", failFetch);

    /* 进行中不并发 */
    const dir3 = tmpDir();
    const stateFile3 = path.join(dir3, "state3.json");
    let inflightCalls = 0;
    let resolveFetch;
    const inflightPromise = new Promise((r) => { resolveFetch = r; });
    const fetchInflight = async () => { inflightCalls++; return inflightPromise; };
    const si = makeScheduler({ stateFile: stateFile3, fetchWealth: fetchInflight });
    si.tick(NOW);
    await sleep(20);
    await si.tick(NOW);
    ok(inflightCalls === 1, "抓取进行中不并发第二个", inflightCalls);
    resolveFetch({ status: "ok", error: "" });
  }

  /* 5d. start 立即 tick、stop 后不再心跳 */
  {
    const dir = tmpDir();
    const stateFile = path.join(dir, "state.json");
    let ticks = 0;
    const s = makeScheduler({
      stateFile,
      ensureDailyBackup: async () => { ticks++; return null; },
      hasTodaySnapshot: () => false
    });
    s.start({ intervalMs: 50 });
    await sleep(120);
    const before = ticks;
    ok(before >= 1, "start 后已跑过心跳", before);
    s.stop();
    await sleep(150);
    ok(ticks === before, "stop 后不再心跳", ticks);
  }

  /* ========== 6. shutdown beforeExit ========== */
  {
    let before = 0;
    const fakeServer = {
      closeIdleConnections() {},
      close(cb) { if (cb) cb(); },
      closeAllConnections() {}
    };
    const onShutdown = shutdown({
      server: fakeServer, db: { close() {} }, exit() {},
      beforeExit: () => { before++; }
    });
    onShutdown();
    onShutdown();
    ok(before === 1, "beforeExit 只调一次", before);
  }

  /* ========== 7. 子进程集成（真实 server.js，假脚本 + LIFE_NO_TOAST=1） ========== */
  {
    const work = tmpDir();
    const dbDir = path.join(work, "db");
    const logDir = path.join(work, "logs");
    fs.mkdirSync(dbDir, { recursive: true });
    fs.mkdirSync(logDir, { recursive: true });
    const stateFile = path.join(dbDir, "service-state.json");
    const fakeScript = path.join(work, "fake-wealth.js");
    fs.writeFileSync(fakeScript, "console.log('fake wealth ok');\n", "utf8");

    const port = await new Promise((resolve) => {
      const s = net.createServer();
      s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
    });

    const env = Object.assign({}, process.env, {
      PORT: String(port),
      LIFE_DB_PATH: path.join(dbDir, "life.db"),
      LIFE_LOG_DIR: logDir,
      LIFE_STATE_FILE: stateFile,
      LIFE_TICK_MS: "200",
      LIFE_NO_TOAST: "1",
      LIFE_WEALTH_SCRIPT: fakeScript,
      LIFE_PYTHON: process.execPath
    });
    const child = spawn(process.execPath, ["server.js", "--no-open"], { cwd: ROOT, env, windowsHide: true });

    const healthy = await waitHealthy(port, 15000);
    ok(healthy, "集成子进程健康检查通过");

    /* 等状态文件：当天快照 + 行情抓取 ok（最多 8s） */
    const ready = await waitUntil(async () => {
      if (!fs.existsSync(stateFile)) return false;
      const st = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      const today = localDate(new Date());
      const backupDir = path.join(dbDir, "backups");
      const hasBak = fs.existsSync(backupDir) && fs.readdirSync(backupDir).some((n) => n.includes(".bak-"));
      return st.backup && st.backup.date === today && hasBak && st.wealthFetch && st.wealthFetch.status === "ok";
    }, 8000);
    ok(ready, "状态文件里有当日快照与行情抓取成功记录", ready);

    const logFiles = fs.readdirSync(logDir).filter((n) => /^server-\d{4}-\d{2}-\d{2}\.log$/.test(n));
    ok(logFiles.length >= 1, "集成子进程落了当天日志");
    if (logFiles.length) {
      const logText = fs.readFileSync(path.join(logDir, logFiles[0]), "utf8");
      ok(logText.includes("后台定时任务已启动"), "日志有调度器启动行", logText.slice(0, 200));
      ok(logText.includes("理财行情后台抓取完成"), "日志有行情抓取完成行");
    }

    /* 第二个同环境实例：探测到已有实例 → 退出 0 */
    const child2 = spawn(process.execPath, ["server.js", "--no-open"], { cwd: ROOT, env, windowsHide: true });
    let out2 = "", err2 = "";
    child2.stdout.on("data", (c) => { out2 += c; });
    child2.stderr.on("data", (c) => { err2 += c; });
    const exit2 = await new Promise((resolve) => {
      const timer = setTimeout(() => { try { child2.kill(); } catch (e) {} resolve({ code: null, timedOut: true }); }, 10000);
      child2.on("exit", (code) => { clearTimeout(timer); resolve({ code, timedOut: false }); });
    });
    ok(exit2.code === 0, "第二个实例探测到已有实例后退出码 0", exit2);

    killTree(child);
    killTree(child2);

    /* 顺手校验导出项存在 */
    ok(typeof STATE_FILE === "string", "STATE_FILE 已导出");
    ok(typeof hasTodaySnapshot === "function", "hasTodaySnapshot 已导出");
  }

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
}

function waitHealthy(port, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    (async function loop() {
      try {
        const r = await fetch("http://127.0.0.1:" + port + "/api/health");
        const b = await r.json();
        if (b && b.ok === true) return resolve(true);
      } catch (e) { /* 还没起来 */ }
      if (Date.now() - start > timeoutMs) return resolve(false);
      setTimeout(loop, 200);
    })();
  });
}

function waitUntil(fn, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve) => {
    (async function loop() {
      let v = false;
      try { v = await fn(); } catch (e) { v = false; }
      if (v) return resolve(true);
      if (Date.now() - start > timeoutMs) return resolve(false);
      setTimeout(loop, 200);
    })();
  });
}

function killTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  } else {
    child.kill();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

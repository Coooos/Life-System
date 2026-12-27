/* service-jobs.js — 服务端后台任务调度器（零依赖）
 *
 * 把三件事绑到同一个心跳上：
 *   1. 每日快照：跨天后下一次 tick（≤30s）补出新一天的数据库快照；当天失败按间隔重试。
 *   2. 提醒：任务到点 + 生日 / 纪念日提前窗口；每条弹完立即落盘，崩溃重启不重弹。
 *   3. 行情抓取：启动后先跑一次（可关），之后每天固定时间点之后跑一次；当天不重复。
 *
 * 状态持久化到一个 JSON 文件（路径由调用方传入）：不存在 / 损坏都按默认状态起手；
 * 写入先落 .tmp 再 rename，避免写到一半崩溃留下半个状态文件。
 * 本模块不直接发通知、不直接抓行情：notify / fetchWealth / ensureDailyBackup /
 * hasTodaySnapshot 全部由 options 注入，方便单测替换成假实现。
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { planReminders } = require("./reminder-engine.js");

/* ---------- 日期小工具（本地时区，导出方便测试） ---------- */
function pad2(n) { return String(n).padStart(2, "0"); }

/* 本地日期 YYYY-MM-DD */
function localDate(d) {
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

/* 本地时间 HH:MM */
function localHHMM(d) {
  return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}

/* 本地日期平移 deltaDays 天；非法输入原样返回 */
function shiftDate(ymd, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
  if (!m) return ymd;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setDate(d.getDate() + deltaDays);
  return localDate(d);
}

/* ---------- 状态持久化 ---------- */
function defaultState() {
  return { version: 1, backup: null, wealthFetch: null, notified: {} };
}

/* loadState：文件不存在 / 损坏 / 形状不对 → 返回默认状态，不抛异常 */
function loadState(file, log) {
  const fallback = defaultState();
  try {
    if (!file || !fs.existsSync(file)) return fallback;
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    const state = defaultState();
    if (parsed.backup && typeof parsed.backup === "object") {
      state.backup = { date: String(parsed.backup.date || ""), at: String(parsed.backup.at || "") };
    }
    if (parsed.wealthFetch && typeof parsed.wealthFetch === "object") {
      state.wealthFetch = {
        date: String(parsed.wealthFetch.date || ""),
        status: parsed.wealthFetch.status === "fail" ? "fail" : "ok",
        at: String(parsed.wealthFetch.at || ""),
        error: String(parsed.wealthFetch.error || "")
      };
    }
    if (parsed.notified && typeof parsed.notified === "object" && !Array.isArray(parsed.notified)) {
      state.notified = parsed.notified;
    }
    return state;
  } catch (e) {
    try { if (log && log.error) log.error("读取服务状态失败：" + (e && e.message ? e.message : String(e))); } catch (_) {}
    return fallback;
  }
}

/* saveState：先写 .tmp 再 rename 覆盖（原子）；失败返回 false，不抛异常 */
function saveState(file, state, log) {
  try {
    if (!file) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmp, file);
    return true;
  } catch (e) {
    try { if (fs.existsSync(file + ".tmp")) fs.rmSync(file + ".tmp", { force: true }); } catch (_) {}
    try { if (log && log.error) log.error("保存服务状态失败：" + (e && e.message ? e.message : String(e))); } catch (_) {}
    return false;
  }
}

/* pruneNotified：只保留最近 keepDays 天（含今天）的通知记录，返回新对象，不改入参 */
function pruneNotified(notified, today, keepDays = 7) {
  const out = {};
  if (!notified || typeof notified !== "object" || Array.isArray(notified)) return out;
  const keep = Number.isInteger(keepDays) && keepDays >= 1 ? keepDays : 7;
  const cutoff = shiftDate(today, -(keep - 1));
  for (const [day, map] of Object.entries(notified)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < cutoff) continue;
    out[day] = map && typeof map === "object" && !Array.isArray(map) ? map : {};
  }
  return out;
}

/* ---------- 行情抓取（默认实现，永不抛） ---------- */
/**
 * defaultFetchWealth({ python, script, cwd, timeoutMs, env, log })
 * → Promise<{ status:"ok"|"fail", ms, error }>
 * 子进程 stdout/stderr 各留末尾 ≤2KB；超时 kill；找不到 python / 非零退出都记 fail。
 */
function defaultFetchWealth(options = {}) {
  const { python, script, cwd } = options;
  const timeoutMs = Number(options.timeoutMs) || 60000;
  const env = options.env || process.env;
  return new Promise((resolve) => {
    const started = Date.now();
    const finish = (status, error, ms) => resolve({ status, ms: ms || Date.now() - started, error: error || "" });

    let child;
    try {
      child = spawn(python || "python", [script], { cwd, windowsHide: true, env });
    } catch (e) {
      return finish("fail", "启动失败：" + (e && e.message ? e.message : String(e)));
    }

    let out = "", err = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish("fail", "超时(" + Math.round(timeoutMs / 1000) + "s)");
    }, timeoutMs);

    child.stdout.on("data", (c) => { out += c; if (out.length > 2048) out = out.slice(-2048); });
    child.stderr.on("data", (c) => { err += c; if (err.length > 2048) err = err.slice(-2048); });
    child.on("error", (e) => {
      clearTimeout(timer);
      finish("fail", "启动失败：" + (e && e.message ? e.message : String(e)));
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) return finish("ok", "", Date.now() - started);
      finish("fail", "exit " + code + (err ? "：" + err.trim().slice(-300) : ""), Date.now() - started);
    });
  });
}

/* ---------- 调度器 ---------- */
function createServiceScheduler(options = {}) {
  const db = options.db;
  const stateFile = options.stateFile;
  const notify = typeof options.notify === "function"
    ? options.notify
    : async () => ({ ok: false, skipped: true });
  const fetchWealth = typeof options.fetchWealth === "function" ? options.fetchWealth : defaultFetchWealth;
  const ensureDailyBackup = options.ensureDailyBackup;
  const hasTodaySnapshot = options.hasTodaySnapshot;
  const nowFn = typeof options.now === "function" ? options.now : () => new Date();
  const log = options.log || console;
  const cfg = Object.assign({
    backupKeep: 7,
    backupRetryMs: 3600000,
    wealthFetchAt: "09:05",
    wealthStartupRun: true,
    leadDays: 5,
    notifyKeepDays: 7,
    notifyTimeoutMs: 12000,
    notifyFailRetryMs: 60000,
    notifyMaxFails: 3
  }, options.config || {});

  let state = loadState(stateFile, log);
  let fetchRunning = false;
  let startupPending = cfg.wealthStartupRun !== false;
  let backupRetryAt = null;
  let timer = null;
  let ticking = false;
  /* 当天通知失败的临时重试表（只在内存，不落盘）：key → 下次可重试时间戳；失败达上限后置 Infinity 当天不再试 */
  const failRetryAt = new Map();
  const failCount = new Map();

  function logSafe(fn, msg) {
    try { fn(msg); } catch (_) {}
  }

  function readCollection(key) {
    try {
      if (db && typeof db.open === "function") db.open();
      return db.read(key);
    } catch (e) {
      logSafe(log.error, "读取集合 " + key + " 失败：" + (e && e.message ? e.message : String(e)));
      return [];
    }
  }

  /* 1. 每日快照：当天已有 → skip；重试间隔内 → skip；否则补快照，失败留到下轮重试 */
  async function doBackup(now, today) {
    if (state.backup && state.backup.date === today) return "skip";
    if (backupRetryAt && now.getTime() < backupRetryAt) return "skip";

    let made = null;
    if (typeof ensureDailyBackup === "function") {
      try { made = await ensureDailyBackup(db, cfg.backupKeep); }
      catch (e) { logSafe(log.error, "当日快照备份失败：" + (e && e.message ? e.message : String(e))); }
    }

    let has = false;
    try {
      has = typeof hasTodaySnapshot === "function" ? !!hasTodaySnapshot(db, today) : false;
    } catch (e) { has = false; }

    if (has) {
      state.backup = { date: today, at: now.toISOString() };
      backupRetryAt = null;
      saveState(stateFile, state, log);
      return made ? "made" : "exists";
    }
    backupRetryAt = now.getTime() + (Number(cfg.backupRetryMs) || 3600000);
    return "fail";
  }

  /* 给单条通知加独立超时：notify 永不返回也不至于把心跳锁死 */
  function callNotify(payload) {
    const timeoutMs = Number(cfg.notifyTimeoutMs) || 12000;
    let t = null;
    const timeout = new Promise((resolve) => {
      t = setTimeout(() => resolve({ ok: false, error: "通知超时(" + Math.round(timeoutMs / 1000) + "s)" }), timeoutMs);
    });
    const call = Promise.resolve().then(() => notify(payload));
    return Promise.race([call, timeout]).finally(() => { if (t) clearTimeout(t); });
  }

  /* 2. 提醒：算出待弹清单，逐条通知并立即落盘；失败项隔一段时间重试（有上限）；最后清掉超龄记录 */
  async function doReminders(now, today, nowHHMM) {
    const tasks = readCollection("tasks");
    let taskLogs = readCollection("taskLogs");
    if (!taskLogs || typeof taskLogs !== "object" || Array.isArray(taskLogs)) taskLogs = {};
    const anniversaries = readCollection("anniversaries");

    if (!state.notified || typeof state.notified !== "object" || Array.isArray(state.notified)) state.notified = {};
    if (!state.notified[today] || typeof state.notified[today] !== "object" || Array.isArray(state.notified[today])) {
      state.notified[today] = {};
    }
    const notifiedToday = state.notified[today];
    const planned = planReminders({
      tasks, taskLogs, anniversaries,
      today, nowHHMM, leadDays: cfg.leadDays, notified: notifiedToday
    });
    /* 上一轮弹失败的：到重试时间才再试（没弹出去的不算「已处理」，今天内要补上） */
    const items = planned.filter((item) => {
      const at = failRetryAt.get(item.key);
      return at === undefined || now.getTime() >= at;
    });

    const reminded = [];
    const maxFails = Number(cfg.notifyMaxFails) || 3;
    const retryMs = Number(cfg.notifyFailRetryMs) || 60000;

    for (const item of items) {
      let res;
      try { res = await callNotify({ title: item.title, body: item.body }); }
      catch (e) { res = { ok: false, error: e && e.message ? e.message : String(e) }; }
      if (!res || typeof res !== "object") res = { ok: false, error: "通知返回异常" };

      if (res.ok) {
        logSafe(log.log, "已弹系统通知：" + item.title);
        failRetryAt.delete(item.key);
        failCount.delete(item.key);
        state.notified[today][item.key] = "ok";
      } else if (res.skipped) {
        failRetryAt.delete(item.key);
        failCount.delete(item.key);
        state.notified[today][item.key] = "skipped";
      } else {
        const n = (failCount.get(item.key) || 0) + 1;
        failCount.set(item.key, n);
        state.notified[today][item.key] = "fail";
        if (n >= maxFails) {
          failRetryAt.set(item.key, Infinity);
          logSafe(log.error, "系统通知连续失败 " + n + " 次，今天不再重试（" + (res.error || "未知原因") + "）：" + item.title);
        } else {
          failRetryAt.set(item.key, now.getTime() + retryMs);
          logSafe(log.error, "系统通知未弹出（第 " + n + " 次，" + (res.error || "未知原因") + "），稍后重试：" + item.title);
        }
      }
      saveState(stateFile, state, log); /* 弹完一条就落盘，崩溃不重弹 */
      reminded.push({ key: item.key, ok: !!res.ok });
    }

    state.notified = pruneNotified(state.notified, today, cfg.notifyKeepDays);
    saveState(stateFile, state, log);
    return reminded;
  }

  /* 3. 行情抓取：进行中不并发；当天已跑（成功或失败）不重复；启动先跑一次，之后按点 */
  function doWealth(now, today, nowHHMM) {
    if (fetchRunning) return "skip";
    if (state.wealthFetch && state.wealthFetch.date === today) {
      startupPending = false;
      return "skip";
    }
    const shouldRun = startupPending || nowHHMM >= cfg.wealthFetchAt;
    if (!shouldRun) return "skip";

    startupPending = false;
    fetchRunning = true;
    (async () => {
      let status = "fail";
      let error = "";
      try {
        const r = await fetchWealth();
        status = r && r.status === "ok" ? "ok" : "fail";
        error = (r && r.error) || "";
      } catch (e) {
        status = "fail";
        error = e && e.message ? e.message : String(e);
      }
      try {
        state.wealthFetch = { date: today, status, at: now.toISOString(), error };
        saveState(stateFile, state, log);
        if (status === "ok") logSafe(log.log, "理财行情后台抓取完成");
        else logSafe(log.error, "理财行情后台抓取失败（不影响服务，今天不再重试）：" + error);
      } finally {
        fetchRunning = false;
      }
    })();
    return "started";
  }

  /* 单轮心跳；三步各自 try/catch，哪一步出错都不拖累另外两步，整体也不抛 */
  async function tick(nowOverride) {
    const result = { backup: "skip", reminded: [], wealth: "skip" };
    const now = nowOverride || nowFn();
    const today = localDate(now);
    const nowHHMM = localHHMM(now);
    try {
      result.backup = await doBackup(now, today);
    } catch (e) {
      logSafe(log.error, "后台定时任务·快照失败：" + (e && e.message ? e.message : String(e)));
    }
    try {
      result.reminded = await doReminders(now, today, nowHHMM);
    } catch (e) {
      logSafe(log.error, "后台定时任务·提醒失败：" + (e && e.message ? e.message : String(e)));
    }
    try {
      result.wealth = doWealth(now, today, nowHHMM);
    } catch (e) {
      logSafe(log.error, "后台定时任务·行情抓取失败：" + (e && e.message ? e.message : String(e)));
    }
    return result;
  }

  function start(options = {}) {
    stop();
    const intervalMs = Number(options.intervalMs) || 30000;
    /* 立即跑一轮也占 ticking 锁，避免首轮还没完（如正在等 toast 子进程）时又被定时器重入 */
    ticking = true;
    tick().catch(() => {}).finally(() => { ticking = false; });
    timer = setInterval(() => {
      if (ticking) return;
      ticking = true;
      tick().finally(() => { ticking = false; });
    }, intervalMs);
    if (timer && typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function getState() { return state; }

  return { tick, start, stop, getState };
}

module.exports = {
  localDate, localHHMM,
  defaultState, loadState, saveState, pruneNotified,
  defaultFetchWealth, createServiceScheduler
};

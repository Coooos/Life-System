/* service-log.js — 本地服务日志落盘与按天轮转（零依赖）
 *
 * 职责：
 *   - 把 console.log/info/warn/error 的内容写到 <目录>/server-YYYY-MM-DD.log；
 *   - 按本地日期自动跨天切文件，旧日志按保留天数清理；
 *   - 写盘失败不崩服务，也不递归刷日志。
 *
 * 只在 server.js 的命令行启动路径里调用 initServiceLog；被 require 时不要挂 console hook，
 * 以免污染同进程里的其它测试。
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

/* 日志文件名：server-YYYY-MM-DD.log（前缀可换，默认 server） */
const LOG_FILE_RE = (prefix) => new RegExp("^" + prefix + "-\\d{4}-\\d{2}-\\d{2}\\.log$");

function pad2(n) { return String(n).padStart(2, "0"); }

/* 本地日期 YYYY-MM-DD */
function localDate(d) {
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

/* 本地时间 YYYY-MM-DD HH:mm:ss */
function localTimestamp(d) {
  return localDate(d) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
}

/* 日志文件名（导出供单测）：logFileName(date, prefix) */
function logFileName(date, prefix = "server") {
  return prefix + "-" + localDate(date) + ".log";
}

/* 保留天数：合法 1–365；非法（缺省、非整数、越界）一律回落 14 */
function normalizeKeepDays(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 365) return 14;
  return n;
}

/* 把日期往前/后挪 n 天（本地口径，避开 UTC 换算问题） */
function shiftDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

/* 把一条日志参数格式化成文本：
 * - Error 保留 message + 栈（压成单行）；对象转 JSON；多参数用空格拼起来 */
function formatArgs(args) {
  return args.map((a) => {
    if (a === undefined || a === null) return "";
    if (a instanceof Error) {
      const text = a.stack ? a.stack : a.message;
      return String(text).replace(/\r?\n/g, " | ");
    }
    if (typeof a === "object") {
      try { return JSON.stringify(a); } catch (e) { return String(a); }
    }
    return String(a);
  }).join(" ").trim();
}

/* 轮转：删除日期早于 today - (keepDays - 1) 的日志文件。
 * 只动匹配 ^<prefix>-YYYY-MM-DD.log$ 的文件，其它文件一律不碰。
 * 返回被删除的文件名数组。 */
function pruneOldLogs(dir, { keepDays, today, prefix = "server" } = {}) {
  const days = normalizeKeepDays(keepDays);
  const todayDate = today instanceof Date ? today : new Date();
  const cutoffKey = localDate(shiftDays(todayDate, -(days - 1)));
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return []; }
  const re = LOG_FILE_RE(prefix);
  const removed = [];
  for (const name of names) {
    if (!re.test(name)) continue;
    const m = name.match(/^[^-]+-(\d{4}-\d{2}-\d{2})\.log$/);
    if (!m) continue;
    if (m[1] < cutoffKey) {
      try {
        fs.rmSync(path.join(dir, name), { force: true });
        removed.push(name);
      } catch (e) { /* 单个文件删不掉不影响其它 */ }
    }
  }
  return removed;
}

/* 创建一个不挂 console 的日志器（供单测或内嵌调用）。
 * options: { dir, keepDays, now }
 *   now 可选：返回 Date 的函数，测试里用来固定/切换日期。 */
function createLogger(options = {}) {
  const dir = options.dir;
  const days = normalizeKeepDays(options.keepDays);
  const nowFn = typeof options.now === "function" ? options.now : () => new Date();
  if (!dir) throw new Error("createLogger 需要 dir");
  /* 日志目录建不出来（无权限 / 磁盘只读等）只降级为「不落盘」，不能把服务带崩 */
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* 写盘时也会被 write() 的 try/catch 兜住 */ }

  let currentDateKey = null;
  let currentPath = null;
  let closed = false;

  function resolveFile(d) {
    const key = localDate(d);
    if (key !== currentDateKey) {
      currentDateKey = key;
      currentPath = path.join(dir, logFileName(d));
      /* 跨天切文件时顺手清一遍旧日志 */
      try { pruneOldLogs(dir, { keepDays: days, today: d }); } catch (e) { /* 清理失败不影响写日志 */ }
    }
  }

  function write(level, args) {
    if (closed) return;
    try {
      const d = nowFn();
      resolveFile(d);
      const line = "[" + localTimestamp(d) + "] [" + level + "] " + formatArgs(args);
      fs.appendFileSync(currentPath, line + "\n", "utf8");
    } catch (e) {
      /* 写盘失败：静默吞掉，不打 console（避免递归刷屏），也不能让服务崩掉 */
    }
  }

  return {
    log: (...a) => write("info", a),
    info: (...a) => write("info", a),
    warn: (...a) => write("warn", a),
    error: (...a) => write("error", a),
    currentFile: () => currentPath,
    prune: () => pruneOldLogs(dir, { keepDays: days, today: nowFn() }),
    close: () => { closed = true; }
  };
}

/* 挂到 console 上：先落盘，再走原方法保留 stdout/stderr 输出。
 * options: { dir, keepDays, now, mirror }
 * 返回 { currentFile(), prune(), close() }；close 还原 console。 */
function initServiceLog(options = {}) {
  const logger = createLogger(options);
  const originals = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error
  };
  const forward = (orig, args) => { try { orig.apply(console, args); } catch (e) { /* 原方法失败不影响服务 */ } };

  console.log = (...a) => { logger.log(...a); forward(originals.log, a); };
  console.info = (...a) => { logger.info(...a); forward(originals.info, a); };
  console.warn = (...a) => { logger.warn(...a); forward(originals.warn, a); };
  console.error = (...a) => { logger.error(...a); forward(originals.error, a); };

  return {
    currentFile: logger.currentFile,
    prune: logger.prune,
    close() {
      console.log = originals.log;
      console.info = originals.info;
      console.warn = originals.warn;
      console.error = originals.error;
      logger.close();
    }
  };
}

module.exports = {
  logFileName,
  pruneOldLogs,
  createLogger,
  initServiceLog,
  normalizeKeepDays
};

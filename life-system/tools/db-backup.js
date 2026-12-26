"use strict";
/* tools/db-backup.js — 数据库完整性检查 / 在线备份 / 恢复（CLI 与 server.js 共用）
 *
 * WAL 注意事项（node:sqlite + SQLite WAL 模式实测）：
 *  1. 只读连接打开 WAL 头的库时，可能创建 -shm/-wal，关闭后还会残留；
 *     所以 integrity() 一律用可写连接 + busy_timeout，做完 checkpoint 再关。
 *  2. 备份用 node:sqlite 的 backup() 在线备份 API，WAL 下也能拿到一致快照；
 *     裸 fs.copyFileSync 只拷主文件会漏掉 -wal 里已提交的最新数据。
 *  3. 恢复覆盖主文件前必须删掉旧的 -wal/-shm，否则旧 WAL 会回放到恢复后的库；
 *     恢复前给当前库留的 guard 也必须是一致副本（先 checkpoint 再拷主文件）。
 */
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync, backup } = require("node:sqlite");

const BUSY_TIMEOUT_MS = 5000;

function stamp() { return new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14); }

/* Windows 路径转 file: URI（immutable 只读兜底用），中文/& 等字符做编码，盘符冒号保留 */
function fileUri(dbPath) {
  const abs = path.resolve(dbPath).replace(/\\/g, "/");
  const encoded = abs
    .split("/")
    .map((seg) => encodeURIComponent(seg).replace(/%3A/gi, ":"))
    .join("/");
  return abs.startsWith("/") ? "file://" + encoded : "file:///" + encoded;
}

/* 打开一个带 busy_timeout 的可写连接。
 * 常驻服务和脚本同时读写时，等锁 5s 而不是立刻 SQLITE_BUSY。 */
function openWritable(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA busy_timeout = " + BUSY_TIMEOUT_MS);
  return db;
}

/* 把 WAL 合并回主库并截断；有其他连接占着时返回 {busy:1}（不抛），由调用方决定怎么办。
 * 其它错误（如库已损坏）直接抛出，交给调用方区分处理。 */
function checkpointWal(db) {
  return db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
}

/* 检查完整性。正常走可写连接（顺带 checkpoint，关闭后不遗留 -wal/-shm）；
 * 只有在可写连接都打不开时（只读介质 / 权限不足），才退回 immutable 只读 URI，
 * 该模式不创建 -shm/-wal。 */
function integrity(dbPath) {
  let db = null;
  let opened = false;
  try {
    db = openWritable(dbPath);
    opened = true;
    const result = db.prepare("PRAGMA integrity_check").get();
    try { checkpointWal(db); } catch (_) { /* checkpoint 失败不影响完整性结论 */ }
    return result.integrity_check;
  } catch (e) {
    if (opened) throw e;
    let ro = null;
    try {
      ro = new DatabaseSync(fileUri(dbPath) + "?immutable=1", { readOnly: true });
      return ro.prepare("PRAGMA integrity_check").get().integrity_check;
    } finally {
      if (ro) { try { ro.close(); } catch (_) { /* 忽略 */ } }
    }
  } finally {
    if (db) { try { db.close(); } catch (_) { /* 已关 */ } }
  }
}

async function backupDatabase(dbPath, options = {}) {
  const absolute = path.resolve(dbPath);
  if (!fs.existsSync(absolute)) throw new Error("数据库不存在：" + absolute);
  if (integrity(absolute) !== "ok") throw new Error("源数据库完整性检查未通过");
  const keep = Number.isInteger(options.keep) ? options.keep : 5;
  if (keep < 1 || keep > 20) throw new Error("keep 必须是 1–20 的整数");
  const dir = path.dirname(absolute), base = path.basename(absolute);
  /* 备份统一落到 <库目录>/backups/，保持数据目录干净 */
  const bakDir = path.join(dir, "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  let target = path.join(bakDir, base + ".bak-" + stamp()), n = 1;
  while (fs.existsSync(target)) target = path.join(bakDir, base + ".bak-" + stamp() + "-" + n++);
  const db = openWritable(absolute);
  try { await backup(db, target); }
  finally { try { db.close(); } catch (_) { /* 忽略 */ } }
  const files = fs.readdirSync(bakDir).filter((x) => x.startsWith(base + ".bak-")).map((x) => path.join(bakDir, x))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const removed = [];
  for (const old of files.slice(keep)) { fs.rmSync(old, { force: true }); removed.push(old); }
  return { file: target, removed, integrity: integrity(target) };
}

/* 删掉库文件旁边的 -wal/-shm。替换主文件前必须删：
 * 旧 WAL 里的帧属于旧库，留着会被 SQLite 回放到新拷进来的库上。
 * 删不掉（被其他进程占用）时直接抛错中止，不能带着旧 WAL 继续覆盖。 */
function removeSidecars(dbPath) {
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = dbPath + suffix;
    try { fs.rmSync(sidecar, { force: true }); }
    catch (e) {
      throw new Error("无法清理旧的 " + path.basename(sidecar) + "（可能有其他程序正在使用数据库）：" + e.message);
    }
  }
}

/* 给当前目标库留一份一致的 guard 备份。
 * 顺序：开连接 → checkpoint(TRUNCATE) 把 WAL 全部并入主文件 → 关连接 → 拷主文件。
 * 若 checkpoint 报告 busy=1（还有别的连接占着），主文件可能不含最新已提交数据，
 * 这种情况下宁可中止恢复，也不能留一份看似完整实则缺数据的 guard。 */
function createGuard(target, guardPath, copyFile) {
  let cp = null;
  let cpError = null;
  let db = null;
  try {
    db = openWritable(target);
    cp = checkpointWal(db);
  } catch (e) {
    cpError = e;
  } finally {
    if (db) { try { db.close(); } catch (_) { /* 忽略 */ } }
  }
  if (cp && cp.busy === 1) {
    /* 还有别的连接占着：此时主文件可能不含全部已提交 WAL 帧，裸拷 guard 不一致。
     * 直接中止，且不动目标库；让用户关掉其他进程后重试。 */
    throw new Error("目标数据库正被其他连接占用，WAL 无法合并，请关闭其他打开该库的程序后再恢复");
  }
  if (cpError) {
    /* 打不开或 checkpoint 报错（如 WAL 异常/库损坏）：无法保证 WAL 已并入主文件，
     * 但仍尽力把当前主文件原样留作 guard，随后恢复流程继续；
     * 真正的恢复正确性由源备份完整性和恢复后 integrity_check 兜底。 */
    console.error("恢复前 checkpoint 失败，改为直接保留主文件副本：" + cpError.message);
  }
  copyFile(target, guardPath);
}

function restoreDatabase(backupPath, targetPath, options = {}) {
  const source = path.resolve(backupPath), target = path.resolve(targetPath);
  /* 测试可注入 copyFileSync / integrity 来模拟拷贝失败、恢复后校验失败；
   * 生产调用（server.js / CLI）不传，走真实实现。 */
  const copyFile = options.copyFileSync || fs.copyFileSync;
  const checkIntegrity = options.integrity || integrity;

  if (!fs.existsSync(source)) throw new Error("备份不存在：" + source);
  if (checkIntegrity(source) !== "ok") throw new Error("备份完整性检查未通过");
  if (!fs.existsSync(target)) throw new Error("目标数据库不存在：" + target);

  const bakDir = path.join(path.dirname(target), "backups");
  if (!fs.existsSync(bakDir)) fs.mkdirSync(bakDir, { recursive: true });
  let guard = path.join(bakDir, path.basename(target) + ".before-restore-" + stamp());
  let guardN = 1;
  while (fs.existsSync(guard)) {
    guard = path.join(bakDir, path.basename(target) + ".before-restore-" + stamp() + "-" + guardN++);
  }

  /* 1) 先给当前库留一致 guard（checkpoint 后拷主文件） */
  createGuard(target, guard, copyFile);

  try {
    /* 2) 清掉旧 WAL/SHM，再用备份覆盖主文件 */
    removeSidecars(target);
    copyFile(source, target);
    /* 3) 恢复后校验；integrity 连接关闭时会自行 checkpoint，这里再兜底清一次 sidecar */
    if (checkIntegrity(target) !== "ok") throw new Error("恢复后的数据库完整性检查未通过");
    removeSidecars(target);
  } catch (e) {
    /* 4) 任何一步失败：用 guard 把目标还原回去，并同样清理 sidecar。
     *    还原本身再失败也不能吞掉原始错误，把两次错误都报出来。 */
    try {
      removeSidecars(target);
      copyFile(guard, target);
      removeSidecars(target);
    } catch (rb) {
      throw new Error(e.message + "；且自动回滚保护备份失败：" + rb.message);
    }
    throw e;
  }
  return { target, guard, source };
}

module.exports = { integrity, backupDatabase, restoreDatabase, removeSidecars, checkpointWal };

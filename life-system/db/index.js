/* db/index.js — 生活系统数据库层（node:sqlite，零外部依赖）
 *
 * 对外就五个动作：open / all / replace / stats / purge。
 * 生命周期规则集中在本文件，业务代码不直接写 SQL：
 *   - 写入 = upsert，已存在则更新并复活（清 deleted_at）
 *   - 整表替换时「本次没带上的旧行」= 软删，并级联软删它的子表行
 *   - purge() 才做物理删除，交由外键 ON DELETE 级联兜底
 *
 * 依赖：node:sqlite（Node 22.5+，实验特性）、./schema.js
 */
"use strict";
const { DatabaseSync, backup } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");
const { SCHEMA_VERSION, TABLES, COLLECTIONS, CASCADES, COLUMN_UPGRADES, ALL_KEYS } = require("./schema.js");

const DEFAULT_FILE = path.join(__dirname, "life-system.db");

/* 表名 → 集合 key 反查：CASCADES 只存 childTable（物理表名），
 * 级联后要 bump 的是子集合的 rev:<key>，用 COLLECTIONS/ALL_KEYS 反查，
 * 不在 CASCADES 里重复硬编码集合 key（避免 schema.js 与 index.js 两份常量漂移）。 */
const TABLE_TO_KEY = {};
for (const k of ALL_KEYS) TABLE_TO_KEY[COLLECTIONS[k].table] = k;

/* SQLite datetime 格式（UTC，便于字符串比较） */
function now() { return new Date().toISOString().slice(0, 19).replace("T", " "); }

/* 本地日期 YYYY-MM-DD（业务日期口径；诊断里的「今天」用它，避免时区误报） */
function localDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/* 表列名：前端字段经 colMap 转换后的真实列 */
function col(def, frontName) {
  return (def.colMap && def.colMap[frontName]) || frontName;
}

/* nested 值的编解码。
 * 打卡的值是 true / "done" / "miss"，周分的值是数字——早期版本一律 Number() 存，
 * 把 true 存成了 1，读回来 `1 === true` 为 false，导致全部打卡判定失效。
 * 现在统一用 JSON 编码写入，保证类型往返不变。 */
function encodeValue(v) { return JSON.stringify(v); }

function decodeValue(raw, legacyBool) {
  let v = raw;
  if (typeof raw === "string") {
    try { v = JSON.parse(raw); } catch (e) { v = raw; }
  }
  /* 旧库兼容：INTEGER 列里存过的 1 还原为 true（0 分不清是空还是 miss，保持 0） */
  if (legacyBool && v === 1) v = true;
  return v;
}

/* 读回前端时还原类型：SQLite 只有 INTEGER/REAL/TEXT */
function hydrate(def, row) {
  const out = {};
  for (const front of def.cols || []) {
    const c = col(def, front);
    let v = row[c];
    if (v === undefined) continue;
    if ((def.bools || []).includes(front)) v = !!v;
    else if ((def.nums || []).includes(front)) v = v === null ? null : Number(v);
    out[front] = v;
  }
  if (def.kind === "mapScalar") {
    out[def.keyCol] = row[def.keyCol];
    out[def.valueCol] = Number(row[def.valueCol]);
  }
  return out;
}

class LifeDb {
  constructor(file) {
    this.file = file || DEFAULT_FILE;
    this.db = null;
  }

  open() {
    if (this.db) return this;
    const dir = path.dirname(this.file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(this.file);
    /* busy_timeout 必须在最前面：普通读写撞锁时由它等待 5s，而不是立刻 SQLITE_BUSY。 */
    this.db.exec("PRAGMA busy_timeout = 5000");

    /* WAL 是持久属性（写在库文件头），老库第一次被新代码打开也会切到 WAL；
     * :memory: 不支持 WAL，SQLite 会静默保持 memory，不报错。
     * 坑：delete→WAL 的模式切换要拿独占锁，且这个 PRAGMA 撞锁时【不触发 busy_timeout】，
     * 会立刻返回 SQLITE_BUSY（实测 errcode=5，1ms 内失败）。所以这里自己按 200ms 重试，
     * 总等待约 5s，等别的连接（备份脚本/另一个实例的短事务）提交后再切。
     * 已经是 WAL 时该语句是 no-op，不会撞锁。 */
    let journalMode = "delete";
    let walSwitchFailed = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      try {
        journalMode = this.db.prepare("PRAGMA journal_mode = WAL").get().journal_mode;
        walSwitchFailed = null;
        break;
      } catch (e) {
        const locked = e && (e.errcode === 5 || e.errcode === 6 || /locked|busy/i.test(e.message || ""));
        if (!locked || attempt === 24) { walSwitchFailed = e; break; }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
      }
    }
    const walActive = journalMode === "wal";
    if (walSwitchFailed) {
      /* 等了 5s 仍拿不到独占锁：不阻塞启动，先按当前模式（通常是 delete）正常用，
       * 下次进程重启 / 下次 open 重试时再切 WAL；普通读写仍受 busy_timeout 保护。 */
      console.warn("[db] 切换 WAL 失败，本次先沿用当前 journal_mode：" +
        (walSwitchFailed.errstr || walSwitchFailed.message));
    }
    /* WAL 下 NORMAL 足够安全（断电最多丢最后一个事务，不会损坏库），写入更快；
     * delete 模式下不动 synchronous（默认 FULL 更稳）。 */
    if (walActive) this.db.exec("PRAGMA synchronous = NORMAL");
    this.db.exec("PRAGMA foreign_keys = ON");

    try {
      for (const sql of TABLES) this.db.exec(sql);
      this.migrated = this.ensureColumns();
      /* 结构版本：首次写入；新表/列迁移完成后同步当前版本。 */
      const cur = this.db.prepare("SELECT value FROM schema_meta WHERE key='version'").get();
      if (!cur) {
        this.db.prepare("INSERT INTO schema_meta(key, value) VALUES('version', ?)").run(String(SCHEMA_VERSION));
      } else if (Number(cur.value) !== SCHEMA_VERSION) {
        this.db.prepare("UPDATE schema_meta SET value=? WHERE key='version'").run(String(SCHEMA_VERSION));
      }
    } catch (e) {
      /* 初始化中途失败（如建表撞锁超时）不能把半初始化连接留在 this.db：
       * 关掉并置空，让下一次调用从 open() 重新开始，而不是因为 this.db 非空直接复用坏连接。 */
      try { this.db.close(); } catch (_) { /* 忽略 */ }
      this.db = null;
      throw e;
    }
    return this;
  }

  /* 加列迁移：给已存在的旧库补上 TABLES 里新增的列。
   * 建表用 CREATE TABLE IF NOT EXISTS，旧库不会因为改了 TABLES 就多出新列，
   * 插入时直接报 "no such column"。这里按 COLUMN_UPGRADES 检查并 ALTER（幂等）。
   * 返回本次真正补上的列名数组，便于日志与测试断言。 */
  ensureColumns() {
    const done = [];
    for (const table of Object.keys(COLUMN_UPGRADES)) {
      let info;
      try {
        info = this.db.prepare("PRAGMA table_info(" + table + ")").all();
      } catch (e) { continue; }               // 表不存在，跳过
      if (!info.length) continue;
      const have = new Set(info.map((c) => c.name));
      for (const up of COLUMN_UPGRADES[table]) {
        if (have.has(up.col)) continue;
        this.db.exec("ALTER TABLE " + table + " ADD COLUMN " + up.ddl);
        done.push(table + "." + up.col);
      }
    }
    return done;
  }

  /* 幂等：重复 close 不报错。正常关闭前把 WAL 合并回主库并截断，
   * 避免目录里残留 -wal/-shm（备份/拷贝主文件时也能拿到完整数据）。
   * 还有别的连接占着时 checkpoint 可能返回 busy（不抛），关库照常；
   * SQLite 会在最后一个连接关闭时自行 checkpoint 并清理 sidecar。 */
  close() {
    if (!this.db) return;
    const db = this.db;
    this.db = null;
    try { db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); }
    catch (e) { /* 锁占用 / :memory: 等，不阻止关库 */ }
    try { db.close(); } catch (e) { /* 已关闭 */ }
  }

  get version() {
    const r = this.db.prepare("SELECT value FROM schema_meta WHERE key='version'").get();
    return r ? Number(r.value) : 0;
  }

  /* ---------- 并发保护：每个集合一个递增 rev ----------
   * 整表替换是「后写覆盖先写」。前端写入时带上自己读到的 rev（baseRev），
   * 服务端发现 rev 已经变了就拒绝写入并返回当前值，避免多标签页 / 外部写入互相静默覆盖。
   * 只有数据真的变了才 +1（内容没变的重复保存不会误伤其他标签页）。 */
  revision(key) {
    this.open();
    const r = this.db.prepare("SELECT value FROM schema_meta WHERE key=?").get("rev:" + key);
    return r ? Number(r.value) || 0 : 0;
  }

  revisions() {
    this.open();
    const out = {};
    for (const key of ALL_KEYS) out[key] = this.revision(key);
    return out;
  }

  _bumpRevision(key) {
    const next = this.revision(key) + 1;
    this.db.prepare(
      "INSERT INTO schema_meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
    ).run("rev:" + key, String(next));
    return next;
  }

  /* ---------- 读：还原成前端熟悉的 dump 形状 ---------- */
  all() {
    this.open();
    const dump = {};
    for (const key of ALL_KEYS) dump[key] = this.read(key);
    return dump;
  }

  read(key) {
    this.open();
    const def = COLLECTIONS[key];
    if (!def) throw new Error("未知集合：" + key);
    /* settings 是键值表，没有生命周期列，单独走 */
    if (def.kind === "kv") {
      const out = {};
      for (const r of this.db.prepare("SELECT key, value FROM settings").all()) {
        try { out[r.key] = JSON.parse(r.value); }
        catch (e) { out[r.key] = r.value; }
      }
      return out;
    }
    const rows = this.db
      .prepare("SELECT * FROM " + def.table + " WHERE deleted_at IS NULL")
      .all();

    switch (def.kind) {
      case "rows":
        return rows.map((r) => hydrate(def, r));

      case "nested": {
        const out = {};
        for (const r of rows) {
          const o = r[def.outer], i = r[def.inner];
          if (!out[o]) out[o] = {};
          out[o][i] = decodeValue(r[def.valueCol], def.legacyBool);
        }
        return out;
      }

      case "mapList": {
        const out = {};
        for (const r of rows) {
          const k = r[def.keyCol];
          if (!out[k]) out[k] = [];
          out[k].push(hydrate(def, r));
        }
        return out;
      }

      case "mapObj": {
        const out = {};
        for (const r of rows) out[r[def.keyCol]] = hydrate(def, r);
        return out;
      }

      case "mapScalar": {
        const out = {};
        for (const r of rows) out[r[def.keyCol]] = Number(r[def.valueCol]);
        return out;
      }

      default: throw new Error("未支持的集合类型：" + def.kind);
    }
  }

  /* ---------- 写：整表替换 + 生命周期 ---------- */
  /* value 形状必须与 COLLECTIONS[key].kind 一致。
   * 返回 { written, softDeleted, cascaded } */
  replace(key, value, options = {}) {
    this.open();
    const def = COLLECTIONS[key];
    if (!def) throw new Error("未知集合：" + key);
    /* 形状守卫：null/undefined/错误容器不能被 `value || []` 当成「空集合」，
     * 否则 seen 为空会把整表存活行软删（kv 则删光所有键）。显式 [] / {} 仍是合法的清空语义。 */
    if (value === undefined || value === null) throw new Error("value 不能为空");
    if (def.kind === "rows") {
      if (!Array.isArray(value)) throw new Error("集合 " + key + " 的 value 必须是数组");
    } else if (typeof value !== "object" || Array.isArray(value)) {
      throw new Error("集合 " + key + " 的 value 必须是对象");
    }
    const ts = now();

    if (def.kind === "kv") return this._replaceKv(key, value, ts);

    /* 1) 收集本次要写的行，同时记下「存在过的 id/键」用于软删判定 */
    const seen = new Set();
    const writes = [];

    if (def.kind === "rows") {
      for (const item of value || []) {
        if (!item || !item.id) continue;
        seen.add(item.id);
        writes.push({ row: this._rowOf(def, item, {}), conflict: def.conflict || "id" });
      }
    } else if (def.kind === "nested") {
      for (const [o, inner] of Object.entries(value || {})) {
        for (const [i, v] of Object.entries(inner || {})) {
          seen.add(o + " " + i);
          writes.push({
            row: {
              id: o + "@" + i,
              [def.outer]: o,
              [def.inner]: i,
              [def.valueCol]: encodeValue(v)
            },
            conflict: def.outer + ", " + def.inner
          });
        }
      }
    } else if (def.kind === "mapList") {
      for (const [k, list] of Object.entries(value || {})) {
        (list || []).forEach((item, idx) => {
          if (!item || !item.id) return;
          seen.add(item.id);
          writes.push({ row: this._rowOf(def, item, { [def.keyCol]: k, sort_order: idx }), conflict: "id" });
        });
      }
    } else if (def.kind === "mapObj") {
      for (const [k, obj] of Object.entries(value || {})) {
        if (!obj) continue;
        seen.add(k);
        writes.push({ row: this._rowOf(def, obj, { id: k, [def.keyCol]: k }), conflict: def.keyCol });
      }
    } else if (def.kind === "mapScalar") {
      for (const [k, v] of Object.entries(value || {})) {
        seen.add(k);
        writes.push({
          row: { id: k, [def.keyCol]: k, [def.valueCol]: Number(v) || 0 },
          conflict: def.keyCol
        });
      }
    }

    /* 2) upsert：已存在则更新并复活（deleted_at 清空） */
    const oldRows = def.kind === "kv" ? [] : this.db
      .prepare("SELECT * FROM " + def.table + " WHERE deleted_at IS NULL")
      .all();
    const oldByKey = new Map(oldRows.map((row) => [this._recordKey(def, row), row]));
    /* 内容真的变了的行（新增 / 字段不同 / 从软删复活）——rev 与来源元数据都只看它 */
    const changedRecords = writes.filter((w) => {
      const keyOf = this._recordKey(def, w.row);
      const before = oldByKey.get(keyOf);
      if (!before) return true;
      return Object.keys(w.row).some((c) => String(before[c] ?? "") !== String(w.row[c] ?? ""));
    });
    const metadataChanges = options && options.source
      ? changedRecords.map((w) => this._recordKey(def, w.row)) : [];
    /* upsert + 软删缺失行 + 级联 + 来源元数据 + rev 必须在同一个事务里：
     * 旧实现 upsert 先 COMMIT，之后软删/级联/元数据/rev 若失败，会留下「新行已写入、
     * 旧行没软删、rev 没涨」的半成品，且 catch 里无条件 ROLLBACK 会在无事务时二次抛错。 */
    this.db.exec("BEGIN");
    let committed = false;
    try {
      let written = 0;
      for (const w of writes) {
        const cols = Object.keys(w.row);
        const ph = cols.map(() => "?").join(", ");
        const updates = cols
          .filter((c) => c !== "id")
          .map((c) => c + "=excluded." + c)
          .concat(["updated_at=excluded.updated_at", "deleted_at=NULL"]);
        const sql =
          "INSERT INTO " + def.table + " (" + cols.join(", ") + ", created_at, updated_at) " +
          "VALUES (" + ph + ", ?, ?) " +
          "ON CONFLICT(" + w.conflict + ") DO UPDATE SET " + updates.join(", ");
        this.db.prepare(sql).run(...cols.map((c) => this._bind(w.row[c])), ts, ts);
        written++;
      }
      /* 3) 本次没带上的旧行 → 软删（含级联） */
      const del = this._softDeleteMissing(def, seen, ts, options.reason || "replace-missing");
      if (options && options.source) {
        for (const recordKey of metadataChanges) {
          this.setRecordMetadata(key, recordKey, options);
        }
      }
      const changed = changedRecords.length > 0 || del.softDeleted > 0 || del.cascaded > 0;
      const rev = changed ? this._bumpRevision(key) : this.revision(key);
      /* 级联实际动了哪个子集合，就只 bump 那个子集合的 rev；没有子集合变化时绝不 bump，
       * 避免无意义版本抖动（另一标签页靠子集合 rev 检测级联写入）。 */
      const cascadeRevs = this._bumpCascadeRevs(del.cascadeChanges);
      this.db.exec("COMMIT");
      committed = true;
      return {
        written, softDeleted: del.softDeleted, cascaded: del.cascaded, rev, changed,
        ...(Object.keys(cascadeRevs).length ? { cascadeRevs } : {})
      };
    } catch (e) {
      if (!committed) { try { this.db.exec("ROLLBACK"); } catch (_) { /* 事务已不在，忽略 */ } }
      throw e;
    }
  }

  /* 把前端对象映射成表行（未给出的列不写，交给表默认值） */
  _rowOf(def, item, extra) {
    const row = Object.assign({}, extra);
    for (const front of def.cols || []) {
      if (item[front] === undefined) continue;
      row[col(def, front)] = this._bind(item[front]);
    }
    /* mapObj / mapScalar 的键列已在 extra 里；rows 类型必须有 id */
    return row;
  }

  _bind(v) {
    if (typeof v === "boolean") return v ? 1 : 0;
    if (v === undefined || v === null) return null;
    return v;
  }

  _recordKey(def, row) {
    if (def.kind === "nested") return row[def.outer] + " " + row[def.inner];
    if (def.kind === "mapObj" || def.kind === "mapScalar") return row[def.keyCol];
    return row.id;
  }

  _writeAudit(action, collection, recordKey, reason, details) {
    this.db.prepare(
      "INSERT INTO audit_log(action, collection, record_key, reason, details, at) VALUES(?, ?, ?, ?, ?, ?)"
    ).run(action, collection || "", recordKey || "", reason || "unknown", details || "", now());
  }

  setRecordMetadata(collection, recordKey, meta = {}) {
    this.open();
    const source = String(meta.source || "unknown");
    const sourceRef = String(meta.sourceRef || "");
    const importBatchId = String(meta.importBatchId || "");
    const confidence = meta.confidence === null || meta.confidence === undefined || meta.confidence === ""
      ? null : Number(meta.confidence);
    const note = String(meta.note || "");
    const id = collection + "@" + recordKey;
    this.db.prepare(
      "INSERT INTO record_metadata(id, collection, record_key, source, source_ref, import_batch_id, confidence, note, created_at, updated_at) " +
      "VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(collection, record_key) DO UPDATE SET source=excluded.source, source_ref=excluded.source_ref, " +
      "import_batch_id=excluded.import_batch_id, confidence=excluded.confidence, note=excluded.note, updated_at=excluded.updated_at"
    ).run(id, collection, recordKey, source, sourceRef, importBatchId, Number.isFinite(confidence) ? confidence : null, note, now(), now());
    return this.getRecordMetadata(collection, recordKey);
  }

  getRecordMetadata(collection, recordKey) {
    this.open();
    const row = this.db.prepare("SELECT collection, record_key, source, source_ref, import_batch_id, confidence, note, created_at, updated_at FROM record_metadata WHERE collection=? AND record_key=?").get(collection, recordKey);
    if (!row) return null;
    return {
      collection: row.collection, recordKey: row.record_key, source: row.source,
      sourceRef: row.source_ref, importBatchId: row.import_batch_id,
      confidence: row.confidence === null ? null : Number(row.confidence), note: row.note,
      createdAt: row.created_at, updatedAt: row.updated_at
    };
  }

  listRecordMetadata(collection) {
    this.open();
    const rows = collection
      ? this.db.prepare("SELECT collection, record_key, source, source_ref, import_batch_id, confidence, note, created_at, updated_at FROM record_metadata WHERE collection=? ORDER BY record_key").all(collection)
      : this.db.prepare("SELECT collection, record_key, source, source_ref, import_batch_id, confidence, note, created_at, updated_at FROM record_metadata ORDER BY collection, record_key").all();
    return rows.map((row) => ({
      collection: row.collection, recordKey: row.record_key, source: row.source,
      sourceRef: row.source_ref, importBatchId: row.import_batch_id,
      confidence: row.confidence === null ? null : Number(row.confidence), note: row.note,
      createdAt: row.created_at, updatedAt: row.updated_at
    }));
  }

  _replaceKv(key, obj, ts) {
    const tx = this.db.exec.bind(this.db);
    tx("BEGIN");
    try {
      const seen = new Set();
      const before = new Map(this.db.prepare("SELECT key, value FROM settings").all().map((r) => [r.key, r.value]));
      let changed = false;
      for (const [k, v] of Object.entries(obj || {})) {
        seen.add(k);
        const encoded = JSON.stringify(v);
        if (before.get(k) !== encoded) changed = true;
        this.db.prepare(
          "INSERT INTO settings(key, value, updated_at) VALUES(?, ?, ?) " +
          "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
        ).run(k, encoded, ts);
      }
      for (const k of before.keys()) {
        if (!seen.has(k)) { changed = true; this.db.prepare("DELETE FROM settings WHERE key=?").run(k); }
      }
      this.db.exec("COMMIT");
      const rev = changed ? this._bumpRevision(key) : this.revision(key);
      return { written: seen.size, softDeleted: 0, cascaded: 0, rev, changed };
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  /* 软删「本次未出现」的旧行，并级联子表。可传入 parents 精确指定（默认按 seen 差集） */
  _softDeleteMissing(def, seen, ts, reason = "replace-missing") {
    const alive = this.db
      .prepare("SELECT * FROM " + def.table + " WHERE deleted_at IS NULL")
      .all();

    const gone = [];
    for (const r of alive) {
      let key;
      if (def.kind === "rows") key = r.id;
      else if (def.kind === "nested") key = r[def.outer] + " " + r[def.inner];
      else if (def.kind === "mapList") key = r.id;
      else key = r[def.keyCol];
      if (!seen.has(key)) gone.push(r);
    }
    if (!gone.length) return { softDeleted: 0, cascaded: 0, cascadeChanges: {} };

    const ids = gone.map((r) => r.id);
    const ph = ids.map(() => "?").join(", ");
    this.db.prepare(
      "UPDATE " + def.table + " SET deleted_at=?, updated_at=? WHERE id IN (" + ph + ")"
    ).run(ts, ts, ...ids);

    for (const row of gone) this._writeAudit("soft-delete", def.table, this._recordKey(def, row), reason, "整表替换未包含该记录");

    /* 级联：父表行软删时，子表跟着软删；按子集合分别统计 changes，供 rev 联动 */
    const cascade = this._cascade(def.table, ids, ts, false);
    return { softDeleted: gone.length, cascaded: cascade.total, cascadeChanges: cascade.byKey };
  }

  /* 级联软删（restoreMode=false）/ 复活（true）子表行。
   * 返回 { total, byKey }：byKey 只含实际有行被改动（changes>0）的子集合 key。 */
  _cascade(parentTable, ids, ts, restoreMode) {
    const ph = ids.map(() => "?").join(", ");
    const byKey = {};
    let total = 0;
    for (const c of CASCADES) {
      if (c.parentTable !== parentTable) continue;
      const childKey = TABLE_TO_KEY[c.childTable];
      if (!childKey) continue;
      const sql = restoreMode
        ? "UPDATE " + c.childTable + " SET deleted_at=NULL, updated_at=? " +
          "WHERE " + c.fk + " IN (" + ph + ") AND deleted_at IS NOT NULL"
        : "UPDATE " + c.childTable + " SET deleted_at=?, updated_at=? " +
          "WHERE " + c.fk + " IN (" + ph + ") AND deleted_at IS NULL";
      const params = restoreMode ? [ts, ...ids] : [ts, ts, ...ids];
      const changes = this.db.prepare(sql).run(...params).changes;
      if (changes > 0) {
        byKey[childKey] = changes;
        total += changes;
      }
    }
    return { total, byKey };
  }

  /* 只对本次确实发生级联变化的子集合 bump rev，返回 { childKey: 新 rev }。
   * 子集合 rev 不涨会让另一标签页缓存的旧 baseRev 检测不到级联写入，
   * 因此级联软删/复活必须和父集合一样涨版本号；无变化绝不 bump。 */
  _bumpCascadeRevs(cascadeChanges) {
    const out = {};
    for (const [childKey, n] of Object.entries(cascadeChanges || {})) {
      if (n > 0) out[childKey] = this._bumpRevision(childKey);
    }
    return out;
  }

  /* 显式删除某集合的若干 id（软删 + 级联）。供「删除一个习惯」这类单对象操作用。
   * 父行 UPDATE、审计、级联、rev 必须同事务：级联失败时父行不能单独留在已删状态。 */
  softDelete(key, ids, reason = "unknown") {
    this.open();
    const def = COLLECTIONS[key];
    if (!def || !ids || !ids.length) return { softDeleted: 0, cascaded: 0 };
    const ts = now();
    const ph = ids.map(() => "?").join(", ");
    this.db.exec("BEGIN");
    let committed = false;
    try {
      /* 先查出真正命中（存活）的 id：不存在 / 已删的 id 不写审计，避免审计日志被无效 id 刷屏 */
      const matched = this.db.prepare(
        "SELECT id FROM " + def.table + " WHERE id IN (" + ph + ") AND deleted_at IS NULL"
      ).all(...ids).map((r) => r.id);
      const r = this.db.prepare(
        "UPDATE " + def.table + " SET deleted_at=?, updated_at=? WHERE id IN (" + ph + ") AND deleted_at IS NULL"
      ).run(ts, ts, ...ids);
      for (const id of matched) this._writeAudit("soft-delete", def.table, id, reason, "显式删除");
      const cascade = this._cascade(def.table, ids, ts, false);
      if (r.changes || cascade.total) this._bumpRevision(key);
      const cascadeRevs = this._bumpCascadeRevs(cascade.byKey);
      this.db.exec("COMMIT");
      committed = true;
      return {
        softDeleted: r.changes, cascaded: cascade.total,
        ...(Object.keys(cascadeRevs).length ? { cascadeRevs } : {})
      };
    } catch (e) {
      if (!committed) { try { this.db.exec("ROLLBACK"); } catch (_) { /* 事务已不在 */ } }
      throw e;
    }
  }

  /* 复活：把软删的行重新置为有效，并复活它的子表行。同样整体事务。 */
  restore(key, ids, reason = "unknown") {
    this.open();
    const def = COLLECTIONS[key];
    if (!def || !ids || !ids.length) return { restored: 0, cascaded: 0 };
    const ts = now();
    const ph = ids.map(() => "?").join(", ");
    this.db.exec("BEGIN");
    let committed = false;
    try {
      const matched = this.db.prepare(
        "SELECT id FROM " + def.table + " WHERE id IN (" + ph + ") AND deleted_at IS NOT NULL"
      ).all(...ids).map((r) => r.id);
      const r = this.db.prepare(
        "UPDATE " + def.table + " SET deleted_at=NULL, updated_at=? WHERE id IN (" + ph + ") AND deleted_at IS NOT NULL"
      ).run(ts, ...ids);
      for (const id of matched) this._writeAudit("restore", def.table, id, reason, "恢复软删除记录");
      const cascade = this._cascade(def.table, ids, ts, true);
      if (r.changes || cascade.total) this._bumpRevision(key);
      const cascadeRevs = this._bumpCascadeRevs(cascade.byKey);
      this.db.exec("COMMIT");
      committed = true;
      return {
        restored: r.changes, cascaded: cascade.total,
        ...(Object.keys(cascadeRevs).length ? { cascadeRevs } : {})
      };
    } catch (e) {
      if (!committed) { try { this.db.exec("ROLLBACK"); } catch (_) { /* 事务已不在 */ } }
      throw e;
    }
  }

  /* ---------- 生命周期终态：物理清除软删记录 ---------- */
  /* days：只清理软删时间早于 N 天前的；days=0 表示立刻清理全部软删行 */
  purge(days, reason = "unknown") {
    this.open();
    /* db 层也守一道：server 路由已拦 null/布尔/负数/NaN，但直接函数调用（CLI / 脚本 / 测试）
     * 不经 HTTP。旧写法 Number(days || 0) 会把 null / true / NaN / undefined 全变成 0，
     * 而 days=0 表示「立即物理清除全部软删行」，等于一个静默清空全表的后门。 */
    if (typeof days !== "number" || !Number.isFinite(days) || days < 0) {
      throw new TypeError("purge 的 days 必须是 >= 0 的有限数字，收到：" + String(days));
    }
    const cutoff = new Date(Date.now() - days * 864e5)
      .toISOString().slice(0, 19).replace("T", " ");
    const purged = {};
    /* 先子后父，外键 ON DELETE CASCADE 兜底。settings 无生命周期列，跳过 */
    const order = ["redemptions", "point_logs", "habit_logs", "shop_items", "habits"];
    const tables = order
      .concat(ALL_KEYS.filter((k) => COLLECTIONS[k].kind !== "kv").map((k) => COLLECTIONS[k].table))
      .filter((t, i, a) => a.indexOf(t) === i);
    /* 多表 DELETE + 审计必须同事务：旧实现逐表提交，中途某步（DELETE 或审计写入）失败时，
     * 前几张表已物理删除、后几张没删，留下半清理状态且无法回滚。风格与 softDelete/restore/replace 一致。
     * purge 内部只调 _writeAudit（不开事务），调用方 server.js 路由也无外层事务，不存在嵌套 BEGIN。 */
    this.db.exec("BEGIN");
    let committed = false;
    try {
      for (const t of tables) {
        /* <= 而非 <：days=0 时 cutoff 就是当下，同一秒内软删的行也要清掉 */
        const rows = this.db.prepare("SELECT id FROM " + t + " WHERE deleted_at IS NOT NULL AND deleted_at <= ?").all(cutoff);
        const r = this.db.prepare(
          "DELETE FROM " + t + " WHERE deleted_at IS NOT NULL AND deleted_at <= ?"
        ).run(cutoff);
        if (r.changes) {
          purged[t] = r.changes;
          for (const row of rows) this._writeAudit("purge", t, row.id, reason, "物理清理软删除记录");
        }
      }
      this.db.exec("COMMIT");
      committed = true;
      return purged;
    } catch (e) {
      if (!committed) { try { this.db.exec("ROLLBACK"); } catch (_) { /* 事务已不在，忽略 */ } }
      throw e;
    }
  }

  /* ---------- 观测 ---------- */
  stats() {
    this.open();
    const out = { version: this.version, file: this.file, collections: {} };
    for (const key of ALL_KEYS) {
      const def = COLLECTIONS[key];
      const t = def.table;
      if (def.kind === "kv") {
        out.collections[key] = { alive: this.db.prepare("SELECT COUNT(*) AS n FROM " + t).get().n, deleted: 0 };
        continue;
      }
      const alive = this.db.prepare("SELECT COUNT(*) AS n FROM " + t + " WHERE deleted_at IS NULL").get().n;
      const dead = this.db.prepare("SELECT COUNT(*) AS n FROM " + t + " WHERE deleted_at IS NOT NULL").get().n;
      out.collections[key] = { alive, deleted: dead };
    }
    return out;
  }

  integrityCheck() {
    this.open();
    return this.db.prepare("PRAGMA integrity_check").get().integrity_check;
  }

  async backupTo(targetPath) {
    this.open();
    if (fs.existsSync(targetPath)) throw new Error("备份文件已存在：" + targetPath);
    /* 在线备份 API：WAL 下也能拿到包含已提交 WAL 帧的一致快照，
     * 不能用 fs.copyFileSync 只拷主文件（会漏掉 -wal 里的最新写入）。 */
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await backup(this.db, targetPath);
    return targetPath;
  }

  /* 业务层只读诊断：不修复、不写入，便于导入前后核对数据质量。 */
  diagnose(asOf = new Date()) {
    this.open();
    const errors = [];
    const warnings = [];
    const error = (code, message, details) => errors.push({ code, message, details: details || null });
    const warn = (code, message, details) => warnings.push({ code, message, details: details || null });
    /* 「今天」按本地日期算：打卡 / 流水这些业务日期都是本地日期，
     * 用 UTC 会在东八区凌晨把刚记的东西误报成「未来日期」。 */
    const today = asOf instanceof Date ? localDate(asOf) : String(asOf).slice(0, 10);
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    /* 严格日期校验：Date.parse 会把 2026-02-30 顺延成 3 月 2 日，这里按年月日回读一遍，溢出即非法 */
    const badDate = (value) => {
      if (!dateRe.test(value)) return true;
      const [y, m, d] = value.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d;
    };
    /* 通用日期检查：空值只提醒（老数据可能本来就没填），格式错是错误，未来日期是提醒。
     * optional=true 的列（ injuries.ended_date = 还没恢复）为空是正常状态，不提醒。 */
    const checkDate = (table, column, row, optional) => {
      const value = row[column];
      if (value === null || value === undefined || value === "") {
        if (!optional) warn("missing-date", table + " 缺少日期", row.id || null);
        return;
      }
      if (badDate(value)) error("invalid-date", table + " 日期格式非法", value);
      else if (value > today) warn("future-date", "未来日期：" + table + " 晚于当前日期", value);
    };

    for (const row of this.db.prepare("SELECT id, name FROM habits WHERE deleted_at IS NULL").all()) {
      if (!String(row.name || "").trim()) error("empty-habit-name", "习惯名称为空", row.id);
    }
    for (const row of this.db.prepare("SELECT id, habit_id, ymd FROM habit_logs WHERE deleted_at IS NULL").all()) {
      if (badDate(row.ymd)) error("invalid-date", "打卡日期格式非法", row.ymd);
      else if (row.ymd > today) warn("future-date", "未来日期：打卡记录晚于当前日期", row.ymd);
      const parent = this.db.prepare("SELECT deleted_at FROM habits WHERE id=?").get(row.habit_id);
      if (!parent) error("orphan-log", "打卡引用不存在的习惯", row.habit_id);
      else if (parent.deleted_at) warn("deleted-habit-log", "打卡记录属于已删除习惯", row.habit_id);
    }
    /* 周期任务完成记录：日期 + 孤儿（任务被删 / 不存在） */
    for (const row of this.db.prepare("SELECT id, task_id, ymd FROM task_logs WHERE deleted_at IS NULL").all()) {
      if (badDate(row.ymd)) error("invalid-date", "周期任务日期格式非法", row.ymd);
      else if (row.ymd > today) warn("future-date", "未来日期：周期任务记录晚于当前日期", row.ymd);
      const parent = this.db.prepare("SELECT deleted_at FROM tasks WHERE id=?").get(row.task_id);
      if (!parent) error("orphan-task-log", "周期任务记录引用不存在的任务", row.task_id);
      else if (parent.deleted_at) warn("deleted-task-log", "周期任务记录属于已删除任务", row.task_id);
    }
    for (const row of this.db.prepare("SELECT ym FROM month_summaries WHERE deleted_at IS NULL").all()) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.ym)) error("invalid-month", "月总结月份格式非法", row.ym);
    }
    for (const table of ["fun_events", "transactions"]) {
      for (const row of this.db.prepare("SELECT id, date FROM " + table + " WHERE deleted_at IS NULL").all()) {
        if (badDate(row.date)) error("invalid-date", table + " 日期格式非法", row.date);
        else if (row.date > today) warn("future-date", "未来日期：" + table + " 晚于当前日期", row.date);
      }
    }
    for (const row of this.db.prepare("SELECT id, amount FROM transactions WHERE deleted_at IS NULL").all()) {
      if (!(Number(row.amount) > 0)) warn("invalid-amount", "收支金额不是正数", row.id);
    }
    /* 健康四集合：日期格式 / 未来日期 / 同日重复 */
    for (const [table, columns] of [
      ["body_metrics", [["date", false]]],
      ["workouts", [["date", false]]],
      ["body_checks", [["date", false]]],
      ["injuries", [["started_date", false], ["ended_date", true]]]
    ]) {
      for (const row of this.db.prepare("SELECT * FROM " + table + " WHERE deleted_at IS NULL").all()) {
        for (const [column, optional] of columns) checkDate(table, column, row, optional);
      }
    }
    for (const row of this.db.prepare("SELECT date, COUNT(*) AS n FROM body_metrics WHERE deleted_at IS NULL GROUP BY date HAVING n > 1").all()) {
      warn("duplicate-body-metric", "同一天有多条体重体围记录", row.date);
    }
    /* 兑换记录与积分流水 / 商品的关联 */
    for (const row of this.db.prepare("SELECT id, item_id, point_log_id FROM redemptions WHERE deleted_at IS NULL").all()) {
      if (row.point_log_id) {
        const log = this.db.prepare("SELECT deleted_at FROM point_logs WHERE id=?").get(row.point_log_id);
        if (!log) warn("orphan-redemption-log", "兑换记录关联的积分流水不存在", row.id);
        else if (log.deleted_at) warn("deleted-redemption-log", "兑换记录关联的积分流水已删除", row.id);
      }
      if (row.item_id) {
        const item = this.db.prepare("SELECT id FROM shop_items WHERE id=?").get(row.item_id);
        if (!item) warn("orphan-redemption-item", "兑换记录关联的商品不存在", row.id);
      }
    }
    const integrity = this.integrityCheck();
    if (integrity !== "ok") error("sqlite-integrity", "SQLite 完整性检查未通过", integrity);
    return { checkedAt: new Date().toISOString(), today, integrity, errors, warnings };
  }

  /* ---------- 首次迁移：把 localStorage 旧数据灌进来 ---------- */
  /* onlyIfEmpty=true 时，只填充「当前为空」的集合，绝不覆盖已有数据 */
  importDump(dump, onlyIfEmpty, options = {}) {
    this.open();
    const report = {};
    for (const key of ALL_KEYS) {
      if (dump[key] === undefined) continue;
      if (onlyIfEmpty) {
        const def = COLLECTIONS[key];
        const t = def.table;
        /* 只数存活行：集合里只剩软删墓碑时，对用户而言仍是「空集合」。
         * 旧实现 COUNT(*) 把墓碑算进去，会在「用户删光后从 localStorage 迁移」时误判非空而跳过，
         * 旧数据灌不进来。settings 是 kv 表、没有 deleted_at 列，按全表计数。 */
        const n = def.kind === "kv"
          ? this.db.prepare("SELECT COUNT(*) AS n FROM " + t).get().n
          : this.db.prepare("SELECT COUNT(*) AS n FROM " + t + " WHERE deleted_at IS NULL").get().n;
        if (n > 0) { report[key] = "skipped"; continue; }
      }
      /* 单个集合失败（例如子表引用了不存在的父行）不中断整体导入 */
      try { report[key] = this.replace(key, dump[key], options); }
      catch (e) { report[key] = { error: e.message }; }
    }
    return report;
  }
}

module.exports = { LifeDb, DEFAULT_FILE, now, hydrate, col };

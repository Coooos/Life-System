/* store.js — 生活系统存储层（数据库为主，localStorage 为镜像 / 降级）
 *
 * 两种模式：
 *   db    —— 经本地服务（http:）读写 db/life-system.db，对象是关系表行，有生命周期
 *   local —— file:// 直接打开，或服务不可用时，退回 localStorage（行为与 v3 之前一致）
 *
 * 对外 API 保持不变（load/save/uid/exportAll/importAll/downloadJSON/migrateFromV1），
 * load 仍是同步的：boot() 先把数据灌进内存镜像，之后所有读都走镜像。
 * save 是「写镜像 + 排隊写库」，400ms 合并，切后台 / 关页面前强制 flush。
 *
 * 依赖：rules-config.js 的 RULES
 */
(function (global) {
  "use strict";
  const R = global.RULES;

  const KEYS = R.KEYS;
  const KEY_LIST = Object.keys(KEYS);

  /* 内存镜像：boot 之后一切读写的真相来源 */
  const cache = {};
  /* 模式：db / local */
  let mode = "local";
  let booted = false;
  /* 待写库的集合 */
  const dirty = new Set();
  let flushTimer = null;
  const FLUSH_DELAY = 400;

  function log(m) { if (global.Logger) global.Logger.debug("[store] " + m); }
  function warn(m) { if (global.Logger) global.Logger.warn("[store] " + m); }

  const defaults = {
    habits: [],
    habitLogs: {},
    goals: {},
    yearGoals: [],
    weekScores: {},
    weekSummaries: {},
    monthSummaries: {},
    funEvents: [],
    transactions: [],
    pointLogs: [],
    shopItems: [],
    redemptions: [],
    anniversaries: [],
    budgets: {},
    settings: {
      weekDims: R.WEEK_DIMS.slice(),
      outCats: R.OUT_CATS.slice(),
      inCats: R.IN_CATS.slice(),
      weights: Object.assign({}, R.WEIGHTS),
      theme: "light",
      /* 用户主动删除的默认商品 id：记在这本账上，mergeDefaultItems 会跳过它们，
       * 否则「删掉的奶茶」每次刷新都会被自动补齐回来。「恢复默认奖励」清空此数组。 */
      shopRetired: []
    }
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  /* settings 结构合并：无论数据来自 localStorage 还是数据库，缺的字段一律补默认值 */
  function mergeSettings(v) {
    const s = v && typeof v === "object" ? v : {};
    return Object.assign(clone(defaults.settings), s, {
      weekDims: Array.isArray(s.weekDims) && s.weekDims.length ? s.weekDims : defaults.settings.weekDims,
      outCats: Array.isArray(s.outCats) && s.outCats.length ? s.outCats : defaults.settings.outCats,
      inCats: Array.isArray(s.inCats) && s.inCats.length ? s.inCats : defaults.settings.inCats,
      weights: Object.assign({}, defaults.settings.weights, s.weights || {}),
      theme: s.theme === "dark" ? "dark" : "light",
      /* 空数组是合法状态（用户没删过商品），不能像 outCats 那样「空了就回默认」 */
      shopRetired: Array.isArray(s.shopRetired) ? s.shopRetired.filter((x) => typeof x === "string") : []
    });
  }

  /* 从 localStorage 读一个集合（带损坏回退） */
  function readLocal(key) {
    try {
      const raw = global.localStorage.getItem(KEYS[key]);
      if (!raw) return clone(defaults[key]);
      return JSON.parse(raw);
    } catch (e) {
      warn("读取失败，回退默认值: " + key + " " + e.message);
      return clone(defaults[key]);
    }
  }

  /* 镜像优先，未 boot 过则直接读 localStorage（保证 node 侧与旧调用路径可用） */
  function load(key) {
    let v = cache[key] !== undefined ? clone(cache[key]) : readLocal(key);
    if (key === "settings") v = mergeSettings(v);
    if (cache[key] === undefined) cache[key] = clone(v);
    return v;
  }

  /* 写镜像 + 写 localStorage 镜像 + 排隊写库 */
  function save(key, value) {
    cache[key] = clone(value);
    try { global.localStorage.setItem(KEYS[key], JSON.stringify(value)); }
    catch (e) { warn("localStorage 写入失败: " + key + " " + e.message); }
    if (mode === "db") markDirty(key);
  }

  function markDirty(key) {
    dirty.add(key);
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, FLUSH_DELAY);
  }

  /* 把脏集合推到服务端。返回 Promise<boolean> */
  function flush() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (mode !== "db" || !dirty.size) return Promise.resolve(true);
    const jobs = [...dirty].map((k) =>
      fetch("/api/db/" + k, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: cache[k] === undefined ? null : cache[k] }),
        keepalive: true
      })
        .then((r) => { if (!r.ok) throw new Error(k + " " + r.status); dirty.delete(k); return true; })
        .catch((e) => { warn("写库失败: " + e.message); return false; })
    );
    dirty.clear();
    return Promise.all(jobs).then((rs) => rs.every(Boolean));
  }

  function hasLocalData() {
    try { return KEY_LIST.some((k) => global.localStorage.getItem(KEYS[k]) !== null); }
    catch (e) { return false; }
  }

  /* 首次接上数据库时，把 localStorage 里的旧数据灌进库（只填空集合，绝不覆盖） */
  /* 迁移必须从 localStorage 直接读（readLocal），不能用 load()——
     load() 读的是内存镜像，此时镜像已被 /api/db/all 覆盖成数据库的数据，
     拿它去「导入」等于用数据库自己覆盖自己，localStorage 的历史数据永远进不了库。 */
  function migrateLocalToDb() {
    if (!hasLocalData()) return Promise.resolve(null);
    const dump = {};
    KEY_LIST.forEach((k) => (dump[k] = readLocal(k)));
    return fetch("/api/db/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dump, onlyIfEmpty: true })
    })
      .then((r) => r.json())
      .then((d) => { log("历史数据已入库: " + JSON.stringify(d.report || {})); return d; })
      .catch((e) => { warn("历史数据入库失败: " + e.message); return null; });
  }

  /* 一次性修复：早期版本把打卡值 true/"miss" 存成了 1/0，界面上全部判定为未打卡。
     现在 db 层已保真，但库里已有的坏数据要修一次——localStorage 镜像里存的是正确值，
     用它整表覆盖写回即可。只执行一次（用 ls_repairedValueTypes 打标记）。 */
  const REPAIR_FLAG = "ls_repairedValueTypes";
  function repairLegacyLogValues() {
    if (mode !== "db") return Promise.resolve(null);
    let flag = null;
    try { flag = global.localStorage.getItem(REPAIR_FLAG); } catch (e) { /* ignore */ }
    if (flag) return Promise.resolve(null);
    const local = readLocal("habitLogs");
    const n = Object.keys(local || {}).length;
    if (!n) {
      try { global.localStorage.setItem(REPAIR_FLAG, new Date().toISOString()); } catch (e) { /* ignore */ }
      return Promise.resolve(null);
    }
    log("修复历史打卡值类型，习惯数 " + n);
    return fetch("/api/db/habitLogs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: local })
    })
      .then((r) => r.json())
      .then((d) => {
        if (d && d.ok) {
          cache.habitLogs = clone(local);
          try { global.localStorage.setItem(REPAIR_FLAG, new Date().toISOString()); } catch (e) { /* ignore */ }
          log("打卡值修复完成: " + JSON.stringify({ written: d.written, softDeleted: d.softDeleted }));
        } else warn("打卡值修复失败: " + ((d && d.msg) || "unknown"));
        return d;
      })
      .catch((e) => { warn("打卡值修复失败: " + e.message); return null; });
  }

  function installFlushHooks() {
    if (typeof global.addEventListener !== "function") return;
    global.addEventListener("beforeunload", () => { flush(); });
    global.addEventListener("visibilitychange", () => {
      if (global.document && global.document.visibilityState === "hidden") flush();
    });
    /* 兜底：每 10 秒扫一次，防止 debounce 被异常打断导致丢写 */
    setInterval(() => { if (dirty.size) flush(); }, 10000);
  }

  /* 启动：决定模式、灌镜像、迁移历史数据。返回 Promise<"db"|"local"> */
  function boot() {
    if (booted) return Promise.resolve(mode);
    booted = true;
    KEY_LIST.forEach((k) => { if (cache[k] === undefined) cache[k] = readLocal(k); });
    const online = typeof global.location !== "undefined" && global.location.protocol === "http:";
    if (!online || typeof global.fetch !== "function") {
      mode = "local";
      log("file:// 模式，数据走 localStorage");
      return Promise.resolve(mode);
    }
    return fetch("/api/db/all")
      .then((r) => r.json())
      .then((d) => {
        if (!d || !d.ok) throw new Error((d && d.msg) || "数据库不可用");
        KEY_LIST.forEach((k) => { if (d.data[k] !== undefined) cache[k] = d.data[k]; });
        mode = "db";
        log("数据库模式已就绪");
        return migrateLocalToDb().then(repairLegacyLogValues);
      })
      .catch((e) => {
        warn("数据库连接失败，降级到 localStorage: " + e.message);
        mode = "local";
        return null;
      })
      .then(() => { installFlushHooks(); return mode; });
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* 导出全部用户数据（下载 JSON 文件） */
  function exportAll() {
    const dump = { exportedAt: new Date().toISOString(), app: "life-system", version: R.VERSION };
    Object.keys(KEYS).forEach((k) => (dump[k] = load(k)));
    return dump;
  }

  /* 轻量 schema 校验：拒绝明显损坏的导入数据（返回 { ok, errors }） */
  function validateDump(dump) {
    const errors = [];
    const expect = (cond, msg) => { if (!cond) errors.push(msg); };
    expect(dump && typeof dump === "object", "数据必须是对象");
    if (!dump || typeof dump !== "object") return { ok: false, errors };
    expect(Array.isArray(dump.habits), "habits 必须是数组");
    if (Array.isArray(dump.habits)) {
      dump.habits.forEach((h, i) => {
        if (!h || typeof h !== "object" || typeof h.id !== "string" || typeof h.name !== "string")
          errors.push("habits[" + i + "] 缺少 id/name");
      });
    }
    // yearGoals 为新增键：老备份可能没有该字段，存在才校验
    if (dump.yearGoals !== undefined && !Array.isArray(dump.yearGoals)) errors.push("yearGoals 必须是数组");
    if (Array.isArray(dump.yearGoals)) {
      dump.yearGoals.forEach((g, i) => {
        if (!g || typeof g !== "object" || typeof g.id !== "string" || typeof g.text !== "string")
          errors.push("yearGoals[" + i + "] 缺少 id/text");
      });
    }
    ["habitLogs", "goals", "weekScores", "weekSummaries", "monthSummaries", "budgets", "settings"].forEach((k) => {
      if (dump[k] !== undefined && (typeof dump[k] !== "object" || dump[k] === null || Array.isArray(dump[k])))
        errors.push(k + " 必须是对象（不能是数组）");
    });
    ["funEvents", "transactions", "pointLogs", "redemptions", "shopItems", "anniversaries"].forEach((k) => {
      if (dump[k] !== undefined && !Array.isArray(dump[k])) errors.push(k + " 必须是数组");
    });
    if (Array.isArray(dump.anniversaries)) {
      dump.anniversaries.forEach((a, i) => {
        if (!a || typeof a !== "object" || typeof a.id !== "string" || typeof a.name !== "string")
          errors.push("anniversaries[" + i + "] 缺少 id/name");
        else if (["birthday", "anniversary", "once"].indexOf(a.type) < 0)
          errors.push("anniversaries[" + i + "] type 非法");
      });
    }
    if (Array.isArray(dump.pointLogs)) {
      dump.pointLogs.forEach((l, i) => {
        if (!l || typeof l !== "object" || typeof l.source !== "string" || typeof l.points !== "number")
          errors.push("pointLogs[" + i + "] 缺少 source/points");
      });
    }
    if (Array.isArray(dump.shopItems)) {
      dump.shopItems.forEach((it, i) => {
        if (!it || typeof it !== "object" || typeof it.name !== "string" || typeof it.cost !== "number")
          errors.push("shopItems[" + i + "] 缺少 name/cost");
      });
    }
    if (Array.isArray(dump.transactions)) {
      dump.transactions.forEach((t, i) => {
        if (!t || typeof t !== "object") errors.push("transactions[" + i + "] 不是对象");
        else {
          if (typeof t.date !== "string") errors.push("transactions[" + i + "] 缺少日期 date");
          if (t.type !== "in" && t.type !== "out") errors.push("transactions[" + i + "] type 必须是 in/out");
          if (typeof t.amount !== "number") errors.push("transactions[" + i + "] amount 必须是数字");
        }
      });
    }
    return { ok: errors.length === 0, errors };
  }

  /* 导入：覆盖全部，先做 schema 校验再写入（镜像 + localStorage + 写库） */
  function importAll(dump) {
    const v = validateDump(dump);
    if (!v.ok) {
      if (global.Logger) global.Logger.error("Store.importAll 校验失败:", v.errors.join("；"));
      throw new Error("文件格式不对：" + v.errors.slice(0, 3).join("；"));
    }
    Object.keys(KEYS).forEach((k) => {
      if (dump[k] !== undefined) save(k, dump[k]);
    });
    if (global.Logger) global.Logger.info("Store.importAll 完成，版本:", dump.version || "?");
    flush();
    return true;
  }

  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* 旧网页版（lifeSystem_v1）迁移：键名已对齐，直接按字段映射 */
  function migrateFromV1() {
    const raw = global.localStorage.getItem(R.LEGACY_KEY);
    if (!raw) return { ok: false, msg: "未找到旧版数据（localStorage: lifeSystem_v1）" };
    let legacy;
    try { legacy = JSON.parse(raw); } catch (e) { return { ok: false, msg: "旧版数据解析失败" }; }
    const map = {
      habits: "habits", habitLogs: "habitLogs", goals: "goals",
      weekScores: "weekScores", weekSummaries: "weekSummaries",
      monthSummaries: "monthSummaries", funEvents: "funEvents",
      transactions: "transactions", budgets: "budgets"
    };
    Object.keys(map).forEach((k) => {
      if (legacy[k] !== undefined) save(k, legacy[k]);
    });
    if (legacy.settings) {
      const s = load("settings");
      if (Array.isArray(legacy.settings.weekDims) && legacy.settings.weekDims.length)
        s.weekDims = legacy.settings.weekDims;
      if (Array.isArray(legacy.settings.outCats) && legacy.settings.outCats.length)
        s.outCats = legacy.settings.outCats;
      if (Array.isArray(legacy.settings.inCats) && legacy.settings.inCats.length)
        s.inCats = legacy.settings.inCats;
      if (legacy.settings.weights) s.weights = Object.assign({}, s.weights, legacy.settings.weights);
      s.migratedFromV1 = true;
      s.migratedAt = new Date().toISOString();
      save("settings", s);
    }
    return { ok: true, msg: "旧版数据已迁移" };
  }

  global.Store = {
    load, save, uid, exportAll, importAll, downloadJSON, migrateFromV1, defaults,
    boot, flush,
    /* 当前存储模式：db（SQLite）/ local（localStorage 降级） */
    mode: () => mode,
    /* 立即把所有集合写回数据库（设置页「同步到数据库」可用） */
    flushAll: () => { KEY_LIST.forEach((k) => dirty.add(k)); return flush(); }
  };
})(window);

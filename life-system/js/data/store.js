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

  /* 任务字段校验统一来自 domain/tasks.js（UI 表单 · store.validateDump · MCP 三层同一来源）。
   * 浏览器里 tasks.js 在 store.js 之后加载，validateDump 只在导入时运行，那时 global.Tasks 已就绪；
   * node 测试 / server 里懒 require 兜底。 */
  let tasksDomainCached = null;
  function tasksDomain() {
    if (global.Tasks && typeof global.Tasks.taskFieldErrors === "function") return global.Tasks;
    if (tasksDomainCached) return tasksDomainCached;
    if (typeof require === "function") {
      try { tasksDomainCached = require("../domain/tasks.js"); } catch (e) { tasksDomainCached = null; }
    }
    return tasksDomainCached;
  }

  const KEYS = R.KEYS;
  const KEY_LIST = Object.keys(KEYS);

  /* 内存镜像：boot 之后一切读写的真相来源 */
  const cache = {};
  /* 模式：db / local */
  let mode = "local";
  let booted = false;
  /* 待写库的集合 */
  const dirty = new Set();
  const versions = new Map();
  const inFlight = new Map();
  const failures = new Map();
  const attempts = new Map();
  const dirtyMeta = new Map();
  const saveStateListeners = new Set();
  /* 每个集合的服务端版本号（rev）：写入时带上，版本对不上就说明别的页面改过，拒绝覆盖 */
  const revs = {};
  /* 被服务端判定为「已过期」并已同步成最新值的集合，UI 据此刷新 */
  const staleKeys = new Set();
  let channel = null;
  let flushTimer = null;
  let retryTimer = null;
  const FLUSH_DELAY = 400;
  /* local 模式跨标签同步：storage 事件驱动（db 模式由 BroadcastChannel 负责，不重复） */
  const externalListeners = new Set();
  let localSyncTimer = null;
  const localSyncPending = new Set();
  /* Chrome 对 keepalive 请求有 64KB/请求 的配额，超了直接 Failed to fetch（不是排队、不会自动拆包）。
   * pointLogs / habitLogs / transactions 都是整表替换，用久了必然越过这条线；
   * 所以按体积决定：小请求带 keepalive（切页/关页时还能写出去），大请求退回普通请求。
   * 留 4KB 余量给请求头，别卡在 65536 这个整数上。 */
  const KEEPALIVE_LIMIT = 60000;

  /* keepalive 的 64KB 配额按请求体的 UTF-8 字节数算，不是 JS 字符串的 UTF-16 码元数。
   * 中文一个字在 payload.length 里只算 1，在 UTF-8 里占 3 字节；直接用 .length 会把
   * 2 万汉字（约 6 万字节）误判成小请求，带上 keepalive 后被浏览器直接 Failed to fetch，
   * 而重试仍按同一错误判断继续带 keepalive，整集合一直写不出去。 */
  function utf8Bytes(s) {
    try {
      if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).length;
    } catch (e) { /* 老环境没有 TextEncoder 时退回码元长度（偏保守，可能少带 keepalive，不影响正确性） */ }
    return s.length;
  }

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
    actions: [],
    tasks: [],
    taskLists: [{ id: "default", name: "我的任务", sortOrder: 0, archived: false }],
    taskLogs: {},
    funEvents: [],
    transactions: [],
      financeSummaries: {},
    financeReviews: {},
    pointLogs: [],
    shopItems: [],
    redemptions: [],
    anniversaries: [],
    bodyMetrics: [],
    workouts: [],
    bodyChecks: [],
    injuries: [],
bodyReports: [],
    nutritionLogs: [],
    budgets: {},
    settings: {
      weekDims: R.WEEK_DIMS.slice(),
      outCats: R.OUT_CATS.slice(),
      inCats: R.IN_CATS.slice(),
      weights: Object.assign({}, R.WEIGHTS),
      theme: "light",
      /* 健康页的用户参数：身高（算 BMI）、目标体重、复检周期、营养阶段与手改目标 */
      health: {
        heightCm: 0, weightGoal: 0,
        nutrition: {
          phase: "cut",
          profile: Object.assign({}, (R.HEALTH && R.HEALTH.NUTRITION && R.HEALTH.NUTRITION.DEFAULT_PROFILE) || { age: 23, sex: "male", activity: 1.55 }),
          targets: {}
        }
      },
      /* 用户主动删除的默认商品 id：记在这本账上，mergeDefaultItems 会跳过它们，
       * 否则「删掉的奶茶」每次刷新都会被自动补齐回来。「恢复默认奖励」清空此数组。 */
      shopRetired: []
    }
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  /* settings 结构合并：无论数据来自 localStorage 还是数据库，缺的字段一律补默认值 */
  function mergeSettings(v) {
    const s = v && typeof v === "object" ? v : {};
    const defHealth = defaults.settings.health;
    const sh = s.health && typeof s.health === "object" ? s.health : {};
    const sn = sh.nutrition && typeof sh.nutrition === "object" ? sh.nutrition : {};
    /* 营养参数也是嵌套对象：老用户只存过 {weightGoal} 或只存过 phase，
     * 缺的 profile / targets 必须补默认，否则读回来 undefined 会炸引擎 */
    const nutrition = {
      phase: sn.phase || defHealth.nutrition.phase,
      profile: Object.assign({}, defHealth.nutrition.profile, sn.profile || {}),
      targets: (sn.targets && typeof sn.targets === "object") ? sn.targets : {}
    };
    return Object.assign(clone(defaults.settings), s, {
      weekDims: Array.isArray(s.weekDims) && s.weekDims.length ? s.weekDims : defaults.settings.weekDims,
      outCats: Array.isArray(s.outCats) && s.outCats.length ? s.outCats : defaults.settings.outCats,
      inCats: Array.isArray(s.inCats) && s.inCats.length ? s.inCats : defaults.settings.inCats,
      weights: Object.assign({}, defaults.settings.weights, s.weights || {}),
      theme: s.theme === "dark" || s.theme === "graphite" ? s.theme : "light",
      /* 健康参数是嵌套对象，必须单独合并，否则老用户存过的 {weightGoal} 会把 heightCm 挤掉 */
      health: Object.assign({}, defHealth, sh, { nutrition }),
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
  function save(key, value, metadata) {
    cache[key] = clone(value);
    try { global.localStorage.setItem(KEYS[key], JSON.stringify(value)); }
    catch (e) { warn("localStorage 写入失败: " + key + " " + e.message); }
    if (mode === "db" && KEYS[key]) {
      dirtyMeta.set(key, Object.assign({ source: "manual" }, metadata || {}));
      markDirty(key);
    }
  }

  function markDirty(key) {
    versions.set(key, (versions.get(key) || 0) + 1);
    dirty.add(key);
    failures.delete(key);
    attempts.delete(key);
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, FLUSH_DELAY);
    emitSaveState();
  }

  function saveState() {
    const pending = dirty.size > 0 || inFlight.size > 0;
    const failed = failures.size > 0;
    return {
      mode,
      state: mode !== "db" ? "local" : failed ? "failed" : pending ? "saving" : "saved",
      pending: dirty.size,
      failed: Array.from(failures, ([key, message]) => ({ key, message })),
      stale: Array.from(staleKeys)
    };
  }

  /* 读响应体：测试里的 mock 响应没有 json()，一律当 null 处理 */
  function readJson(r) {
    if (!r || typeof r.json !== "function") return Promise.resolve(null);
    return r.json().catch(() => null);
  }

  /* 服务端拒绝了一次过期写入：用服务端当前值覆盖镜像，丢弃本地脏版本 */
  function applyStale(key, body) {
    if (body && typeof body.rev === "number") revs[key] = body.rev;
    if (body && body.value !== undefined && body.value !== null) {
      cache[key] = clone(body.value);
      try { global.localStorage.setItem(KEYS[key], JSON.stringify(body.value)); }
      catch (e) { warn("localStorage 写入失败: " + key + " " + e.message); }
    }
    dirty.delete(key);
    dirtyMeta.delete(key);
    failures.delete(key);
    attempts.delete(key);
    staleKeys.add(key);
    warn("集合已被其他页面修改，已同步为最新内容: " + key);
  }

  /* 主动从服务端拉某个集合（跨标签页广播 / 页面切回前台时用） */
  function refetchKey(key) {
    if (mode !== "db" || dirty.has(key) || inFlight.has(key)) return Promise.resolve(null);
    return fetch("/api/db/" + key)
      .then((r) => r.json())
      .then((d) => {
        if (!d || !d.ok) return null;
        if (dirty.has(key) || inFlight.has(key)) return null;
        cache[key] = d.value;
        if (typeof d.rev === "number") revs[key] = d.rev;
        try { global.localStorage.setItem(KEYS[key], JSON.stringify(d.value)); }
        catch (e) { warn("localStorage 写入失败: " + key + " " + e.message); }
        staleKeys.add(key);
        emitSaveState();
        return d.value;
      })
      .catch((e) => { warn("拉取集合失败: " + key + " " + e.message); return null; });
  }

  function fetchRevs() {
    if (mode !== "db") return Promise.resolve(null);
    return fetch("/api/db/revs").then((r) => r.json()).then((d) => (d && d.ok ? d.revs : null)).catch(() => null);
  }

  /* 只拉版本号变了的集合（不整包重拉），返回变化的集合名 */
  function syncRevs() {
    if (mode !== "db" || dirty.size || inFlight.size) return Promise.resolve([]);
    return fetchRevs().then((server) => {
      if (!server) return [];
      const changed = KEY_LIST.filter((k) => typeof server[k] === "number" && server[k] !== revs[k] && !dirty.has(k));
      if (!changed.length) return [];
      return Promise.all(changed.map(refetchKey)).then(() => changed);
    });
  }

  /* 同浏览器的其他标签页写完后广播一下，这边立刻同步（不等切回前台） */
  function installChannel() {
    if (typeof global.document === "undefined" || typeof global.BroadcastChannel !== "function") return;
    try {
      channel = new global.BroadcastChannel("life-system-sync");
      channel.onmessage = (e) => {
        const key = e && e.data && e.data.key;
        if (key && mode === "db") refetchKey(key);
      };
    } catch (e) { channel = null; }
  }

  function broadcast(key) {
    if (!channel) return;
    try { channel.postMessage({ key, rev: revs[key] }); } catch (e) { /* 通道已关闭 */ }
  }

  /* ---- local 模式跨标签同步 ----
   * 浏览器规范：storage 事件只在「其它」标签触发，本标签 save() 不会自激，天然无循环。
   * 150ms 防抖合并同一批事件；handler 内再按 mode==="local" 兜底（db 模式走 installChannel）。 */
  function localKeyToLogical() {
    const map = {};
    KEY_LIST.forEach((k) => { map[KEYS[k]] = k; });
    return map;
  }
  function emitExternalChange(keys) {
    externalListeners.forEach((fn) => { try { fn(keys); } catch (e) { warn("外部变更监听器异常: " + e.message); } });
  }
  function scheduleLocalSync(logicalKey) {
    if (mode !== "local") return;
    localSyncPending.add(logicalKey);
    if (localSyncTimer) clearTimeout(localSyncTimer);
    localSyncTimer = setTimeout(() => {
      localSyncTimer = null;
      const keys = Array.from(localSyncPending);
      localSyncPending.clear();
      const changed = [];
      keys.forEach((k) => {
        if (mode !== "local") return;
        try {
          let fresh = readLocal(k);
          if (k === "settings") fresh = mergeSettings(fresh);
          /* 深比较兜底：值没变就不通知 UI，避免无谓整表重载 */
          if (JSON.stringify(cache[k]) !== JSON.stringify(fresh)) {
            cache[k] = fresh;
            changed.push(k);
          }
        } catch (e) { warn("跨标签同步读取失败: " + k + " " + e.message); }
      });
      if (changed.length) emitExternalChange(changed);
    }, 150);
  }
  function onLocalStorageEvent(e) {
    if (mode !== "local" || !e || !e.key) return;
    const logical = localKeyToLogical()[e.key];
    if (logical) scheduleLocalSync(logical);
  }
  function installLocalStorageSync() {
    /* node 测试环境无 localStorage / addEventListener，直接跳过 */
    if (typeof global.addEventListener !== "function" || typeof global.localStorage === "undefined") return;
    global.addEventListener("storage", onLocalStorageEvent);
  }
  function onExternalChange(listener) {
    if (typeof listener !== "function") return () => {};
    externalListeners.add(listener);
    return () => externalListeners.delete(listener);
  }

  function consumeStale() {
    if (!staleKeys.size) return [];
    const keys = Array.from(staleKeys);
    staleKeys.clear();
    return keys;
  }

  function setMode(next) {
    mode = next;
    emitSaveState();
  }

  function emitSaveState() {
    const state = saveState();
    saveStateListeners.forEach((listener) => {
      try { listener(state); } catch (e) { warn("保存状态监听器异常: " + e.message); }
    });
  }

  function scheduleRetry(key) {
    if (retryTimer) return;
    const count = attempts.get(key) || 1;
    const delay = Math.min(1500 * Math.pow(2, count - 1), 30000);
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, delay);
  }

  /* 同一集合串行写入，旧请求结束后再提交期间积累的最新版本。 */
  function writeKey(key) {
    if (inFlight.has(key)) return inFlight.get(key);
    if (!dirty.has(key)) return Promise.resolve(true);
    const version = versions.get(key) || 0;
    const value = clone(cache[key] === undefined ? null : cache[key]);
    const metadata = dirtyMeta.get(key) || { source: "manual" };
    /* baseRev：自己读到的版本号。服务端发现已经变了就返回 409，绝不静默覆盖别人的修改 */
    const payload = JSON.stringify(Object.assign({ value }, metadata, typeof revs[key] === "number" ? { baseRev: revs[key] } : {}));
    const keepalive = utf8Bytes(payload) < KEEPALIVE_LIMIT;
    const request = Promise.resolve().then(() => fetch("/api/db/" + key, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive
      }))
      .then((r) => readJson(r).then((body) => ({ status: r.status, ok: r.ok, body })))
      .then((res) => {
        if (res.status === 409 || (res.body && res.body.code === "stale")) { applyStale(key, res.body); return; }
        if (!res.ok) throw new Error(key + " " + res.status);
        if (res.body && typeof res.body.rev === "number") revs[key] = res.body.rev;
        if ((versions.get(key) || 0) === version) dirty.delete(key);
        if ((versions.get(key) || 0) === version) dirtyMeta.delete(key);
        failures.delete(key);
        attempts.delete(key);
        broadcast(key);
      })
      .catch((e) => {
        /* 旧版本失败时仍继续发送新版本；只有最新版本失败才进入退避重试。 */
        if ((versions.get(key) || 0) === version) {
          failures.set(key, e.message);
          attempts.set(key, (attempts.get(key) || 0) + 1);
          warn("写库失败: " + e.message);
          scheduleRetry(key);
        }
      })
      .then(() => {
        inFlight.delete(key);
        emitSaveState();
        if (dirty.has(key) && !failures.has(key)) {
          if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
          return writeKey(key);
        }
        return !dirty.has(key);
      });
    inFlight.set(key, request);
    emitSaveState();
    return request;
  }

  /* 把脏集合推到服务端。返回 Promise<boolean> */
  function flush() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (mode !== "db" || !dirty.size) { emitSaveState(); return Promise.resolve(true); }
    return Promise.all(Array.from(dirty, writeKey)).then((rs) => rs.every(Boolean));
  }

  function retrySave() {
    failures.clear();
    emitSaveState();
    return flush();
  }

  function onSaveStateChange(listener) {
    if (typeof listener !== "function") return () => {};
    saveStateListeners.add(listener);
    listener(saveState());
    return () => saveStateListeners.delete(listener);
  }

  function hasLocalData() {
    try { return KEY_LIST.some((k) => global.localStorage.getItem(KEYS[k]) !== null); }
    catch (e) { return false; }
  }

  /* 首次接上数据库时，把 localStorage 里的旧数据灌进库（只填空集合，绝不覆盖） */
  /* 迁移必须从 localStorage 直接读（readLocal），不能用 load()——
     load() 读的是内存镜像，此时镜像已被 /api/db/all 覆盖成数据库的数据，
     拿它去「导入」等于用数据库自己覆盖自己，localStorage 的历史数据永远进不了库。 */
  /* 迁移只应发生一次：db 模式下 Store.save 也会持续写 localStorage 镜像，
     若每次启动都全量 POST /api/db/import，会产生无谓的大请求与服务端整表校验。
     ls_db_migrated_v1 打标：成功（含服务端 onlyIfEmpty 跳过）后不再跑；网络失败不打标，下次重试。 */
  const MIGRATE_FLAG = "ls_db_migrated_v1";
  function migrateLocalToDb() {
    let done = false;
    try { done = global.localStorage.getItem(MIGRATE_FLAG) === "1"; } catch (e) { done = false; }
    if (done) return Promise.resolve(null);
    if (!hasLocalData()) {
      /* 没有旧 localStorage 数据：db 模式已就绪，直接标记，避免后续启动空跑 /api/db/import */
      try { global.localStorage.setItem(MIGRATE_FLAG, "1"); } catch (e) { /* 隐私模式忽略 */ }
      return Promise.resolve(null);
    }
    const dump = {};
    KEY_LIST.forEach((k) => (dump[k] = readLocal(k)));
    return fetch("/api/db/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dump, onlyIfEmpty: true, source: "migration" })
    })
      .then((r) => r.json().then((d) => ({ status: r.status, d })))
      .then(({ status, d }) => {
        const report = (d && d.report) || {};
        /* 失败集合双保险识别：新服务端给 failed:[{key,error}]；旧服务端只有 report[key]={error} */
        const reportFailed = Object.keys(report).filter((k) => report[k] && typeof report[k] === "object" && typeof report[k].error === "string");
        const failedKeys = Array.from(new Set([].concat(
          Array.isArray(d && d.failed) ? d.failed.map((f) => f && f.key).filter(Boolean) : [],
          reportFailed
        )));
        if (d && d.ok && status >= 200 && status < 300 && failedKeys.length === 0) {
          log("历史数据已入库: " + JSON.stringify(report));
          try { global.localStorage.setItem(MIGRATE_FLAG, "1"); } catch (e) { /* 忽略 */ }
        } else {
          /* 部分集合失败 / HTTP 500 / ok:false 时绝不打标：旧逻辑无条件 setItem，
           * 失败集合会被永久跳过，且只有 Logger.debug 一条日志，用户无感知。
           * 不打标 → 下次启动重新走 onlyIfEmpty 迁移（已成功的集合会被跳过，不会重复写）。 */
          warn("历史数据入库未完全成功，本次不打迁移标记，下次启动重试: " +
            (failedKeys.length ? "失败集合=" + failedKeys.join(",") : ((d && d.msg) || ("HTTP " + status))));
        }
        return d;
      })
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
      body: JSON.stringify({ value: local, source: "repair" })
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
      if (!global.document) return;
      if (global.document.visibilityState === "hidden") flush();
      /* 切回前台：别的标签页 / MCP 可能已经改过库，比对版本号只拉变化的集合 */
      else syncRevs();
    });
    /* 兜底：每 10 秒扫一次，防止 debounce 被异常打断导致丢写 */
    setInterval(() => { if (dirty.size) flush(); }, 10000);
  }

  /* 启动：决定模式、灌镜像、迁移历史数据。返回 Promise<"db"|"local"> */
  function boot() {
    if (booted) return Promise.resolve(mode);
    booted = true;
    /* 先装 storage 监听；是否真正生效由 onLocalStorageEvent 内 mode==="local" 决定 */
    installLocalStorageSync();
    KEY_LIST.forEach((k) => { if (cache[k] === undefined) cache[k] = readLocal(k); });
    const online = typeof global.location !== "undefined" && global.location.protocol === "http:";
    if (!online || typeof global.fetch !== "function") {
      setMode("local");
      log("file:// 模式，数据走 localStorage");
      return Promise.resolve(mode);
    }
    return fetch("/api/db/all")
      .then((r) => r.json())
      .then((d) => {
        if (!d || !d.ok) throw new Error((d && d.msg) || "数据库不可用");
        KEY_LIST.forEach((k) => { if (d.data[k] !== undefined) cache[k] = d.data[k]; });
        if (d.revs) KEY_LIST.forEach((k) => { if (typeof d.revs[k] === "number") revs[k] = d.revs[k]; });
        setMode("db");
        log("数据库模式已就绪");
        return migrateLocalToDb().then(repairLegacyLogValues);
      })
      .catch((e) => {
        warn("数据库连接失败，降级到 localStorage: " + e.message);
        setMode("local");
        return null;
      })
      .then(() => {
        installFlushHooks();
        installChannel();
        /* 迁移 / 修复可能刚写过库，版本号以服务端为准 */
        return fetchRevs().then((server) => {
          if (server) KEY_LIST.forEach((k) => { if (typeof server[k] === "number") revs[k] = server[k]; });
          return mode;
        });
      });
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* 导出全部用户数据（下载 JSON 文件）。schemaVersion 记录导出时的数据库结构版本，导入端据此判断是否要迁移 */
  function exportAll() {
    const dump = {
      exportedAt: new Date().toISOString(),
      app: "life-system",
      version: R.VERSION,
      schemaVersion: R.SCHEMA_VERSION || null
    };
    Object.keys(KEYS).forEach((k) => (dump[k] = load(k)));
    return dump;
  }

  /* 导入校验用的本地 YYYY-MM-DD 合法性判断（与 domain/tasks.js 同口径，不引依赖） */
  function isValidYmd(s) {
    if (typeof s !== "string") return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1970 || mo < 1 || mo > 12 || d < 1) return false;
    return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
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
    ["habitLogs", "taskLogs", "goals", "weekScores", "weekSummaries", "monthSummaries", "financeSummaries", "financeReviews", "budgets", "settings"].forEach((k) => {
      if (dump[k] !== undefined && (typeof dump[k] !== "object" || dump[k] === null || Array.isArray(dump[k])))
        errors.push(k + " 必须是对象（不能是数组）");
    });
    /* taskLogs 嵌套集合：taskId → 日期键 → 值；值只允许 true / "done" / "skip" / "moved:YYYY-MM-DD" */
    if (dump.taskLogs && typeof dump.taskLogs === "object" && !Array.isArray(dump.taskLogs)) {
      Object.keys(dump.taskLogs).forEach((taskId) => {
        const bucket = dump.taskLogs[taskId];
        if (!bucket || typeof bucket !== "object" || Array.isArray(bucket)) {
          errors.push("taskLogs." + taskId + " 必须是对象");
          return;
        }
        Object.keys(bucket).forEach((date) => {
          if (!isValidYmd(date)) { errors.push("taskLogs." + taskId + " 日期键非法：" + date); return; }
          const v = bucket[date];
          const okVal = v === true || v === "done" || v === "skip" ||
            (typeof v === "string" && /^moved:/.test(v) && isValidYmd(v.slice("moved:".length)));
          if (!okVal) errors.push("taskLogs." + taskId + "." + date + " 值非法");
        });
      });
    }
    /* habitLogs 嵌套集合：habitId → 日期键 → 值；值只允许 true / "done" / "miss"（兼容旧版 1/0）。
     * 旧实现只校验了 taskLogs，habitLogs 传成字符串/数组会被服务端 nested 分支按字符拆成脏行。 */
    if (dump.habitLogs && typeof dump.habitLogs === "object" && !Array.isArray(dump.habitLogs)) {
      Object.keys(dump.habitLogs).forEach((habitId) => {
        const bucket = dump.habitLogs[habitId];
        if (!bucket || typeof bucket !== "object" || Array.isArray(bucket)) {
          errors.push("habitLogs." + habitId + " 必须是对象");
          return;
        }
        Object.keys(bucket).forEach((date) => {
          if (!isValidYmd(date)) { errors.push("habitLogs." + habitId + " 日期键非法：" + date); return; }
          const v = bucket[date];
          /* 0 是旧版遗留值（db 层刻意保留 0，分不清空与 miss），导入时放行 */
          const okVal = v === true || v === 1 || v === 0 || v === "done" || v === "miss";
          if (!okVal) errors.push("habitLogs." + habitId + "." + date + " 值非法");
        });
      });
    }
["actions", "tasks", "taskLists", "funEvents", "transactions", "pointLogs", "redemptions", "shopItems", "anniversaries", "bodyMetrics", "workouts", "bodyChecks", "injuries", "bodyReports", "nutritionLogs"].forEach((k) => {
      if (dump[k] !== undefined && !Array.isArray(dump[k])) errors.push(k + " 必须是数组");
    });
    /* 健康集合：元素必须是带 id 的对象，日期字段必须是字符串（否则写库会变成脏数据） */
    const HEALTH_DATE_FIELDS = { bodyMetrics: ["date"], workouts: ["date"], bodyChecks: ["date"], injuries: ["startedDate", "endedDate"], bodyReports: ["date"], nutritionLogs: ["date"] };
    Object.keys(HEALTH_DATE_FIELDS).forEach((k) => {
      if (!Array.isArray(dump[k])) return;
      dump[k].forEach((item, i) => {
        if (!item || typeof item !== "object") { errors.push(k + "[" + i + "] 不是对象"); return; }
        if (typeof item.id !== "string") errors.push(k + "[" + i + "] 缺少 id");
        HEALTH_DATE_FIELDS[k].forEach((field) => {
          if (item[field] !== undefined && item[field] !== null && typeof item[field] !== "string")
            errors.push(k + "[" + i + "] 的 " + field + " 必须是字符串");
        });
        if (k === "bodyReports" && item.content !== undefined && typeof item.content !== "string")
          errors.push("bodyReports[" + i + "] 的 content 必须是字符串");
      });
    });
    if (Array.isArray(dump.actions)) {
      dump.actions.forEach((a, i) => {
        if (!a || typeof a !== "object" || typeof a.id !== "string" || typeof a.title !== "string") {
          errors.push("actions[" + i + "] 缺少 id/title");
        } else if (["inbox", "next", "done", "archived"].indexOf(a.status || "next") < 0) {
          errors.push("actions[" + i + "] status 非法");
        }
      });
    }
    if (Array.isArray(dump.tasks)) dump.tasks.forEach((t, i) => {
      if (!t || typeof t !== "object" || typeof t.id !== "string" || typeof t.title !== "string") {
        errors.push("tasks[" + i + "] 缺少 id/title");
        return;
      }
      /* status / schedType / schedN / active / dueDate / endDate 统一走 domain/tasks.js，
       * 与 UI 表单、MCP 写入口共用同一套规则（旧备份缺 schedType/schedN 按单次 / 缺省 N 兼容）。 */
      const TasksApi = tasksDomain();
      const fieldErrors = (TasksApi && typeof TasksApi.taskFieldErrors === "function")
        ? TasksApi.taskFieldErrors(t)
        : [];
      fieldErrors.forEach((e) => errors.push("tasks[" + i + "] " + e.message));
    });
    if (Array.isArray(dump.taskLists)) dump.taskLists.forEach((l, i) => {
      if (!l || typeof l !== "object" || typeof l.id !== "string" || typeof l.name !== "string") errors.push("taskLists[" + i + "] 缺少 id/name");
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
      if (dump[k] !== undefined) save(k, dump[k], { source: "backup" });
    });
    if (global.Logger) global.Logger.info("Store.importAll 完成，版本:", dump.version || "?");
    flush();
    return true;
  }

  function previewImport(dump) {
    const v = validateDump(dump);
    if (!v.ok) return { ok: false, errors: v.errors, counts: {} };
    const counts = {};
    Object.keys(KEYS).forEach((key) => {
      const value = dump[key];
      counts[key] = Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 0;
    });
    /* 备份里没有的集合导入时保持原样（不清空），UI 要把这一点说清楚 */
    const missing = Object.keys(KEYS).filter((key) => dump[key] === undefined);
    return {
      ok: true, errors: [], counts, missing,
      exportedAt: dump.exportedAt || null, version: dump.version || null, schemaVersion: dump.schemaVersion || null
    };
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

  async function migrateActionsToTasks(taskApi) {
    const api = taskApi || global.Tasks;
    if (!api || typeof api.migrateActions !== "function") throw new Error("任务迁移模块不可用");
    const settings = load("settings");
    if (settings.actionsMigratedToTasks) return true;
    const lists = load("taskLists");
    const defaultList = { id: "default", name: "我的任务", sortOrder: 0, archived: false };
    const nextLists = lists.some(l => l.id === "default") ? lists : [defaultList].concat(lists);
    const tasks = api.migrateActions(load("actions"), load("tasks"), "default");
    save("taskLists", nextLists, { source: "migration" });
    save("tasks", tasks, { source: "migration" });
    if (!(await flush())) throw new Error("任务数据保存失败，可重试迁移");
    save("settings", Object.assign({}, settings, { actionsMigratedToTasks: true }), { source: "migration" });
    if (!(await flush())) throw new Error("迁移标记保存失败，可安全重试");
    return true;
  }

  global.Store = {
    load, save, uid, exportAll, importAll, previewImport, downloadJSON, migrateFromV1, migrateActionsToTasks, defaults,
    boot, flush,
    getSaveState: saveState, retrySave, onSaveStateChange,
    /* local 模式跨标签 storage 变更订阅（db 模式用 consumeStale / BroadcastChannel） */
    onExternalChange,
    /* 并发保护：被服务端判定过期的集合（UI 据此刷新并提示）、主动比对服务端版本号 */
    consumeStale, syncRevs,
    /* 当前存储模式：db（SQLite）/ local（localStorage 降级） */
    mode: () => mode,
    /* 立即把所有集合写回数据库（设置页「同步到数据库」可用） */
    flushAll: () => { KEY_LIST.forEach((k) => markDirty(k)); return flush(); }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("data.store", ["core.rules"], global.Store);
})(window);

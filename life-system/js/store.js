/* store.js — 生活系统存储层（localStorage 统一读写 + 导出/导入 + 旧版迁移）
 * 依赖：rules-config.js 的 RULES
 */
(function (global) {
  "use strict";
  const R = global.RULES;

  const KEYS = R.KEYS;

  const defaults = {
    habits: [],
    habitLogs: {},
    goals: {},
    weekScores: {},
    weekSummaries: {},
    monthSummaries: {},
    funEvents: [],
    transactions: [],
    budgets: {},
    settings: {
      weekDims: R.WEEK_DIMS.slice(),
      outCats: R.OUT_CATS.slice(),
      inCats: R.IN_CATS.slice(),
      weights: Object.assign({}, R.WEIGHTS)
    }
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function load(key) {
    try {
      const raw = global.localStorage.getItem(KEYS[key]);
      if (!raw) return clone(defaults[key]);
      const v = JSON.parse(raw);
      if (key === "settings") {
        // 结构合并：新增字段给默认值
        return Object.assign(clone(defaults.settings), v, {
          weekDims: Array.isArray(v.weekDims) && v.weekDims.length ? v.weekDims : defaults.settings.weekDims,
          outCats: Array.isArray(v.outCats) && v.outCats.length ? v.outCats : defaults.settings.outCats,
          inCats: Array.isArray(v.inCats) && v.inCats.length ? v.inCats : defaults.settings.inCats,
          weights: Object.assign({}, defaults.settings.weights, v.weights || {})
        });
      }
      return v;
    } catch (e) {
      if (global.Logger) global.Logger.warn("Store.load 解析失败，回退默认值:", key, e.message);
      return clone(defaults[key]);
    }
  }

  function save(key, value) {
    global.localStorage.setItem(KEYS[key], JSON.stringify(value));
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* 导出全部用户数据（下载 JSON 文件） */
  function exportAll() {
    const dump = { exportedAt: new Date().toISOString(), app: "life-system", version: R.VERSION };
    Object.keys(KEYS).forEach((k) => (dump[k] = load(k)));
    return dump;
  }

  /* 导入：覆盖全部，字段校验至少含 habits 数组 */
  function importAll(dump) {
    if (!dump || typeof dump !== "object" || !Array.isArray(dump.habits)) {
      if (global.Logger) global.Logger.error("Store.importAll 失败：缺少 habits 字段");
      throw new Error("文件格式不对：缺少 habits");
    }
    Object.keys(KEYS).forEach((k) => {
      if (dump[k] !== undefined) global.localStorage.setItem(KEYS[k], JSON.stringify(dump[k]));
    });
    if (global.Logger) global.Logger.info("Store.importAll 完成，版本:", dump.version || "?");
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

  global.Store = { load, save, uid, exportAll, importAll, downloadJSON, migrateFromV1, defaults };
})(window);

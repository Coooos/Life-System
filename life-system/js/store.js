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
    yearGoals: [],
    weekScores: {},
    weekSummaries: {},
    monthSummaries: {},
    funEvents: [],
    transactions: [],
    pointLogs: [],
    shopItems: [],
    redemptions: [],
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
    ["funEvents", "transactions", "pointLogs", "redemptions", "shopItems"].forEach((k) => {
      if (dump[k] !== undefined && !Array.isArray(dump[k])) errors.push(k + " 必须是数组");
    });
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

  /* 导入：覆盖全部，先做 schema 校验再写入 */
  function importAll(dump) {
    const v = validateDump(dump);
    if (!v.ok) {
      if (global.Logger) global.Logger.error("Store.importAll 校验失败:", v.errors.join("；"));
      throw new Error("文件格式不对：" + v.errors.slice(0, 3).join("；"));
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

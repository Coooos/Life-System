/* localStorage 存储层 — 统一读写、备份导出/导入、seed 导入
 * keys: wd_settings / wd_positions / wd_trades / wd_scores / wd_meta / wd_manual
 */
(function (global) {
  "use strict";
  const KEYS = {
    settings: "wd_settings",
    positions: "wd_positions",
    trades: "wd_trades",
    scores: "wd_scores",
    meta: "wd_meta",
    manual: "wd_manual"
  };
  const defaults = {
    settings: {
      baseB: 500,            // 纳指月基础金额 B
      chinextBaseB: 500,     // 创业板指月基础金额 C
      dividendETF: "512890", // 红利低波ETF 默认标的
      dividendRoll: 10000,   // 红利滚动仓总额（建议金额基数）
      tradeFunds: null,      // 交易仓可用资金（含持仓+现金，四象限判断基数）
      targetCapital: null,   // 目标总仓位¥（设置后按纳指50%/创红50%分配额度）
      env: "yellow",
      dripPlan: { enabled: false, target: "纳指100", daily: null }, // 每日定投计划：启用后每天自动记一笔定投流水
      filter: { lt500: true, dingtou: true, qdii: true }
    },
    positions: [],
    trades: [],
    scores: [],
    meta: { positionsUpdatedAt: null, backupExportedAt: null, seedLoaded: false },
    manual: {}
  };

  const ARRAY_KEYS = ["positions", "trades", "scores"];
  const OBJECT_KEYS = ["settings", "meta", "manual"];
  function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }

  function load(key) {
    try {
      const raw = global.localStorage.getItem(KEYS[key]);
      if (!raw) return JSON.parse(JSON.stringify(defaults[key]));
      const v = JSON.parse(raw);
      // settings 结构合并（新增字段给默认值）
      if (key === "settings") {
        const base = JSON.parse(JSON.stringify(defaults.settings));
        if (!isPlainObject(v)) return base; // 脏数据（数组/字符串）不合并，直接回默认
        /* 顶层浅合并；filter / dripPlan 两个嵌套对象逐键深合并默认：
         *  - v.dripPlan=null（旧脏数据 / 导入）不能用 null 覆盖默认对象，否则模板读 .enabled 崩；
         *  - v.dripPlan 只给部分字段（如 {enabled:true}）时补齐 target/daily，不整体替换默认。
         *  非对象值（null/数组/字符串）一律回退该子对象默认。UI 层 wealth-panel.data() 另有防御，
         *  这里是根因读入口兜底（体检第二轮线索2）。 */
        const merged = Object.assign({}, base, v);
        merged.filter = Object.assign({}, defaults.settings.filter, isPlainObject(v.filter) ? v.filter : {});
        merged.dripPlan = Object.assign({}, defaults.settings.dripPlan, isPlainObject(v.dripPlan) ? v.dripPlan : {});
        return merged;
      }
      // 数组集合：存储里若是对象/字符串等脏类型，回退空数组，避免 UI 调 .filter/.forEach 崩溃；
      // 元素级再过滤掉 null/字符串/数字等非对象记录（importAll 只校验顶层数组类型，
      // 导入 [null] 这类脏元素后，UI 取 p.code 仍会崩），只保留普通对象记录。
      if (ARRAY_KEYS.indexOf(key) >= 0) {
        if (!Array.isArray(v)) return JSON.parse(JSON.stringify(defaults[key]));
        return v.filter((x) => isPlainObject(x));
      }
      if (OBJECT_KEYS.indexOf(key) >= 0) return isPlainObject(v) ? v : JSON.parse(JSON.stringify(defaults[key]));
      return v;
    } catch (e) {
      return JSON.parse(JSON.stringify(defaults[key]));
    }
  }
  function save(key, value) {
    global.localStorage.setItem(KEYS[key], JSON.stringify(value));
    if (key === "positions") {
      const meta = load("meta");
      meta.positionsUpdatedAt = new Date().toISOString().slice(0, 10);
      global.localStorage.setItem(KEYS.meta, JSON.stringify(meta));
    }
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* 导出全部用户数据 */
  function exportAll() {
    const dump = { exportedAt: new Date().toISOString(), version: 1 };
    Object.keys(KEYS).forEach((k) => (dump[k] = load(k)));
    return dump;
  }
  /* 导入（先全量校验类型，通过后再写，避免写一半留下脏数据；至少含 positions 数组） */
  function importAll(dump) {
    if (!dump || typeof dump !== "object" || Array.isArray(dump)) throw new Error("文件格式不对：根节点必须是对象");
    if (!Array.isArray(dump.positions)) throw new Error("文件格式不对：缺少 positions 数组");
    ARRAY_KEYS.forEach((k) => {
      if (dump[k] !== undefined && !Array.isArray(dump[k])) throw new Error("文件格式不对：" + k + " 必须是数组");
    });
    OBJECT_KEYS.forEach((k) => {
      if (dump[k] !== undefined && !isPlainObject(dump[k])) throw new Error("文件格式不对：" + k + " 必须是对象");
    });
    Object.keys(KEYS).forEach((k) => { if (dump[k] !== undefined) global.localStorage.setItem(KEYS[k], JSON.stringify(dump[k])); });
    return true;
  }
  /* seed 导入（追加持仓，不覆盖已有） */
  function loadSeed(seed) {
    const pos = load("positions");
    seed.positions.forEach((p) => pos.push(Object.assign({ id: uid() }, p)));
    const trades = load("trades");
    seed.trades.forEach((t) => trades.push(Object.assign({ id: uid() }, t)));
    save("positions", pos);
    save("trades", trades);
    const meta = load("meta");
    meta.seedLoaded = true;
    if (seed.snapshotDate) meta.seedDate = seed.snapshotDate;
    global.localStorage.setItem(KEYS.meta, JSON.stringify(meta));
    return pos.length;
  }
  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  /* 导出持仓配置（给 fetch_data.py 抓净值用，保存为 wd-export.json 放程序目录） */
  function exportPositionsConfig() {
    const pos = load("positions");
    return { exportedAt: new Date().toISOString(), positions: pos.map((p) => ({ code: p.code || "", name: p.name, sector: p.sector, book: p.book })) };
  }

  const api = { load, save, uid, exportAll, importAll, loadSeed, downloadJSON, exportPositionsConfig, defaults };
  global.WDStore = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("data.wealth.store", [], api);
})(window);

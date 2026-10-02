/* db/schema.js — 生活系统数据库结构定义（唯一结构来源）
 *
 * 三条约定：
 * 1. 每张实体表都有 created_at / updated_at / deleted_at —— 生命周期由字段表达，不做物理删除。
 * 2. 父子关系用外键表达，父级删除时级联子级（habit → habit_logs；shop_item → redemptions）。
 * 3. 结构版本写进 schema_meta，改动 SCHEMA_VERSION 即触发迁移检查。
 *
 * 依赖：无（纯字符串常量，node 与测试共用）
 */
"use strict";

const SCHEMA_VERSION = 2;

/* 生命周期字段：所有实体表共用的列定义片段 */
const LIFECYCLE = `
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
`;

/* 建表语句。顺序 = 依赖顺序（父表在前） */
const TABLES = [
  /* ---------- 习惯与打卡 ---------- */
  `CREATE TABLE IF NOT EXISTS habits (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    group_name TEXT NOT NULL DEFAULT '健康',
    active INTEGER NOT NULL DEFAULT 1,
    archived INTEGER NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,
  /* 一条打卡 = 某个习惯在某天的值。同一习惯同一天唯一。
   * 值域是 true / "done" / "miss"（engine.isDoneVal / isMissVal 严格相等判定），
   * 所以必须存 TEXT 保真——早期版本用 INTEGER 存成 1/0，会让所有打卡判定失效。 */
  `CREATE TABLE IF NOT EXISTS habit_logs (
    id TEXT PRIMARY KEY,
    habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    ymd TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '0',
    ${LIFECYCLE},
    UNIQUE (habit_id, ymd)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_habit_logs_habit ON habit_logs(habit_id)`,
  `CREATE INDEX IF NOT EXISTS idx_habit_logs_ymd ON habit_logs(ymd)`,

  /* ---------- 目标 ---------- */
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL,
    text TEXT NOT NULL,
    prio TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    progress_current REAL NOT NULL DEFAULT 0,
    progress_target REAL NOT NULL DEFAULT 1,
    due_date TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_goals_ym ON goals(ym)`,

  `CREATE TABLE IF NOT EXISTS year_goals (
    id TEXT PRIMARY KEY,
    yr INTEGER,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,

  /* ---------- 周复盘 / 月总结 ---------- */
  /* 一个维度一行：week_key + dim 唯一，避免整块 JSON 覆盖丢失 */
  `CREATE TABLE IF NOT EXISTS week_scores (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL,
    dim TEXT NOT NULL,
    value INTEGER NOT NULL DEFAULT 0,
    ${LIFECYCLE},
    UNIQUE (week_key, dim)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_week_scores_key ON week_scores(week_key)`,

  `CREATE TABLE IF NOT EXISTS week_summaries (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL UNIQUE,
    highlights TEXT NOT NULL DEFAULT '',
    shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '',
    score REAL,
    ${LIFECYCLE}
  )`,

  `CREATE TABLE IF NOT EXISTS month_summaries (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    highlights TEXT NOT NULL DEFAULT '',
    shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,

  /* ---------- 生活趣事 ---------- */
  `CREATE TABLE IF NOT EXISTS fun_events (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    content TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,

  /* ---------- 财务 ---------- */
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('in','out')),
    category TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date)`,

  `CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    amount REAL NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,

  /* ---------- 积分 ---------- */
  /* ref 是幂等键：同一 source + ref 只发一次分 */
  /* kind: earn 获得 / spend 消耗。ref 是幂等键：同一 source + ref 只发一次分 */
  `CREATE TABLE IF NOT EXISTS point_logs (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'earn',
    source TEXT NOT NULL,
    ref TEXT NOT NULL DEFAULT '',
    points INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE},
    UNIQUE (source, ref)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_point_logs_date ON point_logs(date)`,

  `CREATE TABLE IF NOT EXISTS shop_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    cost INTEGER NOT NULL DEFAULT 0,
    emoji TEXT NOT NULL DEFAULT '',
    cat TEXT NOT NULL DEFAULT '自定义',
    desc TEXT NOT NULL DEFAULT '',
    on_sale INTEGER NOT NULL DEFAULT 1,
    ${LIFECYCLE}
  )`,

  /* 兑换 = 一次消费：指向商品，并回指它生成的那条扣分流水（撤销兑换时一起软删） */
  `CREATE TABLE IF NOT EXISTS redemptions (
    id TEXT PRIMARY KEY,
    item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    cost INTEGER NOT NULL DEFAULT 0,
    point_log_id TEXT REFERENCES point_logs(id) ON DELETE SET NULL,
    ${LIFECYCLE}
  )`,

  /* ---------- 生日 / 纪念日（year 可空：只过月日、不算岁数） ---------- */
  `CREATE TABLE IF NOT EXISTS anniversaries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'birthday',
    lunar INTEGER NOT NULL DEFAULT 0,
    year INTEGER,
    month INTEGER NOT NULL DEFAULT 1,
    day INTEGER NOT NULL DEFAULT 1,
    leap INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,

  /* ---------- 设置（键值，不走生命周期） ---------- */
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  /* ---------- 结构版本 ---------- */
  `CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`
];

/* 集合 → 表 / 前端口径。前端 save(key, value) 时按此整表替换。
 * kind:
 *   rows      —— value 是数组，每项一行（项自带 id）
 *   nested    —— value 是 { 外层键: { 内层键: 标量 } }，如 habitLogs / weekScores
 *   mapList   —— value 是 { 键: [ 带 id 的项 ] }，如 goals
 *   mapObj    —— value 是 { 键: 对象 }，如 weekSummaries / monthSummaries
 *   mapScalar —— value 是 { 键: 数字 }，如 budgets
 *   kv        —— value 是扁平对象，进 settings 表（无生命周期，直接覆盖）
 * colMap: 前端字段名 → 表列名；bools / nums: 读回时的类型还原
 */
const COLLECTIONS = {
  habits: {
    table: "habits", kind: "rows",
    cols: ["id", "name", "group", "active", "archived"],
    colMap: { group: "group_name" }, bools: ["active", "archived"]
  },
  habitLogs: {
    table: "habit_logs", kind: "nested",
    outer: "habit_id", inner: "ymd", valueCol: "value",
    /* legacyBool：早期用 INTEGER 存过 1/0，读回时 1 还原成 true（0 无法区分，保持 0） */
    legacyBool: true
  },
  goals: {
    table: "goals", kind: "mapList", keyCol: "ym",
    cols: ["id", "text", "prio", "note", "status", "progress_current", "progress_target", "dueDate", "sort_order"],
    colMap: { dueDate: "due_date" }, nums: ["progress_current", "progress_target", "sort_order"]
  },
  yearGoals: {
    table: "year_goals", kind: "rows",
    cols: ["id", "text", "done"], bools: ["done"]
  },
  weekScores: {
    table: "week_scores", kind: "nested",
    outer: "week_key", inner: "dim", valueCol: "value", nums: ["value"]
  },
  weekSummaries: {
    table: "week_summaries", kind: "mapObj", keyCol: "week_key",
    cols: ["highlights", "shortcomings", "next_plan", "score"], nums: ["score"]
  },
  monthSummaries: {
    table: "month_summaries", kind: "mapObj", keyCol: "ym",
    cols: ["highlights", "shortcomings", "next_plan"]
  },
  funEvents: {
    table: "fun_events", kind: "rows",
    cols: ["id", "date", "content", "tags"]
  },
  transactions: {
    table: "transactions", kind: "rows",
    cols: ["id", "date", "type", "category", "amount", "note"], nums: ["amount"]
  },
  budgets: {
    table: "budgets", kind: "mapScalar", keyCol: "ym", valueCol: "amount", nums: ["amount"]
  },
  pointLogs: {
    table: "point_logs", kind: "rows",
    cols: ["id", "date", "kind", "source", "ref", "points", "note"], nums: ["points"],
    /* 幂等键是 source+ref：同一笔奖励重复写入时按此冲突更新，不产生第二行 */
    conflict: "source, ref"
  },
  shopItems: {
    table: "shop_items", kind: "rows",
    cols: ["id", "name", "cost", "emoji", "cat", "desc", "on_sale"], nums: ["cost"], bools: ["on_sale"]
  },
  redemptions: {
    table: "redemptions", kind: "rows",
    cols: ["id", "itemId", "date", "name", "cost", "logId"],
    colMap: { itemId: "item_id", logId: "point_log_id" }, nums: ["cost"]
  },
  anniversaries: {
    table: "anniversaries", kind: "rows",
    cols: ["id", "name", "type", "lunar", "year", "month", "day", "leap", "note"],
    nums: ["year", "month", "day"], bools: ["lunar", "leap"]
  },
  settings: { table: "settings", kind: "kv" }
};

/* 父子关系：父集合被删除/软删时，子集合跟着软删（生命周期联动） */
const CASCADES = [
  { parent: "habits", parentTable: "habits", childTable: "habit_logs", fk: "habit_id" },
  { parent: "shopItems", parentTable: "shop_items", childTable: "redemptions", fk: "item_id" }
];

/* 加列迁移表：表名 → [{ col, ddl }]。
 *
 * 为什么必须有这张表：建表语句是 `CREATE TABLE IF NOT EXISTS`，对**已存在的旧库**
 * 完全不起作用——改了 TABLES 里的列，用户本机已有的 db 文件不会多出新列，
 * 之后的 INSERT 会直接报 "table habits has no column named archived"。
 * 每次给已有表加字段，除了改 TABLES 与 COLLECTIONS，还要在这里登记一条，
 * open() 会用 PRAGMA table_info 检查并 ALTER TABLE 补齐（幂等，列存在就跳过）。
 * 新增的列必须带默认值或允许 NULL，否则旧行会违反 NOT NULL。 */
const COLUMN_UPGRADES = {
  habits: [{ col: "archived", ddl: "archived INTEGER NOT NULL DEFAULT 0" }],
  goals: [
    { col: "progress_current", ddl: "progress_current REAL NOT NULL DEFAULT 0" },
    { col: "progress_target", ddl: "progress_target REAL NOT NULL DEFAULT 1" },
    { col: "due_date", ddl: "due_date TEXT NOT NULL DEFAULT ''" }
  ]
};

const ALL_KEYS = Object.keys(COLLECTIONS);

module.exports = { SCHEMA_VERSION, TABLES, COLLECTIONS, CASCADES, COLUMN_UPGRADES, ALL_KEYS, LIFECYCLE };

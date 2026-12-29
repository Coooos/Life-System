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

const SCHEMA_VERSION = 23;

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
    valid_from TEXT,
    valid_to TEXT,
    schedule_type TEXT NOT NULL DEFAULT 'daily',
    schedule_n INTEGER NOT NULL DEFAULT 1,
    checklist TEXT NOT NULL DEFAULT '',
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
    rating TEXT NOT NULL DEFAULT '',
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
    archived INTEGER NOT NULL DEFAULT 0,
    rating TEXT NOT NULL DEFAULT '',
    rated_at INTEGER NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,

  /* ---------- 下一步行动 ---------- */
  `CREATE TABLE IF NOT EXISTS actions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'next',
    due_date TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    source_id TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '',
    completed_at TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_actions_status_due ON actions(status, due_date)`,

  `CREATE TABLE IF NOT EXISTS task_lists (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, ${LIFECYCLE}
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, list_id TEXT NOT NULL DEFAULT 'default',
    status TEXT NOT NULL DEFAULT 'todo', due_date TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'none',
    note TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual', source_id TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '', completed_at TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
    schedule_type TEXT NOT NULL DEFAULT 'none', schedule_n INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
    end_date TEXT NOT NULL DEFAULT '',
    sched_extra TEXT NOT NULL DEFAULT '', remind_time TEXT NOT NULL DEFAULT '',
    checklist TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date)`,
  /* 周期任务完成记录：一个周期任务在某天完成 = 一条（与 habit_logs 同形；value 存 true/done 保真） */
  `CREATE TABLE IF NOT EXISTS task_logs (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    ymd TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '0',
    ${LIFECYCLE},
    UNIQUE (task_id, ymd)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_task_logs_task ON task_logs(task_id)`,
  `CREATE INDEX IF NOT EXISTS idx_task_logs_ymd ON task_logs(ymd)`,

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
    fun TEXT NOT NULL DEFAULT '',
    score REAL,
    override INTEGER NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,

  `CREATE TABLE IF NOT EXISTS month_summaries (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    highlights TEXT NOT NULL DEFAULT '',
    shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '',
    score REAL,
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
    review_verdict TEXT NOT NULL DEFAULT '',
    review_score INTEGER,
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date)`,

  `CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    amount REAL NOT NULL DEFAULT 0,
    ${LIFECYCLE}
  )`,

  `CREATE TABLE IF NOT EXISTS finance_summaries (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    total_income REAL NOT NULL DEFAULT 0,
    total_expense REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,

  `CREATE TABLE IF NOT EXISTS finance_reviews (
    id TEXT PRIMARY KEY,
    ym TEXT NOT NULL UNIQUE,
    score INTEGER NOT NULL DEFAULT 0,
    highlights TEXT NOT NULL DEFAULT '',
    shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '',
    updated_at_user TEXT NOT NULL DEFAULT '',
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
    occurred_at TEXT NOT NULL DEFAULT '',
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

  /* ---------- 健康（体重 / 训练 / 体检 / 伤病） ---------- */
  /* 一条 = 某天的一组身体数据。weight 必填，体脂与腰围可空（NULL 表示这次没量），
   * 不用 0 代替缺失——0 会把体重折线拉成断崖，也让「最近一条」判定出错。 */
  `CREATE TABLE IF NOT EXISTS body_metrics (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    weight REAL,
    body_fat REAL,
    chest REAL,
    waist REAL,
    hip REAL,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_body_metrics_date ON body_metrics(date)`,

  /* 一条训练 = 一句话摘要（日期 / 类型 / 时长 / 主观强度 / 备注）。
   * 故意不拆动作与组数：这个系统的训练是事后补记，逐组录入必被放弃。 */
  `CREATE TABLE IF NOT EXISTS workouts (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 0,
    rpe INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date)`,

  /* 体检指标：一次体检 = 同一天多条（每条一个指标）。
   * value 可空（有的项目是定性结果，写进 note），ref_range 存参考区间原文。 */
  `CREATE TABLE IF NOT EXISTS body_checks (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    label TEXT NOT NULL,
    value REAL,
    unit TEXT NOT NULL DEFAULT '',
    ref_range TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_body_checks_date ON body_checks(date)`,

  /* 伤病：一条 = 一次发作。ended_date 为空表示仍在恢复期；
   * 同一部位的多次记录就是复发历史（旧伤像右踝韧带这种，看的就是复发频率）。 */
  `CREATE TABLE IF NOT EXISTS injuries (
    id TEXT PRIMARY KEY,
    part TEXT NOT NULL,
    started_date TEXT NOT NULL,
    ended_date TEXT NOT NULL DEFAULT '',
    cause TEXT NOT NULL DEFAULT '',
    severity INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_injuries_part ON injuries(part)`,

/* AI 体型分析回复存档（健康页方案 A 提示词工坊）：用户在页面里把豆包等 AI 的回复粘回来的一条记录。
   * kind 存分类中文名（体型评价 / 穿搭尺码 / 居家尺寸 / 其他，清单见 RULES.HEALTH.BODY_AI_KINDS），
   * 只做本地留档，不参与积分。围度档案不走这里，存在 settings.health.dims（键值，改一次覆盖）。 */
  `CREATE TABLE IF NOT EXISTS body_reports (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_body_reports_date ON body_reports(date)`,
  /* 每日营养总账：一天一条（按 date upsert）。只存四大项——蛋白 / 碳水 / 脂肪（g）与饮水（ml），
   * 热量不落库，由 蛋白×4 + 碳水×4 + 脂肪×9 现算；四列都允许 0（只喝水不吃饭也是合法一天）。 */
  `CREATE TABLE IF NOT EXISTS nutrition_logs (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    water REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_nutrition_logs_date ON nutrition_logs(date)`,

  /* ---------- AI 评语（脚本独占，前端不读写） ----------
   * 由 tools/weekly-brief.js 写入：一次「区间 + provider + 模型」的评语一条记录。
   * id = rangeKey|sha1(provider + "\0" + model) 前 12 位（2026-12-23 起摘要化，不再含模型名明文；
   * 旧明文 id rangeKey|provider|model 仍可识别并在回写时原位替换成新 id 块），
   * 重跑同一组合是覆盖而不是堆叠，换模型则并存便于对比。 */
  `CREATE TABLE IF NOT EXISTS ai_reviews (
    id TEXT PRIMARY KEY,
    range_key TEXT NOT NULL,
    week_key TEXT NOT NULL DEFAULT '',
    since TEXT NOT NULL,
    until TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    prompt_version TEXT NOT NULL DEFAULT '',
    review TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '',
    ${LIFECYCLE}
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ai_reviews_range ON ai_reviews(range_key)`,

  /* ---------- 设置（键值，不走生命周期） ---------- */
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,

  /* 每条业务记录的来源与导入依据。record_key 对 nested 集合使用稳定复合键。 */
  `CREATE TABLE IF NOT EXISTS record_metadata (
    id TEXT PRIMARY KEY,
    collection TEXT NOT NULL,
    record_key TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'unknown',
    source_ref TEXT NOT NULL DEFAULT '',
    import_batch_id TEXT NOT NULL DEFAULT '',
    confidence REAL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (collection, record_key)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_record_metadata_batch ON record_metadata(import_batch_id)`,

  /* 删除、恢复、物理清理和导入等行为的最小审计链。 */
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    collection TEXT NOT NULL DEFAULT '',
    record_key TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT 'unknown',
    details TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_log_at ON audit_log(at)`,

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
    cols: ["id", "name", "group", "active", "archived", "validFrom", "validTo", "schedType", "schedN", "checklist"],
    colMap: { group: "group_name", validFrom: "valid_from", validTo: "valid_to", schedType: "schedule_type", schedN: "schedule_n" },
    bools: ["active", "archived"], nums: ["schedN"]
  },
  habitLogs: {
    table: "habit_logs", kind: "nested",
    outer: "habit_id", inner: "ymd", valueCol: "value",
    /* legacyBool：早期用 INTEGER 存过 1/0，读回时 1 还原成 true（0 无法区分，保持 0） */
    legacyBool: true
  },
  goals: {
    table: "goals", kind: "mapList", keyCol: "ym",
    cols: ["id", "text", "prio", "note", "status", "rating", "progress_current", "progress_target", "dueDate", "sort_order"],
    colMap: { dueDate: "due_date" }, nums: ["progress_current", "progress_target", "sort_order"]
  },
  yearGoals: {
    table: "year_goals", kind: "rows",
    cols: ["id", "yr", "text", "done", "archived", "rating", "ratedAt"],
    colMap: { ratedAt: "rated_at" }, nums: ["yr", "ratedAt"], bools: ["done", "archived"]
  },
  actions: {
    table: "actions", kind: "rows",
    cols: ["id", "title", "status", "dueDate", "source", "sourceId", "createdAt", "completedAt", "sortOrder", "note"],
    colMap: { dueDate: "due_date", sourceId: "source_id", createdAt: "created_at_user", completedAt: "completed_at", sortOrder: "sort_order" },
    nums: ["sortOrder"]
  },
  taskLists: { table: "task_lists", kind: "rows", cols: ["id", "name", "sortOrder", "archived"], colMap: { sortOrder: "sort_order" }, nums: ["sortOrder"], bools: ["archived"] },
  tasks: { table: "tasks", kind: "rows", cols: ["id", "title", "listId", "status", "dueDate", "priority", "note", "source", "sourceId", "createdAt", "completedAt", "sortOrder", "schedType", "schedN", "active", "endDate", "schedExtra", "remindTime", "checklist"], colMap: { listId: "list_id", dueDate: "due_date", sourceId: "source_id", createdAt: "created_at_user", completedAt: "completed_at", sortOrder: "sort_order", schedType: "schedule_type", schedN: "schedule_n", endDate: "end_date", schedExtra: "sched_extra", remindTime: "remind_time" }, nums: ["sortOrder", "schedN"], bools: ["active"] },
  taskLogs: {
    table: "task_logs", kind: "nested",
    outer: "task_id", inner: "ymd", valueCol: "value",
    legacyBool: true
  },
  weekScores: {
    table: "week_scores", kind: "nested",
    outer: "week_key", inner: "dim", valueCol: "value", nums: ["value"]
  },
  weekSummaries: {
    table: "week_summaries", kind: "mapObj", keyCol: "week_key",
    cols: ["highlights", "shortcomings", "nextPlan", "fun", "score", "override", "total"],
    colMap: { nextPlan: "next_plan" }, nums: ["score", "total"], bools: ["override"]
  },
  monthSummaries: {
    table: "month_summaries", kind: "mapObj", keyCol: "ym",
    cols: ["highlights", "shortcomings", "nextPlan", "score"],
    colMap: { nextPlan: "next_plan" }, nums: ["score"]
  },
  /* 旧「生活趣事」表：2026-12-26 起界面不再读写，仅作历史归档保留（数据迁移到 week_summaries.fun，见 tools/migrate-fun-events.js） */
  funEvents: {
    table: "fun_events", kind: "rows",
    cols: ["id", "date", "content", "tags"]
  },
  transactions: {
    table: "transactions", kind: "rows",
    cols: ["id", "date", "type", "category", "amount", "note", "review_verdict", "review_score", "review_note", "reviewed_at"], nums: ["amount", "review_score"]
  },
  budgets: {
    table: "budgets", kind: "mapScalar", keyCol: "ym", valueCol: "amount", nums: ["amount"]
  },
  financeSummaries: {
    table: "finance_summaries", kind: "mapObj", keyCol: "ym",
    cols: ["totalIncome", "totalExpense", "note"],
    colMap: { totalIncome: "total_income", totalExpense: "total_expense" },
    nums: ["totalIncome", "totalExpense"]
  },
  financeReviews: {
    table: "finance_reviews", kind: "mapObj", keyCol: "ym",
    cols: ["score", "highlights", "shortcomings", "nextPlan", "updatedAt"],
    colMap: { nextPlan: "next_plan", updatedAt: "updated_at_user" }, nums: ["score"]
  },
  pointLogs: {
    table: "point_logs", kind: "rows",
    cols: ["id", "date", "kind", "source", "ref", "points", "note", "at"], nums: ["points"],
    colMap: { at: "occurred_at" },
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
  /* ---------- 健康 ---------- */
  bodyMetrics: {
    table: "body_metrics", kind: "rows",
    cols: ["id", "date", "weight", "bodyFat", "chest", "waist", "hip", "note"],
    colMap: { bodyFat: "body_fat" }, nums: ["weight", "bodyFat", "chest", "waist", "hip"]
  },
  workouts: {
    table: "workouts", kind: "rows",
    cols: ["id", "date", "type", "minutes", "rpe", "note"],
    nums: ["minutes", "rpe"]
  },
  bodyChecks: {
    table: "body_checks", kind: "rows",
    cols: ["id", "date", "label", "value", "unit", "ref", "note"],
    colMap: { ref: "ref_range" }, nums: ["value"]
  },
  injuries: {
    table: "injuries", kind: "rows",
    cols: ["id", "part", "startedDate", "endedDate", "cause", "severity", "note"],
    colMap: { startedDate: "started_date", endedDate: "ended_date" }, nums: ["severity"]
  },
bodyReports: {
    table: "body_reports", kind: "rows",
    cols: ["id", "date", "kind", "content"]
  },
  nutritionLogs: {
    table: "nutrition_logs", kind: "rows",
    cols: ["id", "date", "protein", "carbs", "fat", "water", "note"],
    nums: ["protein", "carbs", "fat", "water"]
  },
  /* AI 评语：只由 tools/weekly-brief.js 写。**故意不进 `RULES.KEYS`**——
   * 前端 store 只管 KEYS 里的集合，不注册就不会被整表替换误软删。 */
  aiReviews: {
    table: "ai_reviews", kind: "rows",
    cols: ["id", "rangeKey", "weekKey", "since", "until", "provider", "model", "promptVersion", "review", "createdAt"],
    colMap: { rangeKey: "range_key", weekKey: "week_key", promptVersion: "prompt_version", createdAt: "created_at_user" }
  },
  settings: { table: "settings", kind: "kv" }
};

/* 父子关系：父集合被删除/软删时，子集合跟着软删（生命周期联动） */
const CASCADES = [
  { parent: "habits", parentTable: "habits", childTable: "habit_logs", fk: "habit_id" },
  { parent: "tasks", parentTable: "tasks", childTable: "task_logs", fk: "task_id" },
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
  habits: [
    { col: "archived", ddl: "archived INTEGER NOT NULL DEFAULT 0" },
    { col: "valid_from", ddl: "valid_from TEXT" },
    { col: "valid_to", ddl: "valid_to TEXT" },
    { col: "schedule_type", ddl: "schedule_type TEXT NOT NULL DEFAULT 'daily'" },
    { col: "schedule_n", ddl: "schedule_n INTEGER NOT NULL DEFAULT 1" },
    /* 习惯子任务清单（方案 B）：JSON 字符串，空串 = 没有子任务；勾选按天记，老库打开时自动补列 */
    { col: "checklist", ddl: "checklist TEXT NOT NULL DEFAULT ''" }
  ],
  goals: [
    { col: "rating", ddl: "rating TEXT NOT NULL DEFAULT ''" },
    { col: "progress_current", ddl: "progress_current REAL NOT NULL DEFAULT 0" },
    { col: "progress_target", ddl: "progress_target REAL NOT NULL DEFAULT 1" },
    { col: "due_date", ddl: "due_date TEXT NOT NULL DEFAULT ''" }
  ],
  transactions: [
    { col: "review_verdict", ddl: "review_verdict TEXT NOT NULL DEFAULT ''" },
    { col: "review_score", ddl: "review_score INTEGER" },
    { col: "review_note", ddl: "review_note TEXT NOT NULL DEFAULT ''" },
    { col: "reviewed_at", ddl: "reviewed_at TEXT NOT NULL DEFAULT ''" }
  ],
  point_logs: [{ col: "occurred_at", ddl: "occurred_at TEXT NOT NULL DEFAULT ''" }],
  month_summaries: [{ col: "score", ddl: "score REAL" }],
  week_summaries: [
    { col: "override", ddl: "override INTEGER NOT NULL DEFAULT 0" },
    { col: "total", ddl: "total REAL NOT NULL DEFAULT 0" },
    { col: "fun", ddl: "fun TEXT NOT NULL DEFAULT ''" }
  ],
  year_goals: [
    { col: "archived", ddl: "archived INTEGER NOT NULL DEFAULT 0" },
    { col: "rating", ddl: "rating TEXT NOT NULL DEFAULT ''" },
    { col: "rated_at", ddl: "rated_at INTEGER NOT NULL DEFAULT 0" }
  ],
  /* 任务周期排程（今日任务像习惯一样每天 / 每 N 天 / 每周 N 次 / 每月重复） */
  tasks: [
    { col: "schedule_type", ddl: "schedule_type TEXT NOT NULL DEFAULT 'none'" },
    { col: "schedule_n", ddl: "schedule_n INTEGER NOT NULL DEFAULT 0" },
    { col: "active", ddl: "active INTEGER NOT NULL DEFAULT 1" },
    { col: "end_date", ddl: "end_date TEXT NOT NULL DEFAULT ''" },
    { col: "sched_extra", ddl: "sched_extra TEXT NOT NULL DEFAULT ''" },
    { col: "remind_time", ddl: "remind_time TEXT NOT NULL DEFAULT ''" },
    /* 任务子项清单（P3）：JSON 字符串，空串 = 没有子任务；老库打开时自动补列 */
    { col: "checklist", ddl: "checklist TEXT NOT NULL DEFAULT ''" }
  ],
  /* 三围：胸 / 臀补进 body_metrics（腰围本来就有），三个都可空 —— 有人只量腰 */
  body_metrics: [
    { col: "chest", ddl: "chest REAL" },
    { col: "hip", ddl: "hip REAL" }
  ]
};

const ALL_KEYS = Object.keys(COLLECTIONS);

module.exports = { SCHEMA_VERSION, TABLES, COLLECTIONS, CASCADES, COLUMN_UPGRADES, ALL_KEYS, LIFECYCLE };

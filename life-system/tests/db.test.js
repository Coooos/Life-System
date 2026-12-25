/* db.test.js — 数据库层单元测试（建表 / 关系 / 生命周期 / 迁移）
 * 运行：node tests/db.test.js
 * 每个用例用独立内存库，互不干扰。
 */
"use strict";
const { LifeDb } = require("../db/index.js");
const { SCHEMA_VERSION, COLLECTIONS, ALL_KEYS } = require("../db/schema.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function fresh() { return new LifeDb(":memory:").open(); }

/* ---- 1. 建表与版本 ---- */
{
  const db = fresh();
  ok(db.version === SCHEMA_VERSION, "schema 版本写入成功", db.version);
  ok(SCHEMA_VERSION === 19, "SCHEMA_VERSION 常量为 19", SCHEMA_VERSION);
  const names = db.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  ok(names.includes("habits") && names.includes("habit_logs") && names.includes("redemptions"), "实体表已建", names);
  ok(names.includes("actions"), "actions 表已建", names);
  ok(names.includes("tasks") && names.includes("task_lists"), "任务与清单表已建", names);
  ok(ALL_KEYS.every((k) => names.includes(COLLECTIONS[k].table)), "每个集合都有对应表");
  db.close();
}

/* ---- 1c. tasks / taskLists 往返 ---- */
{
  const db = fresh();
  db.replace("taskLists", [{ id: "default", name: "我的任务", sortOrder: 0, archived: false }, { id: "l1", name: "项目", sortOrder: 1 }]);
  db.replace("tasks", [{ id: "t1", title: "写计划", listId: "l1", status: "todo", dueDate: "2026-10-30", priority: "high", note: "先整理", source: "review", sourceId: "2026-W44", sortOrder: 2 }]);
  const all = db.all();
  ok(all.taskLists.length === 2 && all.taskLists[1].name === "项目", "清单字段往返", all.taskLists);
  ok(all.tasks[0].title === "写计划" && all.tasks[0].listId === "l1" && all.tasks[0].priority === "high", "任务主体字段往返", all.tasks[0]);
  ok(all.tasks[0].source === "review" && all.tasks[0].sourceId === "2026-W44" && all.tasks[0].sortOrder === 2, "任务来源/排序往返", all.tasks[0]);
  db.close();
}

/* ---- 1c2. tasks 周期排程字段 + taskLogs 往返（含默认值 / 级联） ---- */
{
  const db = fresh();
  db.replace("tasks", [
    { id: "t1", title: "理发", listId: "default", status: "todo", dueDate: "2026-12-19", schedType: "monthly", schedN: 1, active: true },
    { id: "t2", title: "老任务", listId: "default", status: "todo", dueDate: "" }
  ]);
  const all = db.all();
  const t1 = all.tasks.find((t) => t.id === "t1"), t2 = all.tasks.find((t) => t.id === "t2");
  ok(t1.schedType === "monthly" && t1.schedN === 1 && t1.active === true, "周期排程字段往返", t1);
  ok(t2.schedType === "none" && t2.schedN === 0 && t2.active === true, "老任务按默认：单次 / active", t2);
  db.replace("taskLogs", { t1: { "2026-12-19": true } });
  ok(JSON.stringify(db.all().taskLogs) === JSON.stringify({ t1: { "2026-12-19": true } }), "taskLogs 读回形状与前端一致", db.all().taskLogs);
  /* 删掉任务 → task_logs 跟着软删（生命周期级联） */
  db.replace("tasks", [{ id: "t2", title: "老任务", listId: "default", status: "todo", dueDate: "" }]);
  const liveLogs = db.db.prepare("SELECT COUNT(*) c FROM task_logs WHERE deleted_at IS NULL").get().c;
  ok(liveLogs === 0, "任务软删后完成记录级联软删", liveLogs);
  db.close();
}

/* ---- 1c3. tasks.endDate 往返 + 旧任务缺省 ""；taskLogs 例外值保真 ---- */
{
  const db = fresh();
  db.replace("tasks", [
    { id: "t1", title: "结束重复", listId: "default", status: "todo", dueDate: "2026-12-19", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-31" },
    { id: "t2", title: "老任务", listId: "default", status: "todo", dueDate: "" }
  ]);
  const all = db.all();
  const t1 = all.tasks.find((t) => t.id === "t1"), t2 = all.tasks.find((t) => t.id === "t2");
  ok(t1.endDate === "2026-12-31", "endDate 写入读回一致", t1.endDate);
  ok(t2.endDate === "", "旧任务缺 endDate 读回空串", t2.endDate);
  db.replace("taskLogs", { t1: { "2026-12-20": "skip", "2026-12-21": "moved:2027-01-05", "2026-12-22": true } });
  const logs = db.all().taskLogs;
  ok(logs.t1["2026-12-20"] === "skip" && logs.t1["2026-12-21"] === "moved:2027-01-05" && logs.t1["2026-12-22"] === true,
    "taskLogs skip/moved/true 往返保真", logs.t1);
  db.close();
}

/* ---- 1b. actions 往返与状态字段 ---- */
{
  const db = fresh();
  db.replace("actions", [{ id: "a1", title: "预约体检", status: "next", dueDate: "2026-10-10", source: "manual", sortOrder: 2 }]);
  const a = db.all().actions[0];
  ok(a.title === "预约体检" && a.status === "next" && a.dueDate === "2026-10-10", "actions 读回字段一致", a);
  ok(a.sortOrder === 2 && typeof a.sortOrder === "number", "actions sortOrder 类型一致", a.sortOrder);
  db.replace("actions", [{ id: "a1", title: "预约体检", status: "done", completedAt: "2026-10-08" }]);
  ok(db.all().actions[0].status === "done" && db.all().actions[0].completedAt === "2026-10-08", "actions 状态更新可往返");
  db.close();
}

/* ---- 1d. aiReviews 往返（脚本独占集合） ---- */
{
  const db = fresh();
  const row = (id, review, model) => ({
    id, rangeKey: "2026-12-14~2026-12-20", weekKey: "2026-W51",
    since: "2026-12-14", until: "2026-12-20", provider: "dry-run",
    model, promptVersion: "weekly-brief/1", review, createdAt: "2026-12-20T21:00:00+08:00"
  });
  db.replace("aiReviews", [row("a|dry-run|m1", "第一次评语", "m1")]);
  const one = db.all().aiReviews;
  ok(one.length === 1 && one[0].review === "第一次评语", "aiReviews 主体字段往返", one);
  ok(one[0].rangeKey === "2026-12-14~2026-12-20" && one[0].weekKey === "2026-W51", "aiReviews 区间字段往返", one[0]);
  ok(one[0].promptVersion === "weekly-brief/1" && one[0].createdAt === "2026-12-20T21:00:00+08:00", "aiReviews 版本与时间往返", one[0]);

  /* 同一 id 重跑 = 覆盖，不新增、不软删 */
  db.replace("aiReviews", [row("a|dry-run|m1", "改过的评语", "m1")]);
  const again = db.all().aiReviews;
  ok(again.length === 1 && again[0].review === "改过的评语", "同 id 覆盖不新增", again);
  const live = db.db.prepare("SELECT COUNT(*) c FROM ai_reviews WHERE deleted_at IS NULL").get().c;
  ok(live === 1, "同 id 覆盖不软删旧行", live);

  /* 换模型 = 并存一条 */
  db.replace("aiReviews", [row("a|dry-run|m1", "改过的评语", "m1"), row("a|ollama|m2", "换模型的评语", "m2")]);
  ok(db.all().aiReviews.length === 2, "换模型并存两条", db.all().aiReviews.length);
  db.close();
}

/* ---- 2. 生命周期字段 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  const r = db.db.prepare("SELECT created_at, updated_at, deleted_at FROM habits WHERE id='h1'").get();
  ok(!!r.created_at && !!r.updated_at, "created_at / updated_at 自动写入", r);
  ok(r.deleted_at === null, "新行 deleted_at 为空", r.deleted_at);
  db.close();
}

/* ---- 3. 外键关系：子表不能引用不存在的父行 ---- */
{
  const db = fresh();
  let threw = false;
  try { db.replace("habitLogs", { ghost: { "2026-09-01": 1 } }); } catch (e) { threw = /FOREIGN KEY/.test(e.message); }
  ok(threw, "打卡记录引用不存在的习惯 → 外键拦截");
  db.close();
}

/* ---- 4. 关系写入与读回形状（前后端口径一致） ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": true, "2026-09-02": "miss" } });
  const logs = db.all().habitLogs;
  ok(JSON.stringify(logs) === JSON.stringify({ h1: { "2026-09-01": true, "2026-09-02": "miss" } }), "habitLogs 读回形状与前端一致", logs);
  const h = db.all().habits[0];
  ok(h.group === "健康" && h.active === true, "group / active 往返不变", h);
  db.close();
}

/* ---- 4b. 打卡值必须保真：true / "miss" 不能被转成数字，否则判定全失效 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": true, "2026-09-02": "miss", "2026-09-03": "done" } });
  const logs = db.all().habitLogs;
  ok(logs.h1["2026-09-01"] === true, "true 往返后仍是 true（严格相等）", logs.h1["2026-09-01"]);
  ok(logs.h1["2026-09-02"] === "miss", '"miss" 往返后仍是 miss', logs.h1["2026-09-02"]);
  ok(logs.h1["2026-09-03"] === "done", '"done" 往返后仍是 done', logs.h1["2026-09-03"]);
  ok(JSON.stringify(logs) === JSON.stringify({ h1: { "2026-09-01": true, "2026-09-02": "miss", "2026-09-03": "done" } }), "打卡三态整体往返不变", logs);
  /* 周分是数字，不能被字符串化 */
  db.replace("weekScores", { "2026-W39": { 健康: 8, 情绪: 6 } });
  ok(db.all().weekScores["2026-W39"].健康 === 8, "周分数字往返不变", db.all().weekScores);
  db.close();
}

/* ---- 4c. 旧库兼容：INTEGER 列里存过的 1 要还原成 true ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.db.exec("INSERT INTO habit_logs(id, habit_id, ymd, value, created_at, updated_at) VALUES('old','h1','2026-09-01',1,'2026-01-01','2026-01-01')");
  ok(db.all().habitLogs.h1["2026-09-01"] === true, "旧数据 value=1 还原为 true", db.all().habitLogs);
  db.close();
}

/* ---- 5. 级联软删：删习惯，它的打卡跟着软删 ---- */
{
  const db = fresh();
  db.replace("habits", [
    { id: "h1", name: "跑步", group: "健康", active: true },
    { id: "h2", name: "读书", group: "学习", active: true }
  ]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1 }, h2: { "2026-09-01": 1, "2026-09-02": 1 } });
  const r = db.softDelete("habits", ["h1"]);
  ok(r.softDeleted === 1 && r.cascaded === 1, "软删习惯并级联 1 条打卡", r);
  ok(db.all().habits.length === 1, "习惯表只剩 1 条", db.all().habits.length);
  ok(!db.all().habitLogs.h1 && !!db.all().habitLogs.h2, "被删习惯的打卡已下线、另一习惯不受影响", db.all().habitLogs);
  ok(db.stats().collections.habitLogs.deleted === 1, "软删计数正确", db.stats().collections.habitLogs);
  db.close();
}

/* ---- 6. 复活：父行复活，子行一起复活 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1, "2026-09-02": 1 } });
  db.softDelete("habits", ["h1"]);
  const r = db.restore("habits", ["h1"]);
  ok(r.restored === 1 && r.cascaded === 2, "复活并级联回 2 条打卡", r);
  ok(Object.keys(db.all().habitLogs.h1 || {}).length === 2, "打卡已全部回来", db.all().habitLogs);
  db.close();
}

/* ---- 7. 整表替换：本次没带上的旧行自动软删（含级联） ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1 } });
  const r = db.replace("habits", []);
  ok(r.softDeleted === 1 && r.cascaded === 1, "整表替换触发级联软删", r);
  ok(db.all().habitLogs.h1 === undefined, "打卡随习惯一起下线");
  db.close();
}

/* ---- 8. 积分幂等：同 source+ref 重复写不产生第二行 ---- */
{
  const db = fresh();
  const one = [{ id: "p1", date: "2026-09-01", kind: "earn", source: "checkin", ref: "h1@2026-09-01", points: 1, note: "打卡" }];
  db.replace("pointLogs", one);
  db.replace("pointLogs", one);
  ok(db.all().pointLogs.length === 1, "同一笔奖励重复写仍只有 1 条", db.all().pointLogs.length);
  db.close();
}

/* ---- 9. 兑换关系：redemptions 指向 shop_items 与 point_logs ---- */
{
  const db = fresh();
  db.replace("shopItems", [{ id: "s1", name: "奶茶", cost: 10, cat: "放松" }]);
  db.replace("pointLogs", [{ id: "p1", date: "2026-09-01", kind: "spend", source: "redeem", ref: "s1@2026-09-01", points: 10, note: "兑换" }]);
  db.replace("redemptions", [{ id: "r1", itemId: "s1", date: "2026-09-01", name: "奶茶", cost: 10, logId: "p1" }]);
  const rd = db.all().redemptions[0];
  ok(rd.itemId === "s1" && rd.logId === "p1", "兑换记录回指商品与流水", rd);
  const r = db.softDelete("shopItems", ["s1"]);
  ok(r.cascaded === 1, "下架商品级联下线它的兑换记录", r);
  db.close();
}

/* ---- 10. purge：物理清除软删记录 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1 } });
  db.replace("habits", []);
  ok(db.stats().collections.habitLogs.deleted === 1, "purge 前软删 1 条");
  const p = db.purge(0);
  ok((p.habit_logs || 0) === 1 && (p.habits || 0) === 1, "purge 物理清除了软删行", p);
  ok(db.stats().collections.habitLogs.deleted === 0, "purge 后无残留", db.stats().collections.habitLogs);
  db.close();
}

/* ---- 11. purge(30) 不动近期软删 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habits", []);
  ok(Object.keys(db.purge(30)).length === 0, "30 天内软删不被误清");
  db.close();
}

/* ---- 12. settings 是键值表，覆盖与删除 ---- */
{
  const db = fresh();
  db.replace("settings", { weekDims: ["健康"], weights: { week: 60, goal: 20, habit: 20 } });
  ok(db.all().settings.weights.week === 60, "settings 读回嵌套对象", db.all().settings);
  db.replace("settings", { weekDims: ["健康"] });
  ok(db.all().settings.weights === undefined, "本次没带上的 settings 键被移除");
  db.close();
}

/* ---- 13. importDump：onlyIfEmpty 只填空集合 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "mine", name: "已有习惯", group: "健康", active: true }]);
  const rep = db.importDump({
    habits: [{ id: "old", name: "旧数据习惯", group: "健康", active: true }],
    yearGoals: [{ id: "y1", text: "读 24 本书", done: false }]
  }, true);
  ok(rep.habits === "skipped", "非空集合被跳过", rep.habits);
  ok(db.all().habits.length === 1 && db.all().habits[0].id === "mine", "已有数据未被覆盖", db.all().habits);
  ok(db.all().yearGoals.length === 1, "空集合被填充", db.all().yearGoals);
  db.close();
}

/* ---- 14. 全部集合 round-trip 不丢形状 ---- */
{
  const db = fresh();
  const dump = {
    habits: [{ id: "h1", name: "跑步", group: "健康", active: true }],
    habitLogs: { h1: { "2026-09-01": 1 } },
    goals: { "2026-09": [{ id: "g1", text: "读完一本书", prio: "高", status: "", note: "" }] },
    yearGoals: [{ id: "y1", text: "读 24 本书", done: true, rating: "good", ratedAt: 1760000000000 }],
    weekScores: { "2026-W39": { 健康: 8 } },
    weekSummaries: { "2026-W39": { highlights: "好", shortcomings: "差", nextPlan: "继续", score: 8, override: true, total: 9 } },
    monthSummaries: { "2026-09": { highlights: "好", shortcomings: "差", next_plan: "继续" } },
    funEvents: [{ id: "f1", date: "2026-09-01", content: "爬了山", tags: "户外" }],
    transactions: [{ id: "t1", date: "2026-09-01", type: "out", category: "餐饮", amount: 45.5, note: "" }],
    budgets: { "2026-09": 2000 },
    pointLogs: [], shopItems: [], redemptions: [],
    settings: { weekDims: ["健康"] }
  };
  const rep = db.importDump(dump, false);
  const bad = Object.keys(rep).filter((k) => rep[k] && rep[k].error);
  ok(bad.length === 0, "14 个集合全部导入无错", bad);
  const back = db.all();
  ok(JSON.stringify(back.goals) === JSON.stringify({ "2026-09": [{ id: "g1", text: "读完一本书", prio: "高", note: "", status: "", rating: "", progress_current: 0, progress_target: 1, dueDate: "", sort_order: 0 }] }), "goals 往返一致", back.goals);
  ok(back.budgets["2026-09"] === 2000, "budgets 往返一致", back.budgets);
  ok(back.yearGoals[0].rating === "good" && back.yearGoals[0].ratedAt === 1760000000000, "yearGoals 档位与评价时间往返一致", back.yearGoals);
  ok(back.weekScores["2026-W39"].健康 === 8, "weekScores 往返一致", back.weekScores);
  ok(back.weekSummaries["2026-W39"].override === true && back.weekSummaries["2026-W39"].total === 9, "weekSummaries 手动总分与开关往返一致", back.weekSummaries);
  ok(typeof back.weekSummaries["2026-W39"].override === "boolean", "weekSummaries override 读回布尔", typeof back.weekSummaries["2026-W39"].override);
  ok(back.transactions[0].amount === 45.5, "transactions 往返一致", back.transactions);
  db.close();
}

/* ---- 加列迁移：旧库没有 archived 列，open() 必须自动补上 ----
 * 这是「改动已有表结构」最容易翻车的地方：建表用 CREATE TABLE IF NOT EXISTS，
 * 旧库不会因为改了 schema.js 就多出新列，之后的 INSERT 会直接报 no such column。 */
{
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");
  const { DatabaseSync } = require("node:sqlite");
  const f = path.join(os.tmpdir(), "life-system-old-schema-" + Date.now() + ".db");

  /* 造一个「历史版本」的库：habits 表按加列前的定义建，并塞一行老数据 */
  const old = new DatabaseSync(f);
  old.exec(`CREATE TABLE habits (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    group_name TEXT NOT NULL DEFAULT '健康',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec(`CREATE TABLE month_summaries (
    id TEXT PRIMARY KEY, ym TEXT NOT NULL UNIQUE,
    highlights TEXT NOT NULL DEFAULT '', shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec(`CREATE TABLE week_summaries (
    id TEXT PRIMARY KEY, week_key TEXT NOT NULL UNIQUE,
    highlights TEXT NOT NULL DEFAULT '', shortcomings TEXT NOT NULL DEFAULT '',
    next_plan TEXT NOT NULL DEFAULT '', score REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec(`CREATE TABLE tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, list_id TEXT NOT NULL DEFAULT 'default',
    status TEXT NOT NULL DEFAULT 'todo', due_date TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'none',
    note TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual', source_id TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '', completed_at TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
    schedule_type TEXT NOT NULL DEFAULT 'none', schedule_n INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec("INSERT INTO tasks(id,title,status) VALUES('old-task','旧周期任务','todo')");
  old.exec("INSERT INTO habits(id,name,group_name,active) VALUES('old1','旧习惯','健康',1)");
  old.close();

  const db = new LifeDb(f).open();
  ok(db.migrated.indexOf("habits.archived") >= 0, "旧库自动补上 habits.archived 列", db.migrated);
  ok(db.migrated.indexOf("habits.valid_from") >= 0 && db.migrated.indexOf("habits.valid_to") >= 0, "旧库自动补上习惯生效区间列", db.migrated);
  ok(db.migrated.indexOf("habits.schedule_type") >= 0 && db.migrated.indexOf("habits.schedule_n") >= 0, "旧库自动补上习惯排程列", db.migrated);
  ok(db.migrated.indexOf("month_summaries.score") >= 0, "旧库自动补上月总结评分列", db.migrated);
  ok(db.migrated.indexOf("week_summaries.override") >= 0 && db.migrated.indexOf("week_summaries.total") >= 0, "旧库自动补上周总结手动分列", db.migrated);
  ok(db.migrated.indexOf("tasks.end_date") >= 0, "旧库自动补上 tasks.end_date 列", db.migrated);

  const before = db.read("habits");
  ok(before.length === 1 && before[0].name === "旧习惯", "老数据仍在", before.map((h) => h.name));
  ok(before[0].archived === false, "旧行的 archived 默认为 false");
  ok(typeof before[0].archived === "boolean", "archived 读回布尔而不是 0/1", typeof before[0].archived);
  ok(before[0].schedType === "daily" && before[0].schedN === 1, "旧行没有排程 → 读回默认「每天」", before[0]);

  /* 补列之后必须能写入——这才是「迁移是否真的解决问题」的判定 */
  db.replace("habits", [
    { id: "old1", name: "旧习惯", group: "健康", active: true, archived: false },
    { id: "new1", name: "新习惯", group: "学习", active: false, archived: true }
  ]);
  const after = db.read("habits");
  ok(after.length === 2, "补列后可正常写入", after.length);
  ok(after.find((h) => h.id === "new1").archived === true, "archived=true 往返保真");
  ok(after.find((h) => h.id === "old1").archived === false, "archived=false 往返保真");
  db.replace("weekSummaries", { "2026-W39": { highlights: "好", shortcomings: "", nextPlan: "", override: true, total: 8.5 } });
  const ws = db.read("weekSummaries")["2026-W39"];
  ok(ws.override === true && ws.total === 8.5, "补列后可写入手动总分并往返保真", ws);
  const oldTask = db.read("tasks").find((t) => t.id === "old-task");
  ok(oldTask && oldTask.endDate === "", "旧任务补列后 endDate 默认空串", oldTask);
  db.replace("tasks", [{ id: "old-task", title: "旧周期任务", listId: "default", status: "todo", dueDate: "2026-12-19", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-31" }]);
  ok(db.read("tasks").find((t) => t.id === "old-task").endDate === "2026-12-31", "补列后 endDate 可写入往返");
  db.close();

  /* 幂等：再开一次不该重复 ALTER */
  const db2 = new LifeDb(f).open();
  ok(db2.migrated.length === 0, "列已存在时不再 ALTER（幂等）", db2.migrated);
  ok(db2.read("habits").length === 2, "二次打开数据不丢");
  db2.close();
  fs.unlinkSync(f);
}

/* ---- schema v18：tasks 新增 sched_extra / remind_time（P2-A 新排程类型 + 提醒时间） ----
 * 按上一版（v17，有 end_date、无两列）的 tasks 旧结构造库，open 后必须自动 ALTER 补列、
 * 旧行读出空串默认值、新字段可写入往返、再次 open 不重复 ALTER。 */
{
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");
  const { DatabaseSync } = require("node:sqlite");
  const f = path.join(os.tmpdir(), "life-system-v18-" + Date.now() + ".db");

  const old = new DatabaseSync(f);
  old.exec(`CREATE TABLE tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, list_id TEXT NOT NULL DEFAULT 'default',
    status TEXT NOT NULL DEFAULT 'todo', due_date TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'none',
    note TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual', source_id TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '', completed_at TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
    schedule_type TEXT NOT NULL DEFAULT 'none', schedule_n INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
    end_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec("INSERT INTO tasks(id,title,status,schedule_type,schedule_n) VALUES('v17-task','旧周期任务','todo','weeklyDays',1)");
  old.close();

  const db = new LifeDb(f).open();
  ok(db.migrated.indexOf("tasks.sched_extra") >= 0, "旧库自动补上 tasks.sched_extra 列", db.migrated);
  ok(db.migrated.indexOf("tasks.remind_time") >= 0, "旧库自动补上 tasks.remind_time 列", db.migrated);
  const oldRow = db.read("tasks").find((t) => t.id === "v17-task");
  ok(oldRow && oldRow.schedExtra === "" && oldRow.remindTime === "", "旧行新字段读回空串默认值", oldRow);

  db.replace("tasks", [{
    id: "v17-task", title: "旧周期任务", listId: "default", status: "todo", dueDate: "2026-12-21",
    schedType: "weeklyDays", schedN: 1, active: true, endDate: "",
    schedExtra: "1,3,5", remindTime: "09:30"
  }]);
  const back = db.read("tasks").find((t) => t.id === "v17-task");
  ok(back.schedExtra === "1,3,5" && back.remindTime === "09:30", "schedExtra / remindTime 写入往返保真", back);
  db.close();

  const db2 = new LifeDb(f).open();
  ok(db2.migrated.length === 0, "两列已存在时不再重复 ALTER（幂等）", db2.migrated);
  const back2 = db2.read("tasks").find((t) => t.id === "v17-task");
  ok(back2.schedExtra === "1,3,5" && back2.remindTime === "09:30", "二次打开新字段数据不丢", back2);
  db2.close();
  fs.unlinkSync(f);
}

/* ---- schema v19：tasks 新增 checklist（任务子项清单 JSON 文本） ----
 * 按上一版（v18，有 sched_extra / remind_time、无 checklist）的 tasks 旧结构造库，open 后必须自动 ALTER 补列、
 * 旧行读出空串默认值、新字段可写入往返、再次 open 不重复 ALTER。 */
{
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");
  const { DatabaseSync } = require("node:sqlite");
  const f = path.join(os.tmpdir(), "life-system-v19-" + Date.now() + ".db");

  const old = new DatabaseSync(f);
  old.exec(`CREATE TABLE tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, list_id TEXT NOT NULL DEFAULT 'default',
    status TEXT NOT NULL DEFAULT 'todo', due_date TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'none',
    note TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'manual', source_id TEXT NOT NULL DEFAULT '',
    created_at_user TEXT NOT NULL DEFAULT '', completed_at TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
    schedule_type TEXT NOT NULL DEFAULT 'none', schedule_n INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
    end_date TEXT NOT NULL DEFAULT '', sched_extra TEXT NOT NULL DEFAULT '', remind_time TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT
  )`);
  old.exec("INSERT INTO tasks(id,title,status,schedule_type,schedule_n) VALUES('v18-task','旧任务','todo','none',0)");
  old.close();

  const db = new LifeDb(f).open();
  ok(db.migrated.indexOf("tasks.checklist") >= 0, "旧库自动补上 tasks.checklist 列", db.migrated);
  const oldRow = db.read("tasks").find((t) => t.id === "v18-task");
  ok(oldRow && oldRow.checklist === "", "旧行 checklist 读回空串默认值", oldRow);

  const raw = JSON.stringify({ items: [{ id: "c1", text: "子项" }], done: { once: ["c1"] } });
  db.replace("tasks", [{
    id: "v18-task", title: "旧任务", listId: "default", status: "todo", dueDate: "",
    schedType: "none", schedN: 0, active: true, endDate: "", schedExtra: "", remindTime: "", checklist: raw
  }]);
  const back = db.read("tasks").find((t) => t.id === "v18-task");
  ok(back.checklist === raw, "checklist 写入往返保真", back.checklist);
  db.close();

  const db2 = new LifeDb(f).open();
  ok(db2.migrated.length === 0, "checklist 列已存在时不再重复 ALTER（幂等）", db2.migrated);
  const back2 = db2.read("tasks").find((t) => t.id === "v18-task");
  ok(back2.checklist === raw, "二次打开 checklist 数据不丢", back2.checklist);
  db2.close();
  fs.unlinkSync(f);
}

/* ---- habits.archived 在正常库里的类型往返 ---- */
{
  const db = fresh();
  db.replace("habits", [
    { id: "h1", name: "启用", group: "健康", active: true, archived: false },
    { id: "h2", name: "停用", group: "健康", active: false, archived: false, schedType: "everyN", schedN: 2 },
    { id: "h3", name: "归档", group: "学习", active: false, archived: true }
  ]);
  const rows = db.read("habits");
  ok(rows.length === 3, "三个习惯都写入", rows.length);
  ok(rows.every((r) => typeof r.archived === "boolean"), "archived 全部是布尔类型", rows.map((r) => typeof r.archived));
  ok(rows.filter((r) => r.archived).length === 1, "归档状态被正确区分");
  ok(rows.filter((r) => r.active && !r.archived).length === 1, "启用态被正确区分");
  ok(rows.find((r) => r.id === "h2").schedType === "everyN" && rows.find((r) => r.id === "h2").schedN === 2,
    "排程字段往返保真（everyN / 2）", rows.find((r) => r.id === "h2"));
  ok(typeof rows.find((r) => r.id === "h2").schedN === "number", "schedN 读回是数字不是字符串", typeof rows.find((r) => r.id === "h2").schedN);
  ok(rows.find((r) => r.id === "h1").schedType === "daily" && rows.find((r) => r.id === "h1").schedN === 1,
    "没带排程的习惯落到默认「每天」", rows.find((r) => r.id === "h1"));
  db.close();
}

/* ---- 15. 级联软删/复活必须联动 bump 子集合 rev（P1⑤：原来只 bump 父集合） ----
 * 另一标签页缓存着子集合旧 baseRev，若级联只改子表数据不涨子 rev，
 * 它会以为子集合没变，继续用旧数据 / 冲突检测失效。 */
{
  const db = fresh();
  db.replace("habits", [
    { id: "h1", name: "跑步", group: "健康", active: true },
    { id: "h2", name: "读书", group: "学习", active: true }
  ]);
  db.replace("habitLogs", {
    h1: { "2026-09-01": true, "2026-09-02": true },
    h2: { "2026-09-01": true }
  });
  const hRev0 = db.revision("habits");
  const lRev0 = db.revision("habitLogs");

  /* 整表替换去掉 h1 → 级联软删 h1 的 2 条打卡：父、子 rev 都 +1 */
  const r = db.replace("habits", [{ id: "h2", name: "读书", group: "学习", active: true }]);
  ok(r.softDeleted === 1 && r.cascaded === 2, "replace 去掉习惯级联软删 2 条打卡", r);
  ok(db.all().habitLogs.h1 === undefined && !!db.all().habitLogs.h2, "被删习惯打卡下线、另一习惯保留", db.all().habitLogs);
  ok(db.revision("habits") === hRev0 + 1, "父 habits rev +1", { before: hRev0, after: db.revision("habits") });
  ok(db.revision("habitLogs") === lRev0 + 1, "子 habitLogs rev 随级联 +1", { before: lRev0, after: db.revision("habitLogs") });
  ok(r.cascadeRevs && r.cascadeRevs.habitLogs === db.revision("habitLogs"), "返回 cascadeRevs.habitLogs 为子集合新 rev", r.cascadeRevs);

  /* 无级联变化、仅父集合改名：只 bump 父，子 rev 不动 */
  const hRev1 = db.revision("habits");
  const lRev1 = db.revision("habitLogs");
  const r2 = db.replace("habits", [{ id: "h2", name: "读书改名", group: "学习", active: true }]);
  ok(r2.cascaded === 0 && !r2.cascadeRevs, "父改名不触发级联、不返回 cascadeRevs", r2);
  ok(db.revision("habits") === hRev1 + 1, "父 habits 改名 rev +1", { before: hRev1, after: db.revision("habits") });
  ok(db.revision("habitLogs") === lRev1, "无子集合变化时 habitLogs rev 不变", { before: lRev1, now: db.revision("habitLogs") });

  /* 整表同内容重复保存：父、子 rev 都不变 */
  const hRev2 = db.revision("habits");
  const lRev2 = db.revision("habitLogs");
  const r3 = db.replace("habits", [{ id: "h2", name: "读书改名", group: "学习", active: true }]);
  ok(r3.changed === false && db.revision("habits") === hRev2 && db.revision("habitLogs") === lRev2,
    "同内容重复保存不涨任何 rev", { changed: r3.changed, habits: db.revision("habits"), habitLogs: db.revision("habitLogs") });
  db.close();
}

/* ---- 16. softDelete / restore 级联 rev（habits→habitLogs），无子女时不 bump 子 rev ---- */
{
  const db = fresh();
  db.replace("habits", [
    { id: "h1", name: "跑步", group: "健康", active: true },
    { id: "h2", name: "读书", group: "学习", active: true }
  ]);
  db.replace("habitLogs", { h1: { "2026-09-01": true, "2026-09-02": true } });
  const h0 = db.revision("habits");
  const l0 = db.revision("habitLogs");

  const sd = db.softDelete("habits", ["h1"]);
  ok(sd.softDeleted === 1 && sd.cascaded === 2, "softDelete 习惯级联 2 条打卡", sd);
  ok(db.revision("habits") === h0 + 1 && db.revision("habitLogs") === l0 + 1, "softDelete 父+子 rev 各 +1",
    { habits: db.revision("habits"), habitLogs: db.revision("habitLogs") });
  ok(sd.cascadeRevs && sd.cascadeRevs.habitLogs === db.revision("habitLogs"), "softDelete 返回 cascadeRevs", sd.cascadeRevs);
  ok(db.stats().collections.habitLogs.deleted === 2, "子表 2 行被软删", db.stats().collections.habitLogs);

  const h1r = db.revision("habits");
  const l1 = db.revision("habitLogs");
  const rs = db.restore("habits", ["h1"]);
  ok(rs.restored === 1 && rs.cascaded === 2, "restore 习惯级联复活 2 条打卡", rs);
  ok(db.revision("habits") === h1r + 1 && db.revision("habitLogs") === l1 + 1, "restore 父+子 rev 各 +1",
    { habits: db.revision("habits"), habitLogs: db.revision("habitLogs") });
  ok(rs.cascadeRevs && rs.cascadeRevs.habitLogs === db.revision("habitLogs"), "restore 返回 cascadeRevs", rs.cascadeRevs);
  ok(!!db.all().habitLogs.h1 && Object.keys(db.all().habitLogs.h1).length === 2, "子表打卡全部复活", db.all().habitLogs);

  /* 软删一个没有打卡的习惯 h2：父 rev 涨、子 habitLogs rev 绝不涨 */
  const l2 = db.revision("habitLogs");
  const sd2 = db.softDelete("habits", ["h2"]);
  ok(sd2.softDeleted === 1 && sd2.cascaded === 0 && !sd2.cascadeRevs, "无打卡习惯软删无级联、无 cascadeRevs", sd2);
  ok(db.revision("habitLogs") === l2, "无子集合变化时 habitLogs rev 不 bump", { before: l2, now: db.revision("habitLogs") });
  db.close();
}

/* ---- 16b. 级联 rev 只对 changes>0 的子集合 bump：子行已全部软删时父软删不再动子 rev ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": true, "2026-09-02": true } });
  /* 先整表替换空桶，把 h1 的两条打卡全部软删（子集合 rev 因此 +1） */
  db.replace("habitLogs", {});
  const lAfterEmpty = db.revision("habitLogs");
  ok(db.stats().collections.habitLogs.deleted === 2, "空桶替换后两条打卡均已软删", db.stats().collections.habitLogs);
  /* 再软删父习惯：级联 UPDATE 命中 0 行（deleted_at IS NULL 过滤），changes=0 */
  const sd = db.softDelete("habits", ["h1"]);
  ok(sd.softDeleted === 1, "父习惯软删 1 行", sd);
  ok(sd.cascaded === 0 && !sd.cascadeRevs, "子行已全部软删时级联 changes=0、不返回 cascadeRevs", sd);
  ok(db.revision("habitLogs") === lAfterEmpty, "changes=0 的子集合 habitLogs rev 不再 bump",
    { before: lAfterEmpty, after: db.revision("habitLogs") });
  db.close();
}

/* ---- 17. tasks→taskLogs：replace 与 softDelete 两条路径的级联 rev ---- */
{
  const db = fresh();
  db.replace("tasks", [
    { id: "t1", title: "理发", listId: "default", status: "todo", dueDate: "2026-12-19", schedType: "daily", schedN: 1, active: true }
  ]);
  db.replace("taskLogs", { t1: { "2026-12-19": true, "2026-12-20": "skip" } });
  const t0 = db.revision("tasks");
  const l0 = db.revision("taskLogs");

  const r = db.replace("tasks", []);
  ok(r.softDeleted === 1 && r.cascaded === 2, "replace tasks 级联软删 2 条 taskLogs", r);
  ok(db.revision("tasks") === t0 + 1 && db.revision("taskLogs") === l0 + 1, "replace tasks 父+子 rev 联动 +1",
    { tasks: db.revision("tasks"), taskLogs: db.revision("taskLogs") });
  ok(db.all().taskLogs.t1 === undefined, "taskLogs 随任务下线", db.all().taskLogs);

  db.replace("tasks", [{ id: "t2", title: "健身", listId: "default", status: "todo", dueDate: "" }]);
  db.replace("taskLogs", { t2: { "2026-12-21": true } });
  const t1 = db.revision("tasks");
  const l1 = db.revision("taskLogs");
  const sd = db.softDelete("tasks", ["t2"]);
  ok(sd.cascaded === 1 && db.revision("tasks") === t1 + 1 && db.revision("taskLogs") === l1 + 1,
    "softDelete tasks 级联 taskLogs rev +1", sd);
  db.close();
}

/* ---- 18. shopItems→redemptions：replace 与 softDelete 两条路径的级联 rev ---- */
{
  const db = fresh();
  db.replace("shopItems", [{ id: "s1", name: "奶茶", cost: 10, cat: "放松" }]);
  db.replace("redemptions", [{ id: "r1", itemId: "s1", date: "2026-09-01", name: "奶茶", cost: 10 }]);
  const s0 = db.revision("shopItems");
  const r0 = db.revision("redemptions");

  const rep = db.replace("shopItems", []);
  ok(rep.softDeleted === 1 && rep.cascaded === 1, "replace shopItems 级联软删 1 条 redemptions", rep);
  ok(db.revision("shopItems") === s0 + 1 && db.revision("redemptions") === r0 + 1, "replace shopItems 父+子 rev 联动 +1",
    { shopItems: db.revision("shopItems"), redemptions: db.revision("redemptions") });
  ok(db.all().redemptions.length === 0, "兑换记录随商品下线", db.all().redemptions);

  db.replace("shopItems", [{ id: "s2", name: "咖啡", cost: 15, cat: "放松" }]);
  db.replace("redemptions", [{ id: "r2", itemId: "s2", date: "2026-09-02", name: "咖啡", cost: 15 }]);
  const s1 = db.revision("shopItems");
  const r1 = db.revision("redemptions");
  const sd = db.softDelete("shopItems", ["s2"]);
  ok(sd.cascaded === 1 && db.revision("shopItems") === s1 + 1 && db.revision("redemptions") === r1 + 1,
    "softDelete shopItems 级联 redemptions rev +1", sd);
  db.close();
}

/* ---- 19. revisions() 返回的子集合值与 revision(childKey) 一致（含级联后） ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": true } });
  db.replace("tasks", [{ id: "t1", title: "理发", listId: "default", status: "todo", dueDate: "" }]);
  db.replace("taskLogs", { t1: { "2026-12-21": true } });
  db.replace("shopItems", [{ id: "s1", name: "奶茶", cost: 10, cat: "放松" }]);
  db.replace("redemptions", [{ id: "r1", itemId: "s1", date: "2026-09-01", name: "奶茶", cost: 10 }]);

  const revs = db.revisions();
  for (const k of ["habits", "habitLogs", "tasks", "taskLogs", "shopItems", "redemptions"]) {
    ok(revs[k] === db.revision(k), "revisions()[" + k + "] 与 revision() 一致", { revs: revs[k], one: db.revision(k) });
  }
  db.softDelete("habits", ["h1"]);
  const revs2 = db.revisions();
  ok(revs2.habits === db.revision("habits") && revs2.habitLogs === db.revision("habitLogs"),
    "级联后 revisions() 同步反映父与子集合新 rev", revs2);
  db.close();
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

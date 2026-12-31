/* store.test.js — store.importAll 数据校验单元测试（node 直跑，mock localStorage）
 * 运行：node store.test.js
 */
"use strict";

/* mock localStorage（内存版） */
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
  clear: () => { for (const k in mem) delete mem[k]; }
};
global.window = global; // store.js 的 IIFE 挂到 global
global.Logger = { debug(){}, info(){}, warn(){}, error(){}, setLevel(){} };

require("../js/core/rules-config.js");
require("../js/domain/tasks.js");
require("../js/data/store.js");
const Store = global.Store;
const Tasks = global.Tasks;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function throws(fn) { try { fn(); return false; } catch (e) { return true; } }

/* ---- 0. 主题设置兼容旧数据与非法值 ---- */
ok(Store.load("settings").theme === "light", "旧设置默认使用浅色主题");
Store.importAll({ habits: [], settings: { theme: "dark" } });
ok(Store.load("settings").theme === "dark", "合法深色主题可导入");
Store.importAll({ habits: [], settings: { theme: "graphite" } });
ok(Store.load("settings").theme === "graphite", "合法石墨主题可导入");
Store.importAll({ habits: [], settings: { theme: "sepia" } });
ok(Store.load("settings").theme === "light", "非法主题值回退为浅色");
ok(Array.isArray(Store.load("tasks")) && Store.load("taskLists")[0].id === "default", "任务集合与默认清单存在");
ok(Store.importAll({ habits: [], tasks: [{ id: "t1", title: "任务", status: "todo" }], taskLists: [{ id: "default", name: "我的任务" }] }), "任务和清单备份导入");
ok(Store.previewImport({ habits: [], tasks: [{ id: "t1", title: "任务", status: "invalid" }] }).ok === false, "任务非法状态被拒绝");
ok(Store.previewImport({ habits: [] }).ok, "旧备份缺少任务集合仍兼容");
/* ---- 1. 合法数据导入成功并写入 ---- */
const good = {
  habits: [{ id: "h1", name: "早睡", group: "健康", active: true }],
  habitLogs: { h1: { "2026-09-01": true } },
  transactions: [{ id: "t1", date: "2026-09-01", type: "out", category: "餐饮", amount: 45.5, note: "" }],
  budgets: { "2026-09": 2000 },
  settings: { weekDims: ["健康"], outCats: ["餐饮"], inCats: ["工资"], weights: { week: 60, goal: 20, habit: 20 } }
};
ok(Store.importAll(good) === true, "合法数据导入成功");
ok(JSON.parse(mem["ls_habits"])[0].id === "h1", "habits 已写入 localStorage");
ok(JSON.parse(mem["ls_transactions"])[0].amount === 45.5, "transactions 已写入");

/* ---- 2. 缺 habits → 拒绝 ---- */
ok(throws(() => Store.importAll({ transactions: [] })), "缺 habits 被拒绝");

/* ---- 3. transactions 字段类型错误 → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [], transactions: [{ id: "t", date: 12345, type: "out", amount: "10" }] })), "transactions 字段类型错误被拒绝");

/* ---- 4. habits 元素缺 id/name → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [{ group: "健康" }] })), "habits 元素缺 id/name 被拒绝");

/* ---- 5. 对象型 key 传成数组 → 拒绝 ---- */
ok(throws(() => Store.importAll({ habits: [], goals: [] })), "goals 传数组被拒绝");

/* ---- 6. 非对象数据 → 拒绝 ---- */
ok(throws(() => Store.importAll(null)), "null 被拒绝");
ok(throws(() => Store.importAll("x")), "字符串被拒绝");

/* ---- 7. yearGoals：新增键，老备份缺省可导入；存在则须为数组且元素有 id/text ---- */
ok(Store.importAll({ habits: [] }) === true, "老备份（无 yearGoals 键）仍可导入");
ok(throws(() => Store.importAll({ habits: [], yearGoals: {} })), "yearGoals 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], yearGoals: [{ id: "y" }] })), "yearGoals 元素缺 text 被拒绝");
const withYg = { habits: [], yearGoals: [{ id: "y1", text: "读完 24 本书", done: true }] };
ok(Store.importAll(withYg) === true, "合法 yearGoals 导入成功");
ok(JSON.parse(mem["ls_yearGoals"])[0].text === "读完 24 本书", "yearGoals 已写入 localStorage");

/* ---- 8b. actions：旧备份兼容、字段校验与写入 ---- */
ok(Store.importAll({ habits: [] }) === true, "老备份（无 actions 键）仍可导入");
const withActions = {
  habits: [],
  actions: [{ id: "a1", title: "预约体检", status: "next", dueDate: "2026-10-10", source: "manual" }]
};
ok(Store.importAll(withActions) === true, "合法 actions 导入成功");
ok(JSON.parse(mem["ls_actions"])[0].title === "预约体检", "actions 已写入 localStorage");
ok(throws(() => Store.importAll({ habits: [], actions: {} })), "actions 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], actions: [{ id: "a1", title: "x", status: "bad" }] })), "actions 非法状态被拒绝");

/* ---- 8. 积分三键默认值 ---- */
ok(Array.isArray(Store.defaults.pointLogs) && Store.defaults.pointLogs.length === 0, "pointLogs 默认空数组");
ok(Array.isArray(Store.defaults.shopItems) && Array.isArray(Store.defaults.redemptions), "shopItems/redemptions 默认空数组");

/* ---- 9. 积分三键必须为数组 ---- */
ok(throws(() => Store.importAll({ habits: [], pointLogs: {} })), "pointLogs 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: {} })), "shopItems 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], redemptions: {} })), "redemptions 传对象被拒绝");

/* ---- 10. pointLogs / shopItems 元素字段校验 ---- */
ok(throws(() => Store.importAll({ habits: [], pointLogs: [{ points: 5 }] })), "pointLogs 元素缺 source 被拒绝");
ok(throws(() => Store.importAll({ habits: [], pointLogs: [{ source: "checkin", points: "1" }] })), "pointLogs points 非数字被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: [{ cost: 10 }] })), "shopItems 元素缺 name 被拒绝");
ok(throws(() => Store.importAll({ habits: [], shopItems: [{ name: "奶茶", cost: "10" }] })), "shopItems cost 非数字被拒绝");

/* ---- 11. 合法积分三键导入并写入 ---- */
const withShop = {
  habits: [],
  pointLogs: [{ id: "p1", date: "2026-09-27", kind: "earn", source: "checkin", points: 1, ref: "h1@2026-09-27", note: "" }],
  shopItems: [{ id: "d-milktea", name: "奶茶", cost: 10, cat: "放松" }],
  redemptions: [{ id: "r1", date: "2026-09-27", itemId: "d-milktea", name: "奶茶", cost: 10 }]
};
ok(Store.importAll(withShop) === true, "合法积分三键导入成功");
ok(JSON.parse(mem["ls_pointLogs"])[0].source === "checkin", "pointLogs 已写入 localStorage");
ok(JSON.parse(mem["ls_shopItems"])[0].cost === 10, "shopItems 已写入 localStorage");
ok(JSON.parse(mem["ls_redemptions"])[0].itemId === "d-milktea", "redemptions 已写入 localStorage");
const preview = Store.previewImport({ habits: [{ id: "h1", name: "跑步" }], monthSummaries: { "2026-01": {} } });
ok(preview.ok && preview.counts.habits === 1 && preview.counts.monthSummaries === 1, "备份导入可先预览集合数量");

/* ---- 12. 健康四集合校验、缺失集合提示与导出结构版本 ---- */
ok(throws(() => Store.importAll({ habits: [], bodyMetrics: {} })), "bodyMetrics 传对象被拒绝");
ok(throws(() => Store.importAll({ habits: [], workouts: [{ date: "2026-09-01" }] })), "workouts 元素缺 id 被拒绝");
ok(throws(() => Store.importAll({ habits: [], bodyChecks: [{ id: "c1", date: 20260901 }] })), "bodyChecks 日期非字符串被拒绝");
ok(throws(() => Store.importAll({ habits: [], injuries: [{ id: "i1", startedDate: "2026-01-01", endedDate: 5 }] })), "injuries 结束日期非字符串被拒绝");
ok(Store.importAll({
  habits: [],
  bodyMetrics: [{ id: "b1", date: "2026-09-01", weight: 78 }],
  workouts: [{ id: "w1", date: "2026-09-01", type: "蹲", minutes: 45 }],
  bodyChecks: [{ id: "c1", date: "2026-09-01", label: "尿酸", value: 420 }],
  injuries: [{ id: "i1", part: "右踝", startedDate: "2026-01-01", endedDate: "" }]
}) === true, "合法健康四集合导入成功");
const missingPreview = Store.previewImport({ habits: [] });
ok(missingPreview.ok && missingPreview.missing.includes("bodyMetrics") && missingPreview.missing.includes("settings"), "预览列出备份里缺失的集合", missingPreview.missing);
ok(Store.exportAll().schemaVersion === global.RULES.SCHEMA_VERSION, "导出备份带结构版本号");

/* ---- 13. validateDump：tasks endDate / 排程字段 + taskLogs 例外值 ---- */
const p1ValidDump = {
  habits: [],
  tasks: [{ id: "t1", title: "每天", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: "2026-12-19", endDate: "2026-12-31" }],
  taskLogs: { t1: { "2026-12-20": "skip", "2026-12-21": "moved:2027-01-05", "2026-12-22": true, "2026-12-23": "done" } }
};
ok(Store.previewImport(p1ValidDump).ok, "合法 endDate 与 taskLogs 例外值通过");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "单次", status: "todo", schedType: "none", endDate: "2026-12-31" }] }).errors.some((e) => e.includes("单次任务不能设置 endDate")), "单次任务带 endDate 报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "x", status: "todo", schedType: "daily", endDate: "2026-13-01" }] }).errors.some((e) => e.includes("endDate 必须是合法日期")), "endDate 非法格式报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "x", status: "todo", schedType: "daily", dueDate: "2026-12-31", endDate: "2026-12-20" }] }).errors.some((e) => e.includes("endDate 不能早于 dueDate")), "endDate 早于 dueDate 报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "x", status: "todo", schedType: "bad" }] }).errors.some((e) => e.includes("schedType 非法")), "schedType 非法报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "x", status: "todo", schedType: "daily", schedN: "2" }] }).errors.some((e) => e.includes("schedN 必须是数字")), "schedN 非数字报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "s", title: "x", status: "todo", schedType: "daily", active: "yes" }] }).errors.some((e) => e.includes("active 必须是布尔值")), "active 非布尔报错");
ok(Store.previewImport({ habits: [], taskLogs: { t1: { "2026-13-01": true } } }).errors.some((e) => e.includes("日期键非法")), "taskLogs 非法日期键报错");
ok(Store.previewImport({ habits: [], taskLogs: { t1: { "2026-12-20": false } } }).errors.some((e) => e.includes("值非法")), "taskLogs false 值报错");
ok(Store.previewImport({ habits: [], taskLogs: { t1: { "2026-12-20": 1 } } }).errors.some((e) => e.includes("值非法")), "taskLogs 数字值报错");
ok(Store.previewImport({ habits: [], taskLogs: { t1: { "2026-12-20": "moved:bad" } } }).errors.some((e) => e.includes("值非法")), "taskLogs moved 坏日期报错");
ok(Store.previewImport({ habits: [], taskLogs: { t1: [] } }).errors.some((e) => e.includes("必须是对象")), "taskLogs bucket 非对象报错");
ok(Store.previewImport({ habits: [], tasks: [
  { id: "a", title: "a", status: "todo", schedType: "daily", endDate: "" },
  { id: "b", title: "b", status: "todo", schedType: "daily" }
] }).ok, "空串 endDate 与缺字段通过");

/* ---- 14. P1⑥ 三层校验统一：schedN 按类型范围 / 整数、周期 status 脏值、锚点回退 createdAt ---- */
const taskErr = (task) => Store.previewImport({ habits: [], tasks: [task] }).errors || [];
const hasTaskErr = (task, kw) => taskErr(task).some((e) => e.includes(kw));
const baseTask = (extra) => Object.assign({ id: "x", title: "t", status: "todo" }, extra);
/* 越界 / 非整数：显式非法值必须报错（旧备份缺 schedN 不报错，见下） */
ok(hasTaskErr(baseTask({ schedType: "everyN", schedN: 1 }), "schedN"), "everyN schedN=1 越界报错");
ok(hasTaskErr(baseTask({ schedType: "everyN", schedN: 1 }), "超出范围"), "everyN schedN=1 文案含超出范围");
ok(hasTaskErr(baseTask({ schedType: "weekly", schedN: 8 }), "schedN"), "weekly schedN=8 越界报错");
ok(hasTaskErr(baseTask({ schedType: "weeklyOn", schedN: 0 }), "schedN"), "weeklyOn schedN=0 越界报错");
ok(hasTaskErr(baseTask({ schedType: "monthly", schedN: 13 }), "schedN"), "monthly schedN=13 越界报错");
ok(hasTaskErr(baseTask({ schedType: "everyN", schedN: 1.5 }), "schedN"), "everyN schedN=1.5 非整数报错");
ok(hasTaskErr(baseTask({ schedType: "monthly", schedN: "13" }), "schedN 必须是数字"), "周期 schedN 非数字字符串报错");
/* 合法边界值全部通过 */
[["everyN", 2], ["everyN", 365], ["weekly", 1], ["weekly", 7], ["weeklyOn", 1], ["weeklyOn", 7], ["monthly", 1], ["monthly", 12]].forEach(([ty, n]) => {
  ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: ty, schedN: n })] }).ok, "合法边界 " + ty + "=" + n + " 通过");
});
/* 缺省兼容：周期缺 schedN 按 def、旧备份缺 schedType/schedN 按单次、active 缺省 */
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "weekly" })] }).ok, "周期任务缺 schedN 按缺省不报错");
ok(Store.previewImport({ habits: [], tasks: [{ id: "old", title: "旧单次", status: "done" }] }).ok, "旧备份缺 schedType/schedN 按单次合法");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "weekly", schedN: 1 })] }).ok, "active 缺省允许");
/* 周期 status 脏值：done/inbox/doing 导入即拒（P0① 不回归）；todo/archived 合法 */
["done", "inbox", "doing"].forEach((s) => {
  ok(hasTaskErr(baseTask({ schedType: "weekly", schedN: 1, status: s }), "周期任务 status 非法"), "周期 status=" + s + " 导入报错");
});
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "weekly", schedN: 1, status: "archived", active: false })] }).ok, "周期 archived 合法");
/* endDate 锚点：无 dueDate 时回退 createdAt；dueDate 非法格式报错 */
ok(hasTaskErr(baseTask({ schedType: "monthly", schedN: 1, createdAt: "2026-12-10", endDate: "2026-12-01" }), "endDate 不能早于 dueDate"), "无 dueDate 时锚点回退 createdAt 校验 endDate");
ok(hasTaskErr(baseTask({ schedType: "none", dueDate: "2026-13-40" }), "dueDate"), "dueDate 非法格式报错");

/* ---- 15. P2-A：schedExtra / remindTime 与四种新排程类型导入校验（store.validateDump 走 domain 唯一来源） ---- */
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "weeklyDays", schedN: 1, schedExtra: "1,3,5", dueDate: "2026-12-21" })] }).ok, "weeklyDays 合法 1,3,5 通过");
ok(hasTaskErr(baseTask({ schedType: "weeklyDays", schedExtra: "" }), "schedExtra"), "weeklyDays 空 extra 报错");
ok(hasTaskErr(baseTask({ schedType: "weeklyDays", schedExtra: "1,8" }), "schedExtra"), "weeklyDays 越界星期 8 报错");
ok(hasTaskErr(baseTask({ schedType: "weeklyDays", schedExtra: "abc" }), "schedExtra"), "weeklyDays 乱码报错");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "monthlyWeekday", schedN: 2, schedExtra: "5", dueDate: "2026-12-01" })] }).ok, "monthlyWeekday n=2 extra=5 通过");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "monthlyWeekday", schedN: 5, schedExtra: "3" })] }).ok, "monthlyWeekday n=5（最后一个）通过");
ok(hasTaskErr(baseTask({ schedType: "monthlyWeekday", schedN: 6, schedExtra: "3" }), "schedN"), "monthlyWeekday n=6 越界报错");
ok(hasTaskErr(baseTask({ schedType: "monthlyWeekday", schedN: 2, schedExtra: "9" }), "schedExtra"), "monthlyWeekday extra=9 报错");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "yearly", dueDate: "2026-12-21" })] }).ok, "yearly 无 extra 通过");
ok(hasTaskErr(baseTask({ schedType: "yearly", schedExtra: "x" }), "schedExtra"), "yearly 带 extra 报 extra_not_allowed");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "lunarYearly", schedExtra: "8-15", dueDate: "2026-09-25" })] }).ok, "lunarYearly 8-15 通过");
ok(hasTaskErr(baseTask({ schedType: "lunarYearly", schedExtra: "13-1" }), "schedExtra"), "lunarYearly 月 13 报错");
ok(hasTaskErr(baseTask({ schedType: "lunarYearly", schedExtra: "8-31" }), "schedExtra"), "lunarYearly 日 31 报错");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "none", remindTime: "09:30" })] }).ok, "remindTime 09:30 通过");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "none", remindTime: "" })] }).ok, "remindTime 空串（清除）通过");
ok(hasTaskErr(baseTask({ schedType: "none", remindTime: "25:00" }), "remindTime"), "remindTime 25:00 报错");
ok(hasTaskErr(baseTask({ schedType: "none", remindTime: "9:30" }), "remindTime"), "remindTime 9:30 非两位报错");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ schedType: "weeklyOn", schedN: 3 })] }).ok, "旧备份周期任务无 schedExtra/remindTime 兼容");
/* 子任务清单 checklist：合法 JSON 对象字符串通过，非法 JSON / 畸形结构 / 未知 id 拒绝，缺省兼容 */
const ckGood = JSON.stringify({ items: [{ id: "c1", text: "第一步" }, { id: "c2", text: "第二步" }], done: { once: ["c1"] } });
ok(Store.previewImport({ habits: [], tasks: [baseTask({ checklist: ckGood })] }).ok, "合法 checklist 字符串通过");
ok(Store.previewImport({ habits: [], tasks: [baseTask({ checklist: "" })] }).ok, "空串 checklist 通过");
ok(Store.previewImport({ habits: [], tasks: [baseTask({})] }).ok, "缺省 checklist 兼容");
ok(hasTaskErr(baseTask({ checklist: "{坏 json" }), "checklist 非法"), "checklist 非法 JSON 报错");
ok(hasTaskErr(baseTask({ checklist: JSON.stringify({ items: [{ id: "c1", text: "" }] }) }), "checklist 非法"), "checklist 缺文字报错");
ok(hasTaskErr(baseTask({ checklist: JSON.stringify({ items: [{ id: "c1", text: "一" }], done: { once: ["不存在"] } }) }), "checklist 非法"), "checklist done 引用未知 id 报错");

/* ---- 16. P2-E 三层校验一致（domain.tasks ↔ store.validateDump）：同一非法载荷两层都拒、合法都过 ---- */
const crossInvalid = [
  { id: "c1", title: "x", status: "todo", schedType: "everyN", schedN: 1 },
  { id: "c2", title: "x", status: "todo", schedType: "weekly", schedN: 8 },
  { id: "c3", title: "x", status: "todo", schedType: "weeklyDays", schedExtra: "1,8" },
  { id: "c4", title: "x", status: "todo", schedType: "monthlyWeekday", schedN: 6, schedExtra: "3" },
  { id: "c5", title: "x", status: "todo", schedType: "yearly", schedExtra: "x" },
  { id: "c6", title: "x", status: "todo", schedType: "lunarYearly", schedExtra: "13-1" },
  { id: "c7", title: "x", status: "todo", schedType: "none", remindTime: "25:00" },
  { id: "c8", title: "x", schedType: "weekly", schedN: 1, status: "done" },
  { id: "c9", title: "x", status: "todo", schedType: "none", endDate: "2026-12-31" },
  { id: "c10", title: "x", status: "todo", schedType: "none", checklist: "{坏" }
];
crossInvalid.forEach((t) => {
  const domainErrs = Tasks.taskFieldErrors(t);
  ok(domainErrs.length > 0, "domain 层拦截非法任务 " + t.id, domainErrs.map((e) => e.code));
  const preview = Store.previewImport({ habits: [], tasks: [t] });
  ok(preview.ok === false, "store.validateDump 同样拒绝 " + t.id, preview.errors);
});
const crossValid = [
  { id: "v1", title: "x", status: "todo", schedType: "weeklyDays", schedN: 1, schedExtra: "1,3,5", dueDate: "2026-12-21" },
  { id: "v2", title: "x", status: "todo", schedType: "monthlyWeekday", schedN: 5, schedExtra: "3", dueDate: "2026-12-01" },
  { id: "v3", title: "x", status: "todo", schedType: "lunarYearly", schedExtra: "8-15", dueDate: "2026-09-25" },
  { id: "v4", title: "x", status: "todo", schedType: "none", remindTime: "09:30" },
  { id: "v5", title: "x", status: "todo", schedType: "weekly", schedN: 2, active: true },
  { id: "v6", title: "x", status: "todo", schedType: "none", checklist: ckGood }
];
crossValid.forEach((t) => {
  ok(Tasks.taskFieldErrors(t).length === 0, "domain 层放行合法任务 " + t.id);
  ok(Store.previewImport({ habits: [], tasks: [t] }).ok === true, "store.validateDump 同样放行 " + t.id);
});

async function verifyTaskMigration() {
  Store.save("actions", [{ id: "m1", title: "旧行动", status: "next", source: "goal", sourceId: "g1" }]);
  Store.save("tasks", []); Store.save("taskLists", Store.defaults.taskLists);
  Store.save("settings", Object.assign({}, Store.load("settings"), { actionsMigratedToTasks: false }));
  await Store.migrateActionsToTasks({ migrateActions: require("../js/domain/tasks.js").migrateActions });
  ok(Store.load("tasks").some(t => t.id === "m1" && t.status === "todo" && t.sourceId === "g1"), "旧行动迁移为待办并保留来源");
  ok(Store.load("actions").some(a => a.id === "m1"), "迁移不删除原行动");
  const count = Store.load("tasks").length;
  await Store.migrateActionsToTasks({ migrateActions: require("../js/domain/tasks.js").migrateActions });
  ok(Store.load("tasks").length === count, "重复迁移不创建副本");
  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  if (fail) process.exitCode = 1;
}
verifyTaskMigration().catch(e => { console.error(e); process.exitCode = 1; });

/* daily-brief.test.js — 每日早报 / 晚报 / 周报 + 逾期顺延 + 自动存档 的单元测试（node 直跑）
 * 运行：node tests/daily-brief.test.js
 * 全程用内存库（+ 一个临时文件库跑 CLI）+ 系统临时目录；不碰真实数据库、不发网络请求。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

require("../js/core/rules-config.js");
const { LifeDb } = require("../db/index.js");
const DB = require("../tools/daily-brief.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function len(s) { return Array.from(String(s)).length; }

const ROOT = path.join(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "daily-brief-"));
const TODAY = "2026-12-26";   /* 周六 */
const TOMORROW = "2026-12-27"; /* 周日 */
const WEEK = "2026-W52";

function freshDb() { return new LifeDb(":memory:").open(); }

/* 造一份「今天有内容」的库 */
function seed(db) {
  db.replace("habits", [
    { id: "h1", name: "早起", active: true },
    { id: "h2", name: "阅读", active: true }
  ]);
  db.replace("habitLogs", {
    h1: { "2026-12-21": true, "2026-12-22": true, "2026-12-26": true },
    h2: { "2026-12-21": true }
  });
  db.replace("tasks", [
    { id: "t1", title: "改简历", status: "todo", dueDate: "2026-12-25", listId: "default" },
    { id: "t2", title: "写周报", status: "todo", dueDate: "2026-12-26", priority: "high", remindTime: "14:00", listId: "default" },
    { id: "t3", title: "买礼物", status: "todo", dueDate: "2026-12-27", listId: "default" },
    { id: "t4", title: "背单词", status: "done", completedAt: "2026-12-26T10:00:00", listId: "default" },
    { id: "t5", title: "旧任务", status: "archived", dueDate: "2026-12-20" },
    { id: "t6", title: "准备答辩", status: "doing", dueDate: "2026-12-25" },
    { id: "t7", title: "喝水", status: "todo", schedType: "daily", active: true, dueDate: "2026-12-20" },
    { id: "t8", title: "周日整理", status: "todo", schedType: "weeklyOn", schedN: 7, active: true, dueDate: "2026-12-20" },
    { id: "t9", title: "周六复盘", status: "todo", schedType: "weeklyOn", schedN: 6, active: true, dueDate: "2026-12-19" }
  ]);
  db.replace("taskLogs", {
    t7: { "2026-12-24": true },
    t9: { "2026-12-26": true }
  });
  db.replace("anniversaries", [
    { id: "a1", name: "爸爸的生日", type: "birthday", month: 12, day: 29 },
    { id: "a2", name: "Lulu 的生日", type: "birthday", month: 3, day: 5 },
    { id: "a3", name: "奶奶的生日", type: "birthday", lunar: true, year: 1950, month: 11, day: 20 } // 农历十一月二十 = 2026-12-28
  ]);
  db.replace("budgets", { "2026-12": 3000 });
  db.replace("transactions", [
    { id: "x1", date: "2026-12-26", type: "out", category: "餐饮", amount: 52, note: "午饭" },
    { id: "x2", date: "2026-12-26", type: "out", category: "交通", amount: 6, note: "地铁" },
    { id: "x3", date: "2026-12-22", type: "out", category: "餐饮", amount: 100, note: "" },
    { id: "x4", date: "2026-12-21", type: "in", category: "工资", amount: 1000, note: "" }
  ]);
  db.replace("bodyMetrics", [{ id: "b1", date: "2026-12-26", weight: 77.5 }]);
  db.replace("workouts", [{ id: "w1", date: "2026-12-26", minutes: 40, type: "胸" }]);
  return db;
}

/* ---- 1. 参数解析 ---- */
{
  console.log("参数解析");
  const a = DB.parseArgs(["morning"]);
  ok(a.cmd === "morning" && a.rollover === false && a.noSave === false, "morning 默认不带 rollover");
  ok(/life-system\.db$/.test(a.db), "默认数据库路径指向 db/life-system.db", a.db);
  const b = DB.parseArgs(["morning", "--rollover", "--date", "2026-12-26"]);
  ok(b.rollover === true && b.date === "2026-12-26", "--rollover 与 --date 解析");
  const c = DB.parseArgs(["week", "--last", "--json", "--no-save"]);
  ok(c.last === true && c.json === true && c.noSave === true, "week --last / --json / --no-save 解析");
  let threw = false;
  try { DB.parseArgs(["morning", "--date", "2026-02-30"]); } catch (e) { threw = /合法日期/.test(e.message); }
  ok(threw, "--date 非法日期报错");
  threw = false;
  try { DB.parseArgs(["week", "--week", "2026-52"]); } catch (e) { threw = /YYYY-Www/.test(e.message); }
  ok(threw, "--week 格式报错");
  threw = false;
  try { DB.parseArgs(["morning", "--wat"]); } catch (e) { threw = /未知参数/.test(e.message); }
  ok(threw, "未知参数报错");
  threw = false;
  try { DB.parseArgs(["morning", "--date"]); } catch (e) { threw = /缺值/.test(e.message); }
  ok(threw, "--date 缺值报错");
}

/* ---- 2. compose：超长裁剪 ---- */
{
  console.log("compose 字数控制");
  const items = Array.from({ length: 20 }, (_, i) => "任务" + i);
  const t = DB.compose("头", [{ label: "清单：", items: items }], "尾", 40);
  ok(len(t) <= 40, "超长时裁到 limit 以内", len(t));
  ok(/等20项/.test(t) || /…$/.test(t), "被裁的清单带「等N项」标记", t);
}

/* ---- 3. 早报：内容、字数、字段 ---- */
{
  console.log("早报（不顺延）");
  const db = seed(freshDb());
  const store = db.all();
  const r = DB.buildMorning(store, TODAY, {});
  const t = r.text;
  ok(t.startsWith("12月26日 周六"), "首行是日期 + 星期", t.split("\n")[0]);
  ok(len(t) <= DB.MORNING_LIMIT, "整条 ≤ 200 字", len(t));
  ok(/已逾期：.*改简历.*准备答辩/.test(t), "逾期单次任务列在「已逾期」", t);
  ok(/今日任务：.*写周报（14:00）\[高\].*喝水/.test(t), "今日任务含提醒时间 / 高优先级 / 周期任务", t);
  ok(!/今日任务：.*改简历/.test(t), "逾期任务不重复出现在今日任务", t);
  ok(/今日习惯（1\/2）：.*早起✅.*阅读/.test(t), "习惯打卡状态标 ✅", t);
  ok(/倒数日：.*爸爸的生日 3天后/.test(t), "3 天内倒数日", t);
  ok(/倒数日：.*奶奶的生日 2天后/.test(t), "农历倒数日也能算（脚本自己挂了 global.Lunar）", t);
  ok(/本月已花 ¥158 \/ 预算 ¥3000/.test(t), "本月支出 / 预算", t);
  ok(r.facts.rolled.length === 0 && r.facts.overdue.length === 2, "facts.overdue 记了 2 条", r.facts.overdue);
  ok(r.facts.habits.due === 2 && r.facts.habits.done === 1, "facts.habits 1/2", r.facts.habits);
  db.close();
}

/* ---- 4. 早报 + 逾期顺延 ---- */
{
  console.log("早报 + 逾期顺延");
  const db = seed(freshDb());
  const dir = path.join(TMP, "rollover");
  const r1 = DB.runMorning({ db: db, briefsDir: dir, day: TODAY, rollover: true, noSave: false });
  ok(r1.rolled.length === 2, "顺延了 2 条单次逾期任务", r1.rolled);
  ok(/逾期没做完（已顺延）：.*改简历.*准备答辩/.test(r1.text), "文案说明已顺延", r1.text);
  ok(!/已逾期：/.test(r1.text), "顺延后不再出现「已逾期」", r1.text);
  const t1 = db.read("tasks").find((t) => t.id === "t1");
  const t6 = db.read("tasks").find((t) => t.id === "t6");
  const t7 = db.read("tasks").find((t) => t.id === "t7");
  const t3 = db.read("tasks").find((t) => t.id === "t3");
  const t5 = db.read("tasks").find((t) => t.id === "t5");
  ok(t1.dueDate === TODAY && t6.dueDate === TODAY, "逾期任务 dueDate 改成今天", { t1: t1.dueDate, t6: t6.dueDate });
  ok(t7.dueDate === "2026-12-20", "周期任务的锚点 dueDate 不动", t7.dueDate);
  ok(t3.dueDate === TOMORROW && t5.dueDate === "2026-12-20", "未到期 / 已归档任务不动", { t3: t3.dueDate, t5: t5.dueDate });
  ok(t1.status === "todo" && t6.status === "doing", "顺延不改状态", { t1: t1.status, t6: t6.status });

  const r2 = DB.runMorning({ db: db, briefsDir: dir, day: TODAY, rollover: true, noSave: true });
  ok(r2.rolled.length === 0, "第二次顺延没有新任务（幂等）", r2.rolled);
  ok(/今日任务：.*改简历/.test(r2.text), "顺延后的任务进入今日任务", r2.text);
  ok(r2.archived === null, "--no-save 不写存档");
  db.close();
}

/* ---- 5. --no-save 预演不改库、不写文件 ---- */
{
  console.log("--no-save 预演");
  const db = seed(freshDb());
  const dir = path.join(TMP, "nosave");
  const r = DB.runMorning({ db: db, briefsDir: dir, day: TODAY, rollover: true, noSave: true });
  ok(r.rolled.length === 0, "--no-save 时 --rollover 不生效", r.rolled);
  ok(db.read("tasks").find((t) => t.id === "t1").dueDate === "2026-12-25", "预演不改 dueDate");
  ok(!fs.existsSync(dir), "预演不建存档目录");
  db.close();
}

/* ---- 6. 晚报 ---- */
{
  console.log("晚报");
  const db = seed(freshDb());
  const store = db.all();
  const r = DB.buildEvening(store, TODAY);
  const t = r.text;
  ok(t.startsWith("12月26日 周六 晚报"), "首行是日期 + 晚报", t.split("\n")[0]);
  ok(len(t) <= DB.EVENING_LIMIT, "整条 ≤ 250 字", len(t));
  ok(/今天完成：.*背单词/.test(t) && /今天完成：.*周六复盘/.test(t), "单次 + 周期任务完成都算今天完成", t);
  ok(/习惯打卡：1\/2（没打卡：阅读）/.test(t), "习惯 1/2 并点名没打卡的", t);
  ok(/今天记了：支出 ¥58（2 笔）.*体重 77\.5kg.*训练 1 次 40 分钟/.test(t), "记账 / 体重 / 训练摘要", t);
  ok(/今天没做完：.*改简历.*准备答辩.*写周报（14:00）\[高\].*喝水/.test(t), "没做完的列出来", t);
  ok(/明天任务：.*买礼物.*喝水.*周日整理/.test(t), "明天任务含单次到期 + 明天该做的周期任务", t);
  ok(!/明天任务：.*周六复盘/.test(t), "今天已完成的周期任务不排到明天", t);
  ok(/明天习惯：早起、阅读/.test(t), "明天该做的习惯", t);
  ok(/倒数日：.*奶奶的生日 2天后.*爸爸的生日 3天后/.test(t), "明天 / 3 天内的倒数日", t);
  ok(/晚安，早点休息。$/.test(t), "末尾有一句收尾", t.split("\n").pop());
  db.close();
}

/* ---- 7. 周报 ---- */
{
  console.log("周报");
  const db = seed(freshDb());
  const store = db.all();
  const r = DB.buildWeek(store, WEEK, TODAY);
  const t = r.text;
  ok(r.since === "2026-12-21" && r.until === "2026-12-27", "W52 是 12-21 ~ 12-27", { since: r.since, until: r.until });
  ok(t.startsWith("2026年第52周（12.21–12.27）"), "首行是周标题", t.split("\n")[0]);
  ok(len(t) <= DB.WEEK_LIMIT, "整条 ≤ 400 字", len(t));
  ok(/完成：.*背单词/.test(t) && /完成：.*喝水/.test(t) && /完成：.*周六复盘/.test(t), "本周完成（含周期）", t);
  ok(/习惯：4\/12（33%）/.test(t), "习惯打卡 4/12 33%", t);
  ok(/花销：支出 ¥158（餐饮 ¥152）.*收入 ¥1000/.test(t), "收支 + 最大分类", t);
  ok(/训练：1 次 · 40 分钟/.test(t), "训练汇总", t);
  ok(/没做完的任务：4 件/.test(t), "本周仍没做完的单次任务数", t);
  ok(r.facts.counts.done === 3, "facts.counts.done = 3", r.facts.counts);
  let threw = false;
  try { DB.buildWeek(store, "2026-52", TODAY); } catch (e) { threw = /YYYY-Www/.test(e.message); }
  ok(threw, "周格式非法报错");
  db.close();
}

/* ---- 8. 空库不崩、字数合规 ---- */
{
  console.log("空库");
  const db = freshDb();
  const store = db.all();
  const m = DB.buildMorning(store, TODAY, {});
  ok(m.text.includes("今天没有待办任务") && m.text.includes("今天没有要打卡的习惯"), "空库早报说清今天没任务", m.text);
  ok(!m.text.includes("倒数日：") && !m.text.includes("本月已花"), "空库不出现倒数日 / 预算行", m.text);
  ok(len(m.text) <= DB.MORNING_LIMIT, "空库早报 ≤ 200 字", len(m.text));
  const e = DB.buildEvening(store, TODAY);
  ok(e.text.includes("今天没有勾选完成的任务") && e.text.includes("明天没有安排任务"), "空库晚报", e.text);
  ok(len(e.text) <= DB.EVENING_LIMIT, "空库晚报 ≤ 250 字", len(e.text));
  const w = DB.buildWeek(store, WEEK, TODAY);
  ok(w.text.includes("这周没有勾选完成的任务") && w.text.includes("0 件"), "空库周报", w.text);
  ok(len(w.text) <= DB.WEEK_LIMIT, "空库周报 ≤ 400 字", len(w.text));
  db.close();
}

/* ---- 9. 存档：写、合并、list、show ---- */
{
  console.log("存档读写");
  const db = seed(freshDb());
  const dir = path.join(TMP, "archive");
  const m = DB.runMorning({ db: db, briefsDir: dir, day: TODAY, rollover: false, noSave: false });
  const e = DB.runEvening({ db: db, briefsDir: dir, day: TODAY, noSave: false });
  ok(m.archived && fs.existsSync(m.archived), "早报存档文件已写", m.archived);
  const j = JSON.parse(fs.readFileSync(path.join(dir, "2026-12-26.json"), "utf8"));
  ok(j.schema === "daily-brief/1" && j.date === TODAY, "存档带 schema 与 date", { schema: j.schema, date: j.date });
  ok(j.morning && j.morning.text === m.text, "morning.text 与输出一致");
  ok(j.evening && j.evening.text === e.text, "evening.text 写进同一个文件");
  ok(j.morning.facts && j.morning.facts.habits && j.evening.facts && Array.isArray(j.evening.facts.done), "存档带 facts");
  const m2 = DB.runMorning({ db: db, briefsDir: dir, day: TODAY, rollover: false, noSave: false });
  const j2 = JSON.parse(fs.readFileSync(path.join(dir, "2026-12-26.json"), "utf8"));
  ok(j2.morning.text === m2.text && j2.evening && j2.evening.text === e.text, "重跑早报覆盖 morning、不丢 evening");

  const wk = DB.runWeek({ db: db, briefsDir: dir, week: WEEK, today: TODAY, noSave: false });
  ok(wk.archived && fs.existsSync(path.join(dir, "week-2026-W52.json")), "周报存档 week-2026-W52.json");
  const wj = JSON.parse(fs.readFileSync(path.join(dir, "week-2026-W52.json"), "utf8"));
  ok(wj.week === WEEK && wj.text === wk.text && wj.since === "2026-12-21", "周报存档内容");

  const list = DB.listArchives(dir);
  ok(list.days.length === 1 && list.days[0].date === TODAY && list.days[0].morning && list.days[0].evening, "list 列出当天早/晚", list.days);
  ok(list.weeks.length === 1 && list.weeks[0] === WEEK, "list 列出周报", list.weeks);
  const show = DB.showArchive(dir, TODAY);
  ok(show && show.morning === m.text && show.evening === e.text, "show 取回当天早报 + 晚报");
  ok(DB.showArchive(dir, "2026-01-01") === null, "没有存档返回 null");
  db.close();
}

/* ---- 10. CLI 端到端（临时文件库） ---- */
{
  console.log("CLI 端到端");
  const dbFile = path.join(TMP, "cli.db");
  const db = seed(new LifeDb(dbFile).open());
  db.close();
  const briefsDir = path.join(TMP, "cli-briefs");
  const r1 = spawnSync(process.execPath, [path.join(ROOT, "tools", "daily-brief.js"), "morning",
    "--db", dbFile, "--briefs-dir", briefsDir, "--date", TODAY], { cwd: ROOT, encoding: "utf8" });
  ok(r1.status === 0 && r1.stdout.startsWith("12月26日 周六"), "CLI morning 输出正文", { status: r1.status, out: r1.stdout.slice(0, 80), err: r1.stderr });
  ok(!/^\s*\{/.test(r1.stdout), "CLI 默认只输出纯文本（不是 JSON）");
  const r2 = spawnSync(process.execPath, [path.join(ROOT, "tools", "daily-brief.js"), "evening",
    "--db", dbFile, "--briefs-dir", briefsDir, "--date", TODAY, "--json"], { cwd: ROOT, encoding: "utf8" });
  let j2 = null;
  try { j2 = JSON.parse(r2.stdout); } catch (e) { j2 = null; }
  ok(r2.status === 0 && j2 && typeof j2.text === "string" && j2.archived, "CLI evening --json 输出结构化结果", { status: r2.status, err: r2.stderr });
  const r3 = spawnSync(process.execPath, [path.join(ROOT, "tools", "daily-brief.js"), "show",
    "--briefs-dir", briefsDir, "--date", TODAY], { cwd: ROOT, encoding: "utf8" });
  ok(r3.status === 0 && r3.stdout.includes("晚报"), "CLI show 取回存档", r3.stdout.slice(0, 80));
  const r4 = spawnSync(process.execPath, [path.join(ROOT, "tools", "daily-brief.js"), "list",
    "--briefs-dir", briefsDir], { cwd: ROOT, encoding: "utf8" });
  ok(r4.status === 0 && r4.stdout.includes(TODAY) && /早 ✓/.test(r4.stdout), "CLI list 列出存档", r4.stdout);
  const r5 = spawnSync(process.execPath, [path.join(ROOT, "tools", "daily-brief.js"), "show",
    "--briefs-dir", briefsDir, "--date", "2026-01-01"], { cwd: ROOT, encoding: "utf8" });
  ok(r5.status === 1 && /没有 2026-01-01 的存档/.test(r5.stderr), "CLI show 找不到时退出码 1");
}

try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* ignore */ }

console.log("");
console.log((fail ? "结果：" : "结果：全部 ") + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
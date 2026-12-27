/* weekly-brief.test.js — 每周数据包 / 提示词 / provider / 回写 的单元测试（node 直跑）
 * 运行：node tests/weekly-brief.test.js
 * 全程用内存库 + 系统临时目录，不碰真实数据库、不碰真实 Obsidian 目录、不发网络请求。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const RULES = require("../js/core/rules-config.js");
const Engine = require("../js/domain/engine.js");
const { LifeDb } = require("../db/index.js");
const WB = require("../tools/weekly-brief.js");
const AI = require("../tools/ai-providers.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "weekly-brief-"));
const TODAY = "2026-12-13";
const SINCE = "2026-12-07";
const UNTIL = "2026-12-13";
const WK = Engine.weekKeyOf(SINCE);
const PREV_WK = Engine.shiftWeek(WK, -1);

function freshDb() { return new LifeDb(":memory:").open(); }

/* 造一份「这一周有内容」的库 */
function seed(db) {
  db.replace("habits", [
    { id: "h1", name: "阅读", group: "学习", active: true },
    { id: "h2", name: "健身", group: "健康", active: true }
  ]);
  db.replace("habitLogs", {
    h1: { "2026-12-07": true, "2026-12-08": true, "2026-12-09": "miss" },
    h2: { "2026-12-07": true }
  });
  db.replace("weekScores", {
    [WK]: { 健康: 8, 学习工作: 6, 情绪: 7, 社交: 5, 财务: 6 },
    [PREV_WK]: { 健康: 8, 学习工作: 8, 情绪: 8, 社交: 8, 财务: 8 }
  });
  db.replace("weekSummaries", {
    [WK]: { highlights: "论文初稿写完", shortcomings: "熬夜三次", nextPlan: "早睡 + 跑步两次", fun: "和 Lulu 吃火锅" }
  });
  db.replace("tasks", [
    { id: "t1", title: "写完周报", status: "done", completedAt: "2026-12-08", listId: "default" },
    { id: "t2", title: "改简历", status: "todo", dueDate: "2026-12-10", listId: "default" },
    { id: "t3", title: "订车票", status: "todo", dueDate: "2026-12-20", listId: "default" }
  ]);
  db.replace("transactions", [
    { id: "x1", date: "2026-12-07", type: "in", category: "工资", amount: 10000, note: "" },
    { id: "x2", date: "2026-12-08", type: "out", category: "购物", amount: 2000, note: "外套", review_verdict: "值得", review_score: 4 },
    { id: "x3", date: "2026-12-09", type: "out", category: "餐饮", amount: 500, note: "" }
  ]);
  db.replace("budgets", { "2026-12": 5000 });
  db.replace("goals", { "2026-12": [{ id: "g1", text: "目标 A", status: "done" }, { id: "g2", text: "目标 B", status: "" }] });
  db.replace("yearGoals", [{ id: "y1", text: "年度 A", done: true }]);
  /* 旧「生活趣事」表还在库里，但周报数据包不再读它（趣事走 weekSummaries[wk].fun） */
  db.replace("funEvents", [{ id: "f1", date: "2026-12-08", content: "旧表里的趣事不该出现" }]);
  db.replace("pointLogs", [{ id: "p1", date: "2026-12-08", kind: "earn", source: "checkin", ref: "h1@2026-12-08", points: 5 }]);
  return db;
}

/* ---- 1. 参数解析 ---- */
{
  console.log("参数解析");
  const d = WB.parseArgs([]);
  ok(d.dbPath && d.out, "默认参数齐全", d);
  ok(WB.parseArgs(["--week", "2026-W50"]).week === "2026-W50", "--week 解析");
  ok(WB.parseArgs(["--no-llm", "--no-md"]).noLlm === true && WB.parseArgs(["--no-llm", "--no-md"]).noMd === true, "开关解析");
  let threw = false;
  try { WB.parseArgs(["--since"]); } catch (e) { threw = /缺值/.test(e.message); }
  ok(threw, "--since 缺值报错");
  threw = false;
  try { WB.parseArgs(["--wat"]); } catch (e) { threw = /未知参数/.test(e.message); }
  ok(threw, "未知参数报错");
}

/* ---- 2. 区间解析 ---- */
{
  console.log("区间解析");
  const wk = WB.resolveRange({ week: WK }, TODAY);
  ok(wk.key === WK && wk.since === SINCE && wk.until === UNTIL, "周模式：周一 ~ 周日", wk);
  ok(wk.days.length === 7 && wk.weekKeys.length === 1 && wk.weekKeys[0] === WK, "周模式：7 天、1 个周键", wk.days);
  const rg = WB.resolveRange({ since: "2026-11-30", until: "2026-12-08" }, TODAY);
  ok(rg.key === "2026-11-30~2026-12-08" && rg.days.length === 9, "区间模式：9 天、键是起止", rg.key);
  ok(rg.weekKeys.length === 2, "区间跨两个 ISO 周", rg.weekKeys);
  let threw = false;
  try { WB.resolveRange({ since: "2026-12-07" }, TODAY); } catch (e) { threw = /成对/.test(e.message); }
  ok(threw, "只给 --since 报错");
  threw = false;
  try { WB.resolveRange({ since: "2026-12-31", until: "2026-12-01" }, TODAY); } catch (e) { threw = /晚于/.test(e.message); }
  ok(threw, "起点晚于终点报错");
  threw = false;
  try { WB.resolveRange({ since: "2026-02-30", until: "2026-03-02" }, TODAY); } catch (e) { threw = /合法日期/.test(e.message); }
  ok(threw, "非法日期报错");
}

/* ---- 3. 空库：字段固定、缺口写进 missing，不崩 ---- */
{
  console.log("空库数据包");
  const db = freshDb();
  const packet = WB.buildPacket(db.all(), WB.resolveRange({ week: WK }, TODAY), { today: TODAY });
  ok(packet.schema === "weekly-brief/2", "schema 版本固定（facts 结构变化后升 v2）");
  ok(packet.range.key === WK && packet.today === TODAY, "区间与 today 写入数据包");
  ok(packet.facts.weekReviews[0].avg === null && packet.facts.weekReviews[0].summary === null, "没数据时周评分为 null");
  ok(packet.facts.habits.rate === null && packet.facts.habits.done === 0, "没习惯时完成率为 null");
  ok(packet.facts.finance.income === 0 && packet.facts.finance.monthBudget === null, "没账目时金额为 0、预算为 null");
  ok(packet.facts.prev.avg === null, "没有上周评分时为 null");
  ok(packet.missing.some((m) => /周评分/.test(m)) && packet.missing.some((m) => /收支/.test(m)), "缺口列进 missing", packet.missing);
  const facts = WB.renderFacts(packet);
  ok(facts.includes("### 周复盘") && facts.includes("### 习惯打卡") && facts.includes("### 上一区间对比"), "空库也按固定小节渲染");
  ok(facts.includes("缺"), "空库渲染出现「缺」而不是编数字");
  db.close();
}

/* ---- 4. 有数据：数值与 engine 口径一致 ---- */
{
  console.log("有数据数据包");
  const db = seed(freshDb());
  const store = db.all();
  const packet = WB.buildPacket(store, WB.resolveRange({ week: WK }, TODAY), { today: TODAY });
  const f = packet.facts;
  ok(f.weekReviews[0].avg === Engine.weekAvgScore(store, WK) && f.weekReviews[0].avg === 6.4, "周评分均值取 engine 口径", f.weekReviews[0].avg);
  ok(f.weekReviews[0].summary.highlights === "论文初稿写完", "周复盘原文进数据包");
  ok(f.habits.done === 3 && f.habits.miss === 1 && f.habits.blank === 10, "打卡三态计数", f.habits);
  ok(f.habits.rate === 21, "完成率 = 完成 / (完成+未完成+空白)", f.habits.rate);
  ok(f.tasks.completed.length === 1 && f.tasks.completed[0].title === "写完周报", "区间内完成任务", f.tasks.completed);
  ok(f.tasks.openDue.length === 1 && f.tasks.openDue[0].title === "改简历", "未完成且到期 ≤ 区间终点（12-20 那条不算）", f.tasks.openDue);
  ok(f.finance.income === 10000 && f.finance.expense === 2500 && f.finance.balance === 7500, "区间收支", f.finance);
  ok(f.finance.byCategory[0].category === "购物" && f.finance.reviewed === 1 && f.finance.outCount === 2, "分类降序 + 已评价笔数", f.finance.byCategory);
  ok(f.finance.monthBudget === 5000 && f.finance.monthBudgetLeft === 2500, "当月预算与剩余", f.finance);
  ok(f.goals.items.length === 2 && f.goals.items[0].progress === 100 && f.goals.items[1].progress === 0, "目标进度", f.goals.items);
  ok(f.goals.yearGoals.length === 1 && f.goals.yearGoals[0].done === true, "年度目标");
  ok(f.weekReviews[0].summary.fun === "和 Lulu 吃火锅", "周复盘第 4 项趣事进数据包（summary.fun）", f.weekReviews[0].summary);
  ok(f.funEvents === undefined && !("funEvents" in f), "数据包不再带旧 funEvents 字段");
  ok(f.points.earned === 5 && f.points.spent === 0, "积分", f.points);
  ok(f.prev.avg === 8 && f.prev.since === "2026-11-30" && f.prev.until === "2026-12-06", "上一区间对比", f.prev);
  ok(packet.missing.length === 0, "数据齐时 missing 为空", packet.missing);
  db.close();
}

/* ---- 5. 提示词：占位符全部替换、版本随模板变 ---- */
{
  console.log("提示词");
  const db = seed(freshDb());
  const packet = WB.buildPacket(db.all(), WB.resolveRange({ week: WK }, TODAY), { today: TODAY });
  const tpl = WB.loadTemplate();
  const prompt = WB.renderPrompt(tpl, packet);
  ok(!/\{\{[A-Z_]+\}\}/.test(prompt), "占位符全部替换", prompt.slice(0, 200));
  ok(!prompt.includes("占位符") && !prompt.includes("<!--"), "模板顶部说明块被剥掉，不会发给模型");
  ok(prompt.split("### 周复盘").length - 1 === 1, "事实段只出现一次（说明块里的占位符示例没被替换）");
  ok(prompt.includes(SINCE + " ~ " + UNTIL) && prompt.includes("论文初稿写完") && prompt.includes("写完周报"), "事实进了提示词");
  ok(prompt.includes("  - 趣事：和 Lulu 吃火锅"), "周复盘趣事渲染进事实段（周复盘下第 4 行）");
  ok(!prompt.includes("### 生活趣事") && !prompt.includes("旧表里的趣事不该出现"), "旧「生活趣事」小节已从事实段移除");
  ok(prompt.includes("年度：完成 1/1"), "年度目标压缩成完成数 + 未完成清单", prompt.slice(prompt.indexOf("- 年度"), prompt.indexOf("- 年度") + 40));
  ok(prompt.includes("输出格式") && prompt.includes("一个反问"), "评判要求来自模板");
  const v1 = WB.promptVersion(tpl);
  ok(/^weekly-brief@1-[0-9a-f]{8}$/.test(v1), "提示词版本 = 基础版本 + 模板哈希", v1);
  ok(WB.promptVersion(tpl + "x") !== v1, "模板一变版本就变");
  db.close();
}

/* ---- 6. provider：可插拔、配置缺失报清晰错误、不发网络 ---- */
{
  console.log("provider");
  ok(AI.PROVIDERS.join(",") === "dry-run,ollama,openai", "三个 provider");
  ok(AI.resolveProviderName(null, {}, {}) === "dry-run", "没配置时兜底 dry-run");
  ok(AI.resolveProviderName("ollama", { provider: "openai" }, { AI_PROVIDER: "openai" }) === "ollama", "命令行优先于环境变量与配置");
  ok(AI.resolveProviderName(null, { provider: "ollama" }, { AI_PROVIDER: "openai" }) === "openai", "环境变量优先于配置");
  let threw = false;
  try { AI.resolveProviderName("gpt5", {}, {}); } catch (e) { threw = e instanceof AI.ProviderError && /未知 provider/.test(e.message); }
  ok(threw, "未知 provider 报错");

  const dry = AI.createProvider("dry-run", { config: {}, env: {} });
  ok(dry.name === "dry-run" && dry.model === "dry-run", "dry-run provider 构造成功");

  threw = false;
  try { AI.createProvider("ollama", { config: {}, env: {} }); } catch (e) { threw = /没指定模型/.test(e.message); }
  ok(threw, "ollama 缺模型报错");
  threw = false;
  try { AI.createProvider("openai", { config: { openai: { model: "m", apiKey: "k" } }, env: {} }); } catch (e) { threw = /baseUrl/.test(e.message); }
  ok(threw, "openai 缺 baseUrl 报错");
  threw = false;
  try { AI.createProvider("openai", { config: { openai: { baseUrl: "https://x/v1" } }, env: {} }); } catch (e) { threw = /没指定模型/.test(e.message); }
  ok(threw, "openai 缺模型报错");
  threw = false;
  try { AI.createProvider("openai", { config: { openai: { baseUrl: "https://x/v1", model: "m" } }, env: {} }); } catch (e) { threw = /apiKey/.test(e.message); }
  ok(threw, "openai 缺 apiKey 报错");
  ok(AI.createProvider("openai", { config: { openai: { baseUrl: "https://x/v1", model: "m" } }, env: { OPENAI_API_KEY: "k" } }).model === "m", "apiKey 可来自环境变量");

  const bad = path.join(TMP, "bad.json");
  fs.writeFileSync(bad, "{ not json", "utf8");
  threw = false;
  try { AI.loadConfig(bad); } catch (e) { threw = /不是合法 JSON/.test(e.message); }
  ok(threw, "配置文件坏了报错");
  ok(JSON.stringify(AI.loadConfig(path.join(TMP, "nope.json"))) === "{}", "配置文件不存在返回空对象");
}

/* ---- 7. --no-llm：只出包，不调模型、不回写 ---- */
(async () => {
  const dry = await AI.createProvider("dry-run", { config: {}, env: {} }).generate("abc");
  ok(dry.text.includes("dry-run") && dry.text.includes("3"), "dry-run 返回占位文本且不发请求", dry.text);

  const db = seed(freshDb());
  const out = path.join(TMP, "out-nollm");
  const mdDir = path.join(TMP, "md-nollm");
  fs.mkdirSync(mdDir, { recursive: true });
  const r = await WB.run({ db, week: WK, today: TODAY, noLlm: true, out, mdDir });
  ok(fs.existsSync(r.packetPath) && fs.existsSync(r.promptPath), "数据包与提示词落盘");
  ok(r.record === null && r.wroteDb === false, "没有调模型、没有回写");
  ok(db.read("aiReviews").length === 0, "aiReviews 没有记录");
  ok(fs.readdirSync(mdDir).filter((f) => f.endsWith(".md")).length === 0, "md 目录没有新增文件");
  db.close();

  /* ---- 8. dry-run 全流程：回写数据库 + 访谈记录，重跑幂等 ---- */
  console.log("回写闭环");
  const db2 = seed(freshDb());
  const out2 = path.join(TMP, "out-dry");
  const mdDir2 = path.join(TMP, "md-dry");
  fs.mkdirSync(mdDir2, { recursive: true });
  const interview = path.join(mdDir2, "2026-12-12-周访谈.md");
  fs.writeFileSync(interview, "# 2026-12-12 周访谈（原稿）\n\n- 覆盖周：2026-12-07 ~ 2026-12-13\n\n## 二、本期主题\n\n手写内容不能被动。\n", "utf8");

  const r1 = await WB.run({ db: db2, week: WK, today: TODAY, provider: "dry-run", out: out2, mdDir: mdDir2, config: {}, env: {} });
  const rows1 = db2.read("aiReviews");
  ok(r1.wroteDb === true && rows1.length === 1, "数据库写入一条 aiReviews", rows1);
  ok(rows1[0].id === WB.reviewMarkerId(WK, "dry-run", "dry-run")
    && /^2026-W\d{2}\|[0-9a-f]{12}$/.test(rows1[0].id)
    && !rows1[0].id.includes("dry-run")
    && rows1[0].rangeKey === WK && rows1[0].since === SINCE, "记录 id = 区间|12位摘要（不含 provider/model 原文）", rows1[0]);
  ok(rows1[0].promptVersion === r1.promptVersion && rows1[0].review.includes("dry-run"), "提示词版本与评语落库");
  ok(r1.wroteMd && r1.wroteMd.file === interview && r1.wroteMd.created === false, "写进已有访谈记录而不是新建", r1.wroteMd);
  const body1 = fs.readFileSync(interview, "utf8");
  ok(body1.includes("手写内容不能被动。"), "手写正文原样保留");
  ok(body1.includes("## AI 评语（" + SINCE + " ~ " + UNTIL + "）") && body1.includes("ai-review:start"), "AI 评语小节带标记");
  ok(fs.existsSync(path.join(mdDir2, ".备份")) && fs.readdirSync(path.join(mdDir2, ".备份")).length === 1, "改已有文件前先备份");
  ok(fs.existsSync(r1.reviewPath), "评语单独落一份到产物目录");

  const r2 = await WB.run({ db: db2, week: WK, today: TODAY, provider: "dry-run", out: out2, mdDir: mdDir2, config: {}, env: {} });
  const body2 = fs.readFileSync(interview, "utf8");
  ok(db2.read("aiReviews").length === 1, "重跑同一组合同一条记录，不堆叠");
  ok(body2.split("ai-review:start").length - 1 === 1, "重跑不重复追加小节");
  ok(r2.record.id === r1.record.id, "同区间同模型 id 稳定");

  /* 换模型：数据库并存两条，md 各一块 */
  const other = WB.makeRecord(r1.packet, "ollama", "qwen2.5:7b", r1.promptVersion, "另一模型的评语");
  WB.writeBackDb(db2, other);
  WB.upsertReviewBlock(mdDir2, other, SINCE);
  ok(db2.read("aiReviews").length === 2, "换模型后两条并存");
  ok(fs.readFileSync(interview, "utf8").split("ai-review:start").length - 1 === 2, "md 里两块并存");

  /* 没有访谈记录时新建文件 */
  const mdDir3 = path.join(TMP, "md-new");
  fs.mkdirSync(mdDir3, { recursive: true });
  const created = WB.upsertReviewBlock(mdDir3, other, SINCE);
  ok(created.created === true && fs.existsSync(path.join(mdDir3, SINCE + "-AI周评.md")), "找不到访谈记录时新建 AI 周评文件", created);

  /* 覆盖周不交集的访谈记录不能被误写 */
  const mdDir4 = path.join(TMP, "md-other");
  fs.mkdirSync(mdDir4, { recursive: true });
  const other2 = path.join(mdDir4, "2026-11-28-周访谈.md");
  fs.writeFileSync(other2, "# 旧访谈\n\n- 覆盖周：2026-11-23 ~ 2026-11-29\n", "utf8");
  ok(WB.findInterviewFile(mdDir4, SINCE, UNTIL) === null, "覆盖周不交集的访谈记录不被选中");

  /* md 目录不存在：调模型之前就报错，不留半截副作用 */
  let threw = false;
  try {
    await WB.run({ db: db2, week: WK, today: TODAY, provider: "dry-run", out: out2, mdDir: path.join(TMP, "nope"), config: {}, env: {} });
  } catch (e) { threw = /md 目录不存在/.test(e.message); }
  ok(threw, "md 目录不存在时提前报错");
  db2.close();

  /* ---- 9. provider 配错：模型调用失败时不回写 ---- */
  const db3 = seed(freshDb());
  let threw2 = false;
  try {
    await WB.run({ db: db3, week: WK, today: TODAY, provider: "ollama", out: path.join(TMP, "out-ollama"), noMd: true, config: {}, env: {} });
  } catch (e) { threw2 = /没指定模型/.test(e.message); }
  ok(threw2, "provider 配置不全直接失败");
  ok(db3.read("aiReviews").length === 0, "失败时数据库没有脏记录");
  db3.close();

  /* ---- 10. 结束重复：openDue 排除 endDate < 区间终点的周期任务（endDate === until 当天保留） ---- */
  console.log("结束重复周期任务统计");
  {
    const store = {
      tasks: [
        { id: "r-ended", title: "已结束的每天任务", status: "todo", dueDate: "2026-12-01", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-10" },
        { id: "r-edge", title: "结束日正好是区间终点", status: "todo", dueDate: "2026-12-01", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-13" },
        { id: "r-future-end", title: "结束日在区间之后", status: "todo", dueDate: "2026-12-02", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-20" },
        { id: "r-open", title: "永不结束的周期任务", status: "todo", dueDate: "2026-12-05", schedType: "weeklyOn", schedN: 1, active: true },
        { id: "once", title: "单次待办", status: "todo", dueDate: "2026-12-10" },
        { id: "once-done", title: "单次已完成", status: "done", completedAt: "2026-12-08" },
        { id: "r-done", title: "已完成的周期任务", status: "done", dueDate: "2026-12-01", schedType: "daily", schedN: 1, active: true, endDate: "2026-12-10", completedAt: "2026-12-08" }
      ]
    };
    const packet = WB.buildPacket(store, WB.resolveRange({ since: SINCE, until: UNTIL }, TODAY), { today: TODAY });
    const ids = packet.facts.tasks.openDue.map((t) => t.title);
    ok(!ids.includes("已结束的每天任务"), "endDate < until 的周期任务排除出 openDue", ids);
    ok(ids.includes("结束日正好是区间终点"), "endDate === until 当天仍有效，保留", ids);
    ok(ids.includes("结束日在区间之后"), "endDate >= until 的周期任务保留", ids);
    ok(ids.includes("永不结束的周期任务"), "无 endDate 的周期任务保留", ids);
    ok(ids.includes("单次待办"), "单次 todo 照旧进 openDue", ids);
    ok(!ids.includes("已完成的周期任务"), "done 任务不进 openDue（completed 统计不受 endDate 影响）", ids);
    ok(!packet.facts.tasks.completed.some((t) => t.title === "已完成的周期任务"), "周期任务 status=done 脏数据不进 completed（周期完成只看 taskLogs）");
    ok(packet.facts.tasks.completed.some((t) => t.title === "单次已完成"), "单次 status=done 且 completedAt 合法仍进 completed（completed 统计不看 endDate）");
  }

  /* ---- 11. P1② 任务事实源：completed 合并 / skip·moved·missed 隔离 / 闭区间边界 / 渲染 ---- */
  console.log("P1② 任务事实源");
  {
    const T11 = "2026-12-21";
    const S11 = "2026-12-07";
    const U11 = "2026-12-20";
    const d11 = (n) => Engine.shiftDateDays(S11, n); // 0=12-07 周一 … 13=12-20 周日
    const R11 = WB.resolveRange({ since: S11, until: U11 }, T11);

    /* 11a 综合夹具：单次 done + 周期 true/"done" + moved-in 完成；skip/move 隔离；固定日 missed */
    const store11 = {
      tasks: [
        { id: "once-in-start", title: "单次区间起点完成", status: "done", completedAt: S11 },
        { id: "once-in-end", title: "单次区间终点完成", status: "done", completedAt: U11 },
        { id: "once-out-before", title: "单次区间外之前", status: "done", completedAt: "2026-12-06" },
        { id: "once-out-after", title: "单次区间外之后", status: "done", completedAt: "2026-12-21" },
        { id: "once-mid", title: "单次周中完成", status: "done", completedAt: d11(3) },
        { id: "rec-bool", title: "周期旧布尔日志", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-str", title: "周期done字符串", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-moved-in", title: "改期移入后完成", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-skip", title: "周期跳过", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-move", title: "周期改期", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-miss-fixed", title: "每周三固定日", status: "todo", schedType: "weeklyOn", schedN: 3, active: true, dueDate: "2026-12-02" },
        { id: "rec-miss-movedin", title: "改期移入未完成", status: "todo", schedType: "weeklyOn", schedN: 3, active: true, dueDate: "2026-12-02" },
        { id: "rec-daily-roll", title: "每日滚动不判错过", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "rec-weekly-roll", title: "每周N次滚动不判错过", status: "todo", schedType: "weekly", schedN: 3, active: true, dueDate: S11 }
      ],
      taskLogs: {
        "rec-bool": { [d11(1)]: true },
        "rec-str": { [d11(2)]: "done" },
        "rec-moved-in": { [d11(3)]: "moved:" + d11(5), [d11(5)]: true },
        "rec-skip": { [d11(4)]: "skip" },
        "rec-move": { [d11(7)]: "moved:" + d11(9) },
        "rec-miss-fixed": {},
        "rec-miss-movedin": { [d11(2)]: "moved:" + d11(9) },
        "rec-daily-roll": {},
        "rec-weekly-roll": {}
      }
    };
    const p11 = WB.buildPacket(store11, R11, { today: T11 });
    const t11 = p11.facts.tasks;

    /* completed：6 条，日期升序，每条带 taskId/completedAt/kind */
    const doneDates = t11.completed.map((c) => c.completedAt);
    ok(JSON.stringify(doneDates) === JSON.stringify([S11, d11(1), d11(2), d11(3), d11(5), U11]),
      "completed 合并单次+周期日志+moved-in，按 completedAt 升序", doneDates);
    ok(t11.completed.every((c) => c.taskId && /^\d{4}-\d{2}-\d{2}$/.test(c.completedAt) && (c.kind === "once" || c.kind === "recurring")),
      "completed 每条带 taskId/completedAt/kind", t11.completed);
    ok(!!t11.completed.find((c) => c.taskId === "rec-bool" && c.kind === "recurring"), "旧布尔 true 日志按周期完成统计");
    ok(!!t11.completed.find((c) => c.taskId === "rec-str" && c.kind === "recurring"), '"done" 字符串日志按周期完成统计');
    ok(!!t11.completed.find((c) => c.taskId === "rec-moved-in" && c.completedAt === d11(5)), "moved-in 目标日 done 合并入 completed");
    ok(!t11.completed.some((c) => c.taskId === "rec-moved-in" && c.completedAt === d11(3)), "moved 源日不算完成");
    ok(!t11.completed.some((c) => c.taskId === "rec-skip"), "skip 不进 completed");
    ok(!t11.completed.some((c) => c.taskId === "rec-move"), "moved 不进 completed");
    ok(!t11.completed.some((c) => c.completedAt === "2026-12-06" || c.completedAt === "2026-12-21"), "区间外完成不计（闭区间边界）", doneDates);
    ok(t11.completed.some((c) => c.completedAt === S11) && t11.completed.some((c) => c.completedAt === U11), "since/until 当天计入");

    /* skipped / moved / missed */
    ok(t11.skipped.length === 1 && t11.skipped[0].taskId === "rec-skip" && t11.skipped[0].date === d11(4) && t11.skipped[0].title === "周期跳过",
      "skipped 收 skip 日志", t11.skipped);
    const movedMap = {};
    t11.moved.forEach((m) => { movedMap[m.taskId] = m; });
    ok(t11.moved.length === 3 && !!movedMap["rec-move"] && movedMap["rec-move"].to === d11(9) && movedMap["rec-move"].date === d11(7),
      "moved 带源日 date 与目标日 to", t11.moved);
    ok(!!movedMap["rec-moved-in"] && movedMap["rec-moved-in"].to === d11(5), "moved-in 源日也进 moved");
    ok(!!movedMap["rec-miss-movedin"] && movedMap["rec-miss-movedin"].to === d11(9), "固定日改期源日进 moved");
    const missedKeys = t11.missed.map((m) => m.taskId + "@" + m.date).sort();
    ok(JSON.stringify(missedKeys) === JSON.stringify([
      "rec-miss-fixed@" + d11(2), "rec-miss-fixed@" + d11(9),
      "rec-miss-movedin@" + d11(9), "rec-move@" + d11(9)
    ].sort()),
      "missed：固定日排程过期未做 + moved-in 目标日未完成（含滚动排程的移入日）", missedKeys);
    ok(!t11.missed.some((m) => m.taskId === "rec-daily-roll" || m.taskId === "rec-weekly-roll"), "daily/weekly 普通滚动排程不判 missed");
    ok(t11.counts.done === 6 && t11.counts.skipped === 1 && t11.counts.moved === 3 && t11.counts.missed === 4,
      "counts 与各列表长度一致", t11.counts);

    /* 11b openDue 排序 + 上限 10 不回归（独立夹具，避免周期任务污染） */
    const openTasks = [];
    for (let i = 1; i <= 12; i++) {
      openTasks.push({ id: "o" + i, title: "待办" + i, status: "todo", dueDate: Engine.shiftDateDays("2026-12-01", i - 1) });
    }
    openTasks.push({ id: "o-done", title: "已完成", status: "done", dueDate: "2026-12-05", completedAt: "2026-12-05" });
    openTasks.push({ id: "o-future", title: "未来到期", status: "todo", dueDate: "2026-12-25" });
    const p11b = WB.buildPacket({ tasks: openTasks }, R11, { today: T11 });
    const od = p11b.facts.tasks.openDue;
    ok(od.length === 10, "openDue 最多 10 条", od.length);
    ok(od[0].dueDate === "2026-12-01" && od[9].dueDate === "2026-12-10", "openDue 按 dueDate 升序取最早 10 条", od.map((x) => x.dueDate));
    ok(!od.some((x) => x.title === "已完成" || x.title === "未来到期"), "done 与超区间到期不进 openDue");

    /* 11c renderFacts 新三行 + 周期标注 + 空列表「无」 */
    const storeR = {
      tasks: [
        { id: "r-done", title: "周期完成任务", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "r-skip", title: "跳过任务", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "r-move", title: "改期任务", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 },
        { id: "r-miss", title: "错过任务", status: "todo", schedType: "weeklyOn", schedN: 3, active: true, dueDate: "2026-12-16" }
      ],
      taskLogs: {
        "r-done": { [d11(1)]: true },
        "r-skip": { [d11(2)]: "skip" },
        "r-move": { [d11(3)]: "moved:2026-12-22" },
        "r-miss": {}
      }
    };
    const factsR = WB.renderFacts(WB.buildPacket(storeR, R11, { today: T11 }));
    ok(factsR.includes("已完成（1）") && factsR.includes(d11(1) + " 周期完成任务（周期）"), "已完成行：周期任务标（周期）", factsR);
    ok(factsR.includes("跳过（1）：" + d11(2) + " 跳过任务"), "跳过行渲染日期+标题", factsR);
    ok(factsR.includes("改期（1）：" + d11(3) + " → 2026-12-22 改期任务"), "改期行渲染 源日 → 目标日", factsR);
    ok(factsR.includes("错过（1）：2026-12-16 错过任务"), "错过行渲染日期+标题", factsR);
    const dbEmpty = freshDb();
    const factsEmpty = WB.renderFacts(WB.buildPacket(dbEmpty.all(), R11, { today: T11 }));
    ok(factsEmpty.includes("跳过（0）：无") && factsEmpty.includes("改期（0）：无") && factsEmpty.includes("错过（0）：无"),
      "空列表三行显示「无」", factsEmpty);
    dbEmpty.close();

    /* 11d 仅 skip/moved 不算完成：missing 仍提示 */
    const storeSkipOnly = {
      tasks: [{ id: "s-only", title: "只跳过的周期", status: "todo", schedType: "daily", schedN: 1, active: true, dueDate: S11 }],
      taskLogs: { "s-only": { [d11(1)]: "skip" } }
    };
    const pSkip = WB.buildPacket(storeSkipOnly, R11, { today: T11 });
    ok(pSkip.facts.tasks.completed.length === 0 && pSkip.facts.tasks.skipped.length === 1, "仅 skip 时 completed 为空、skipped 有 1");
    ok(pSkip.missing.some((m) => /区间内没有已完成的任务/.test(m)), "仅 skip 仍写 missing 任务提示", pSkip.missing);
  }

  console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* 临时目录清理失败不影响结论 */ }
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error("测试崩了：" + (e && e.stack || e));
  process.exit(1);
});

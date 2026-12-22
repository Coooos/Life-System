/* agent-brief.test.js — 交互式 AI 周评回写桥接（tools/agent-brief.js）单元测试
 * 运行：node tests/agent-brief.test.js
 * 全程内存库 + 系统临时目录，不碰真实数据库、不碰真实 Obsidian 目录、不发网络请求。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

require("../js/core/rules-config.js");
const Engine = require("../js/domain/engine.js");
const { LifeDb } = require("../db/index.js");
const AB = require("../tools/agent-brief.js");
const WB = require("../tools/weekly-brief.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "agent-brief-"));
const TODAY = "2026-12-21";
const WEEK = "2026-W51";
const SINCE = "2026-12-14";
const UNTIL = "2026-12-20";

function freshDb() { return new LifeDb(":memory:").open(); }

function seed(db) {
  db.replace("habits", [{ id: "h1", name: "阅读", group: "学习", active: true }]);
  db.replace("habitLogs", { h1: { "2026-12-15": true, "2026-12-16": "miss" } });
  db.replace("weekScores", { "2026-W51": { 健康: 8, 学习工作: 7, 情绪: 7, 社交: 6, 财务: 8 } });
  db.replace("weekSummaries", { "2026-W51": { highlights: "论文推进", shortcomings: "熬夜", nextPlan: "早睡" } });
  return db;
}

function writeTmp(name, content) {
  const file = path.join(TMP, name);
  fs.writeFileSync(file, content, "utf8");
  return file;
}
const mkdirTmp = (name) => { const d = path.join(TMP, name); fs.mkdirSync(d, { recursive: true }); return d; };

/* ---- 1. 参数解析 ---- */
{
  console.log("参数解析");
  const d = AB.parseArgs(["list"]);
  ok(d.cmd === "list" && d.dbPath && d.out, "默认参数齐全", d);
  const s = AB.parseArgs(["submit", "--week", WEEK, "--file", "a.md", "--dialogue", "b.md", "--no-md", "--limit", "3"]);
  ok(s.cmd === "submit" && s.week === WEEK && s.file === "a.md" && s.dialogue === "b.md" && s.noMd === true && s.limit === 3, "submit 参数解析");
  ok(AB.parseArgs(["--help"]).help === true && AB.parseArgs([]).help === true, "--help / 空参数走帮助");
  let threw = false;
  try { AB.parseArgs(["nope"]); } catch (e) { threw = /未知子命令/.test(e.message); }
  ok(threw, "未知子命令报错");
  threw = false;
  try { AB.parseArgs(["submit", "--file"]); } catch (e) { threw = /缺值/.test(e.message); }
  ok(threw, "缺值报错");
  threw = false;
  try { AB.parseArgs(["list", "--wat"]); } catch (e) { threw = /未知参数/.test(e.message); }
  ok(threw, "未知参数报错");
}

/* ---- 2. submit：评语 + 对话纪要 → aiReviews + Obsidian md ---- */
{
  console.log("submit 回写");
  const db = seed(freshDb());
  const mdDir = mkdirTmp("md-1");
  const outDir = mkdirTmp("out-1");
  const review = writeTmp("review-1.md", "1. 本周表现评价：论文推进扎实。\n2. 与上周对比：稳定。\n3. 最该改的一件事：早睡。\n4. 下周 3 条具体动作：周一 23:30 前睡。\n5. 一个反问：你在用忙碌回避什么？");
  const dialogue = writeTmp("dialogue-1.md", "用户：其实是在回避选题。\nAI：那下周三前把选题写成一页纸。");
  const r = AB.submitReview({ db, week: WEEK, today: TODAY, file: review, dialogue, mdDir, out: outDir, config: { obsidian: { interviewDir: mdDir } } });

  const rows = db.read("aiReviews");
  const rec = rows[0];
  ok(rows.length === 1, "aiReviews 写入 1 条", rows.length);
  ok(rec.id === WB.reviewMarkerId(WEEK, "doubao-agent", "agent")
    && /^2026-W\d{2}\|[0-9a-f]{12}$/.test(rec.id)
    && !rec.id.includes("doubao-agent") && !rec.id.includes("agent"), "默认 id = 区间|12位摘要（不含 provider/model 原文）", rec.id);
  ok(rec.rangeKey === WEEK && rec.weekKey === WEEK && rec.since === SINCE && rec.until === UNTIL, "区间 / 周键 / 起止正确", rec);
  ok(rec.provider === "doubao-agent" && rec.model === "agent", "provider / model 默认值", [rec.provider, rec.model]);
  ok(/^weekly-brief@1-[0-9a-f]{8}$/.test(rec.promptVersion), "promptVersion 与 weekly-brief 同口径", rec.promptVersion);
  ok(rec.review.includes("论文推进扎实") && rec.review.includes(AB.DIALOGUE_HEADING) && rec.review.includes("回避选题"), "评语与对话纪要合并进 review", rec.review.slice(0, 80));
  ok(r.wroteDb === true && r.wroteMd && r.wroteMd.created === true, "返回 wroteDb / wroteMd(新建)", r.wroteMd);
  ok(fs.existsSync(r.reviewPath) && r.reviewPath.startsWith(outDir), "评语副本写到 --out", r.reviewPath);

  const mdFile = path.join(mdDir, SINCE + "-AI周评.md");
  const body = fs.existsSync(mdFile) ? fs.readFileSync(mdFile, "utf8") : "";
  ok(body.includes("<!-- ai-review:start " + rec.id + " -->") && body.includes("AI 评语（" + SINCE + " ~ " + UNTIL + "）"), "md 新建并写入 ai-review 标记块", mdFile);
  ok(body.includes("回避选题") && body.includes("论文推进扎实"), "md 块内包含评语与对话纪要");

  /* 同 provider/model 重提 → 覆盖（仍 1 条）；换 model → 并存（2 条） */
  const review2 = writeTmp("review-2.md", "重写后的评语。");
  const r2 = AB.submitReview({ db, week: WEEK, today: TODAY, file: review2, mdDir, out: outDir, config: { obsidian: { interviewDir: mdDir } } });
  ok(db.read("aiReviews").length === 1, "同 id 重提覆盖不堆叠", db.read("aiReviews").length);
  ok(db.read("aiReviews")[0].review === "重写后的评语。", "覆盖后内容更新");
  ok(r2.wroteMd && r2.wroteMd.created === false, "重提走更新已有 md 文件（先备份）", r2.wroteMd);
  ok(fs.existsSync(path.join(mdDir, ".备份")), "更新已有 md 前写 .备份");

  const review3 = writeTmp("review-3.md", "另一个模型的评语。");
  const r3 = AB.submitReview({ db, week: WEEK, today: TODAY, file: review3, mdDir, out: outDir, model: "other", config: { obsidian: { interviewDir: mdDir } } });
  ok(db.read("aiReviews").length === 2 && r3.record.id === WB.reviewMarkerId(WEEK, "doubao-agent", "other"), "换 model 并存（摘要 id 不同）", db.read("aiReviews").map((x) => x.id));

  /* list / show */
  const listed = AB.listReviews({ db });
  ok(listed.length === 2 && listed[0].chars > 0 && listed[0].promptVersion, "list 返回摘要", listed);
  ok(AB.listReviews({ db, limit: 1 }).length === 1, "list 支持 limit");
  const shown = AB.showReview({ db, week: WEEK, provider: "doubao-agent" });
  ok(shown && shown.rangeKey === WEEK && shown.review.includes("评语"), "show 找到该区间评语", shown && shown.id);
  const shown2 = AB.showReview({ db, week: WEEK, provider: "nope" });
  ok(shown2 === null, "show 无匹配返回 null");
  let threw = false;
  try { AB.showReview({ db }); } catch (e) { threw = /需要 --week/.test(e.message); }
  ok(threw, "show 缺区间报错");
  db.close();
}

/* ---- 3. --no-md / 没配 md 目录 ---- */
{
  console.log("md 跳过分支");
  const db = seed(freshDb());
  const outDir = mkdirTmp("out-2");
  const review = writeTmp("review-4.md", "只回库，不写 md。");
  const r = AB.submitReview({ db, week: WEEK, today: TODAY, file: review, noMd: true, out: outDir, dbPath: "ignored.db" });
  ok(r.wroteDb === true && r.wroteMd === null && !r.mdSkipped, "--no-md：只回库", r);
  const r2 = AB.submitReview({ db, week: WEEK, today: TODAY, file: review, out: outDir, config: { obsidian: {} } });
  ok(r2.wroteDb === true && r2.wroteMd === null && /没配置 Obsidian/.test(r2.mdSkipped || ""), "未配 md 目录：回库 + 提示", r2.mdSkipped);
  db.close();
}

/* ---- 4. 错误校验：写库前就停 ---- */
{
  console.log("错误校验");
  const db = seed(freshDb());
  const empty = writeTmp("empty.md", "  \n ");
  let threw = false;
  try { AB.submitReview({ db, week: WEEK, today: TODAY, file: empty }); } catch (e) { threw = /是空的/.test(e.message); }
  ok(threw, "空评语文件报错");
  ok(db.read("aiReviews").length === 0, "空评语不写库");

  const review = writeTmp("review-5.md", "正常评语。");
  threw = false;
  try { AB.submitReview({ db, week: WEEK, today: TODAY, file: review, dialogue: path.join(TMP, "nope.md") }); } catch (e) { threw = /对话纪要文件不存在/.test(e.message); }
  ok(threw, "对话纪要文件不存在报错");

  threw = false;
  try { AB.submitReview({ db, week: WEEK, today: TODAY, file: review, mdDir: path.join(TMP, "no-such-dir"), out: mkdirTmp("out-3") }); } catch (e) { threw = /md 目录不存在/.test(e.message); }
  ok(threw, "md 目录不存在报错");
  ok(db.read("aiReviews").length === 0, "md 目录错误时不写库（先验后写）");

  threw = false;
  try { AB.submitReview({ db, week: WEEK, today: TODAY }); } catch (e) { threw = /需要 --file/.test(e.message); }
  ok(threw, "缺 --file 报错");
  db.close();
}

/* ---- 6. marker id 摘要化 + 旧明文 id 兼容（md 标记与 aiReviews 库行两处） ---- */
{
  console.log("marker id 摘要与旧 id 兼容");
  const db = seed(freshDb());
  const mdDir = mkdirTmp("md-marker");
  const packet = { range: { key: WEEK, weekKeys: [WEEK], since: SINCE, until: UNTIL } };

  /* 6.1 新 id：12 位 hex 摘要、不含 provider/model 原文、同输入稳定、不同组合不同 */
  const rec1 = WB.makeRecord(packet, "doubao-agent", "agent", "v1", "摘要化 marker 评语");
  ok(/^2026-W\d{2}\|[0-9a-f]{12}$/.test(rec1.id), "新 marker id = 区间|12位hex摘要", rec1.id);
  ok(rec1.id === WB.reviewMarkerId(WEEK, "doubao-agent", "agent"), "id 与 reviewMarkerId helper 一致", rec1.id);
  ok(!rec1.id.includes("doubao-agent") && !rec1.id.includes("agent"), "摘要段不含 provider/model 原文", rec1.id);
  const rec1b = WB.makeRecord(packet, "doubao-agent", "agent", "v1", "摘要化 marker 评语");
  ok(rec1b.id === rec1.id, "同一 provider/model 重复生成 id 稳定", rec1.id);
  const recModel = WB.makeRecord(packet, "doubao-agent", "other-model", "v1", "换模型");
  const recProvider = WB.makeRecord(packet, "ollama", "agent", "v1", "换 provider");
  ok(recModel.id !== rec1.id && recProvider.id !== rec1.id && recModel.id !== recProvider.id,
    "不同 provider/model 摘要互不相同", [rec1.id, recModel.id, recProvider.id]);

  /* 6.2 老文件里的旧明文 marker 能被识别：原位替换成新 id 块，不追加重复块 */
  const legacyId = WEEK + "|doubao-agent|agent";
  const interview = path.join(mdDir, SINCE + "-AI周评.md");
  const legacyBlock =
    "## AI 评语（" + SINCE + " ~ " + UNTIL + "）\n\n" +
    "- 生成时间：2026-12-21 10:00:00\n- 模型：doubao-agent / agent\n- 提示词版本：old\n- 记录 id：" + legacyId + "\n\n旧评语正文\n";
  fs.writeFileSync(interview,
    "# " + SINCE + " AI 周评\n\n- 覆盖周：" + SINCE + " ~ " + UNTIL + "\n\n" +
    "<!-- ai-review:start " + legacyId + " -->\n" + legacyBlock + "\n<!-- ai-review:end -->\n", "utf8");

  const up = WB.upsertReviewBlock(mdDir, rec1, SINCE);
  ok(up.created === false, "识别旧文件走更新而非新建", up);
  const bodyAfter = fs.readFileSync(interview, "utf8");
  ok(bodyAfter.split("ai-review:start").length - 1 === 1, "旧 marker 原位替换，不产生第二个块", bodyAfter.split("ai-review:start").length - 1);
  ok(bodyAfter.includes("<!-- ai-review:start " + rec1.id + " -->"), "替换后 marker 升级为新摘要 id", rec1.id);
  ok(!bodyAfter.includes("<!-- ai-review:start " + legacyId + " -->"), "旧明文 marker 已被替换掉");
  ok(bodyAfter.includes("摘要化 marker 评语"), "新评语内容写入块内");

  /* 6.3 同一新 id 重复 upsert 幂等：仍只有一块 */
  WB.upsertReviewBlock(mdDir, rec1, SINCE);
  const body2 = fs.readFileSync(interview, "utf8");
  ok(body2.split("ai-review:start").length - 1 === 1, "同一新 id 重复运行不重复生成块");

  /* 6.4 writeBackDb 按身份去重：老库残留明文 id 行时，新写入替换它而不是堆叠成两条 */
  const legacyRow = {
    id: legacyId, rangeKey: WEEK, weekKey: WEEK, since: SINCE, until: UNTIL,
    provider: "doubao-agent", model: "agent", promptVersion: "old", review: "旧库评语", createdAt: "2026-12-21 10:00:00"
  };
  db.replace("aiReviews", [legacyRow], { source: "test" });
  ok(db.read("aiReviews").length === 1, "预置旧明文 id 记录 1 条");
  WB.writeBackDb(db, rec1);
  const afterRows = db.read("aiReviews");
  ok(afterRows.length === 1, "writeBackDb 按 rangeKey+provider+model 身份去重，旧行不残留成重复", afterRows.map((x) => x.id));
  ok(afterRows[0].id === rec1.id && afterRows[0].review === "摘要化 marker 评语", "库内只剩新 id 记录且内容更新", afterRows[0]);
  db.close();
}

/* ---- 5. packet：不调模型、不写库，只出 packet/prompt ---- */
(async () => {
  console.log("packet 子命令");
  const db = seed(freshDb());
  const outDir = mkdirTmp("out-4");
  const r = await AB.runPacket({ db, week: WEEK, today: TODAY, out: outDir });
  ok(r.packet && r.packet.range.key === WEEK && r.packet.facts.habits.done === 1, "packet 走同一套 buildPacket", r.packet.facts.habits);
  ok(fs.existsSync(r.packetPath) && fs.existsSync(r.promptPath), "packet / prompt 文件落盘");
  ok(db.read("aiReviews").length === 0, "packet 不写 aiReviews");
  const p = AB.parseArgs(["packet", "--week", WEEK]);
  ok(p.cmd === "packet" && p.week === WEEK, "packet 参数解析");
  db.close();
  console.log("结果：" + pass + " 通过 / " + fail + " 失败");
  process.exit(fail ? 1 : 0);
})();
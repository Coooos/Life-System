/* template.test.js — 主壳模板静态校验（标签配对 + 已移除元素不回归）
 * 运行：node tests/template.test.js
 * 不依赖浏览器：只做文本级检查，用来挡住「改模板把页面改坏」这类低级错误。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
global.window = global;
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
/* 模板按 index.html 的真实加载顺序载入：_base → 各页模板 → _full */
const tplScripts = [...indexHtml.matchAll(/<script src="(js\/ui\/templates\/[^"]+)"><\/script>/g)].map((m) => m[1]);
const tplFiles = fs.readdirSync(path.join(ROOT, "js", "ui", "templates")).filter((f) => f.endsWith(".js")).map((f) => "js/ui/templates/" + f);
tplScripts.forEach((s) => require(path.join(ROOT, s)));
const TPL = global.TPL;
const wealthCss = fs.readFileSync(path.join(ROOT, "css/wealth.css"), "utf8");
const wealthPanel = fs.readFileSync(path.join(ROOT, "js/ui/wealth-panel.js"), "utf8");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 自闭和 / 空元素不参与配对统计 */
const VOID = ["input", "br", "hr", "img", "circle", "option", "path", "meta", "link"];
const PAIRS = ["div", "section", "header", "aside", "main", "nav", "span", "button", "template", "svg", "label", "h3", "h4", "select", "textarea"];

function count(src, re) { return (src.match(re) || []).length; }

/* ---- 1. 模板段落齐全（目标页已并入行动中心，goals/finance 段落移除；任务工作台已并入行动中心，tasks 段落移除） ---- */
ok(tplScripts.length === tplFiles.length && tplFiles.every((f) => tplScripts.includes(f)), "index.html 覆盖 js/ui/templates/ 下全部模板文件", { scripts: tplScripts.length, files: tplFiles.length });
ok(tplScripts[0] === "js/ui/templates/_base.js" && tplScripts[tplScripts.length - 1] === "js/ui/templates/_full.js", "模板加载顺序：_base.js 在最前、_full.js 在最后", tplScripts);

/* ---- 1b. index.html 本地资源引用完整性：每个 src/href 都真实落盘；js/ui 下每个 mixin 都被加载 ---- */
const localRefs = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  .filter((u) => !/^(https?:|mailto:|#|data:)/.test(u));
const missingRefs = localRefs.filter((u) => !fs.existsSync(path.join(ROOT, u.split("#")[0].split("?")[0])));
ok(missingRefs.length === 0, "index.html 所有本地 src/href 均存在（无 404 引用）", missingRefs);
const mixinFiles = fs.readdirSync(path.join(ROOT, "js", "ui")).filter((f) => f.endsWith(".mixin.js")).map((f) => "js/ui/" + f);
const missingMixins = mixinFiles.filter((f) => !indexHtml.includes('src="' + f + '"'));
ok(missingMixins.length === 0, "js/ui 下全部 mixin 都被 index.html 加载", { mixins: mixinFiles.length, missing: missingMixins });

["head", "actionCenter", "today", "review", "wealth", "shop", "tail", "full"].forEach((k) => {
  ok(typeof TPL[k] === "string" && TPL[k].length > 0, "模板段落存在：" + k);
});
ok(!TPL.tasks && !TPL.full.includes("page==='tasks'") && !TPL.full.includes("task-workspace"), "任务工作台已并入行动中心（无独立 tasks 页面）");

/* ---- 2. 常见标签开闭配对 ---- */
const src = TPL.full;
for (const tag of PAIRS) {
  if (VOID.includes(tag)) continue;
  const open = count(src, new RegExp("<" + tag + "(?=[\\s>])", "g"));
  const close = count(src, new RegExp("</" + tag + ">", "g"));
  ok(open === close, "<" + tag + "> 开闭配对", { open, close });
}

/* ---- 3. 已移除的标语栏 / 全局搜索不回归 ---- */
["main-head", "search-box", "search-pop", "sr-item", "sb-search-ico", "crumb", "main-title"].forEach((c) => {
  ok(count(src, new RegExp(c, "g")) === 0, "模板中不再出现 " + c);
});
ok(count(src, /pageMeta/g) === 0, "模板不再引用 pageMeta 标语");

/* ---- 4. 关键区块仍在 ---- */
[["侧边栏", 'class="sidebar"'], ["设置嵌入页", "page==='mine'"], ["确认弹窗", 'class="modal confirm-modal"'], ["今日分区", "page==='today'"], ["理财挂载点", "<wealth-panel />"]].forEach(([name, needle]) => {
  ok(src.includes(needle), "仍包含：" + name);
});
[["视图切换（列表/看板/日历）", "ac-view-switch"], ["列表视图", "ac-list-view"], ["看板视图", "ac-board-view"], ["日历视图", "ac-cal-view"], ["任务详情抽屉", "ac-drawer"], ["月历网格", "ac-cal-grid"], ["月历快捷添加", "task-add-input"]].forEach(([name, needle]) => { ok(src.includes(needle), "行动中心包含：" + name); });
[["节假日名标签", "ac-cal-holiday"], ["休息/调休徽标", "ac-cal-badge rest"], ["调休上班徽标", "ac-cal-badge work"], ["倒数日胶囊", "ac-cal-anni"], ["倒数日图例", "lg anni"], ["日历休息日字段", "day.isRestDay"], ["日历倒数字段", "day.annis"]].forEach(([name, needle]) => { ok(src.includes(needle), "日历包含：" + name); });
[["看板三列", "kb-col"], ["看板卡片拖拽", "onBoardDragStart"], ["看板列内添加", "addBoardTask"], ["详情状态含进行中", 'value="doing"'], ["看板习惯卡片", "kb-habit-card"], ["看板习惯彩色标签", "kb-habit-tag"], ["看板习惯打卡按钮", "kb-habit-check"]].forEach(([name, needle]) => { ok(src.includes(needle), "看板包含：" + name); });
ok(!src.includes("ac-goal-mini") && !src.includes("ac-board-extras"), "看板底部目标摘要已移除（改由前置折叠区共用）");
[["行动中心", "action-center"], ["今日习惯", "今日习惯"], ["今日任务", "今日任务"], ["习惯分区英文签", "HABITS"], ["任务分区英文签", "TASKS"], ["本月目标", "本月目标"], ["年度目标", "年度目标"], ["习惯徽标", "type-habit"], ["倒数日入口", "countdown"], ["新建清单", "newTaskList"], ["三视图共用详情抽屉", "selectedTaskId=t.id"]].forEach(([name, needle]) => { ok(src.includes(needle), "行动中心包含：" + name); });
const acTpl = TPL.actionCenter;
["ac-block-toggle", "ac-block-caret", "acGoalOpen", "acYearOpen", "acTaskOpen"].forEach((needle) => { ok(acTpl.includes(needle), "列表板块可折叠：" + needle); });
/* 2026-12-27 方案 A 上下分卡·习惯胶囊条：左栏 今日习惯（胶囊窄卡）→ 今日任务（大卡） → 右 5 三卡（本周节奏 → 本月目标 → 倒数日）→ 年度目标在下方 */
const iHab = acTpl.indexOf("HABITS"), iTaskG = acTpl.indexOf("TASKS"), iWeekCard = acTpl.indexOf("本周节奏 <em>WEEK</em>"), iGoal = acTpl.indexOf("本月目标 <em>GOALS</em>"), iEvents = acTpl.indexOf("倒数日 <em>EVENTS</em>"), iYear = acTpl.indexOf('年度目标</span>'), iGoalStackDeck = acTpl.indexOf('class="ac-goal-stack"');
ok(iHab > 0 && iHab < iTaskG && iTaskG < iWeekCard && iWeekCard < iGoal && iGoal < iEvents && iEvents < iGoalStackDeck && iGoalStackDeck < iYear, "今日主舱板块顺序：左栏 今日习惯（HABITS）→ 今日任务（TASKS）→ 右栏 本周节奏 → 本月目标 → 倒数日 → 年度目标", { iHab, iTaskG, iWeekCard, iGoal, iEvents, iYear, iGoalStackDeck });
ok(acTpl.includes('class="ac-deck-grid"') && acTpl.includes('class="ac-deck-col-left"') && acTpl.includes('class="ac-deck-col-right"') && acTpl.includes("ac-deck-today-foot"), "今日主舱 12 栏栅格：左 7 列今日习惯 + 今日任务 + 右 5 列三卡 + 卡底今日进度条");
[["本周节奏七格", "deckWeekRhythm.days"], ["周格点选改锚点", "setAnchorDate(d.date)"], ["回到今天", "goTodayAnchor"], ["本周完成", "deckWeekRhythm.done"], ["连续天数", "deckStreakDays"], ["已归档", "deckArchivedCount"], ["本月目标四档评分", "setGoalRating"], ["倒数日 hero", "deckEventHero"], ["倒数日列表", "deckEventRest"], ["倒数日全部入口", "goPage('countdown')"]].forEach(([name, needle]) => { ok(acTpl.includes(needle), "今日主舱右栏包含：" + name); });
/* 2026-12-27 方案 A：习惯与任务拆成两张独立卡——今日习惯（胶囊条 + 点开详情面板）/ 今日任务（大卡） */
const iHabitsCard = acTpl.indexOf('class="ac-block ac-habits-dock"'), iHabitChips = acTpl.indexOf('class="ac-habit-chips"'), iTasksCard = acTpl.indexOf('class="ac-block ac-block-today"');
ok(iHabitsCard > 0 && iHabitChips > iHabitsCard && iTasksCard > iHabitChips, "左栏上下分卡：今日习惯卡（含胶囊条）在上、今日任务卡在下");
ok(acTpl.includes('<span class="ac-block-title">今日习惯</span>') && acTpl.includes('<span class="ac-block-title">今日任务</span>'), "两张卡各自有标题：今日习惯 / 今日任务");
ok(acTpl.includes("ac-habit-chip") && acTpl.includes("ac-hchip-check") && acTpl.includes("ac-hchip-main") && acTpl.includes("ac-hchip-meter") && acTpl.includes("ac-hchip-pct") && acTpl.includes("ac-hchip-sub"), "习惯胶囊条：勾选 + 名称 + 强度条 + 百分比 + 子任务徽标");
ok(acTpl.includes("toggleHabitDock(h)") && acTpl.includes("habitDockOpen === h.id"), "点胶囊名字展开 / 收起该习惯详情面板（habitDockOpen）");
ok(acTpl.includes('class="ac-habit-detail"') && acTpl.includes("ac-hd-top") && acTpl.includes("ac-hd-tools") && acTpl.includes("ac-hd-name") && acTpl.includes("ac-hd-meta"), "详情面板：名称 + 元信息 + 排程 / 归档工具");
ok(acTpl.includes("deckHabitProgress.done") && acTpl.includes("deckHabitProgress.total") && acTpl.includes("deckTaskProgress.done") && acTpl.includes("deckTaskProgress.total"), "两张卡各自计数：今日习惯（应做）与今日任务（已完成 / 总数）");
ok(acTpl.includes(':class="{done: isDone(h.id), rest: !habitDueOn(h.id), open: habitDockOpen === h.id}"'), "胶囊三态：已完成 / 今日无需（变淡）/ 展开中（强调边框）");
ok(acTpl.includes('class="ac-block-ico habit"><ui-icon name="sprout" /></span>'), "今日习惯卡头图标块（sprout）");
ok(!acTpl.includes("ac-habit-row") && !acTpl.includes("ac-habit-ico") && !acTpl.includes("今日行动") && !acTpl.includes(">ACTIONS<"), "旧「今日行动 ACTIONS」合并卡与 .ac-habit-row / .ac-habit-ico 已退役（习惯不再混在任务列表里）");
ok(acTpl.includes("ac-rows ac-cards") && (acTpl.match(/class="ac-row ac-task-row/g) || []).length >= 3, "任务卡只渲染任务行（今日 / 今日无需 / 已完成）");
ok(!acTpl.includes("ac-dot"), "卡头不再用彩色圆点图例（不再用颜色区分任务 / 习惯）");
ok(acTpl.includes("habitFormOpen=true") && acTpl.includes("v-if=\"habitFormOpen\" class=\"habit-form ac-form\"") && acTpl.indexOf("habitFormOpen=true") < iTasksCard, "「添加习惯」入口与表单搬进今日习惯卡头（任务卡只留添加任务）");
/* P0④ 抽屉「周期起始日」：必须走 setTaskAnchor 校验（清空 / 改到过去会被拒），不能再用 v-model 直写 dueDate */
ok(acTpl.includes("setTaskAnchor(selectedTask"), "抽屉日期输入走 setTaskAnchor 处理函数");
ok(!acTpl.includes('v-model="selectedTask.dueDate"'), "抽屉日期输入不再用 v-model 直接写 selectedTask.dueDate");
const iGoalStack = acTpl.indexOf('class="ac-goal-stack"'), iListView = acTpl.indexOf('class="ac-view ac-list-view"'), iBoardView = acTpl.indexOf('class="ac-view ac-board-view"'), iCalView = acTpl.indexOf('class="ac-view ac-cal-view"'), iTodayCard = acTpl.indexOf('class="ac-block ac-block-today"');
ok(iListView > 0 && iGoalStack > iListView && iGoalStack < iBoardView && iGoalStack > iTodayCard, "目标折叠区只属于列表视图，且排在「今日任务」卡下方", { iListView, iTodayCard, iGoalStack, iBoardView });
const boardTpl = acTpl.slice(iBoardView, iCalView > iBoardView ? iCalView : undefined);
ok(boardTpl.length > 0 && !boardTpl.includes("ac-goal-stack") && !boardTpl.includes("本月目标") && !boardTpl.includes("年度目标") && !boardTpl.includes("acGoalOpen") && !boardTpl.includes("acYearOpen"), "看板视图不再显示本月 / 年度目标");
/* 2026-12-22 五页排版方案 A「今日主舱」：页头收进 head.js 的 .ac-deck-topbar（kicker / 大标题 / 摘要 + 右侧视图切换 + 快捷添加），旧三卡 + 小月历 + 倒数日大卡退役 */
const headTpl = TPL.head;
ok(!acTpl.includes('class="hero-date"') && !acTpl.includes('class="ac-head"') && !acTpl.includes("actionCenterSummary") && !acTpl.includes("<h1>行动中心</h1>"), "行动中心模板本身不再放旧页头（大标题 / kicker / 摘要由 head.js 的 .ac-deck-topbar 渲染）");
ok(headTpl.includes('class="action-topbar ac-deck-topbar"') && headTpl.includes('<h1 class="ac-deck-title">行动中心') && headTpl.includes("{{ deckKicker }}") && headTpl.includes("{{ deckHeadSummary }}"), "行动中心页头（方案 A）：kicker + 大标题 + 真实摘要");
ok(headTpl.includes('class="ac-deck-top-actions"') && headTpl.includes('class="ac-view-switch"') && headTpl.includes("setTaskMode('list')") && headTpl.includes("setTaskMode('board')") && headTpl.includes("setTaskMode('calendar')"), "行动中心页头右侧：视图切换分段（列表 / 看板 / 日历）保留 setTaskMode");
ok(headTpl.includes("openActionForm()") && headTpl.includes("habitFormOpen=true") && headTpl.includes("+ 任务") && headTpl.includes("+ 记习惯"), "行动中心页头右侧快捷添加：+ 任务 / + 记习惯");
ok(!headTpl.includes("gt-train") && !headTpl.includes("gt-score") && !headTpl.includes("mini-cal") && !headTpl.includes("countdown-panel") && !headTpl.includes("gt-main"), "顶部旧三卡 + 小月历 + 倒数日大卡已由方案 A 页头与右栏三卡取代（不再回归）");
ok(!TPL.review.includes("fun-card") && !TPL.review.includes("centerFunList"), "复盘页底部独立「生活趣事」卡已删除（2026-12-26）");
ok(!TPL.actionCenter.includes("fun-card") && !TPL.today.includes("fun-card"), "行动中心 / 今日页不包含生活趣事卡");
ok(TPL.review.includes("点圆点打分（每格 2 分）") && TPL.review.includes("setDim(d, n)") && TPL.review.includes("<small>/10</small>") && !TPL.review.includes("/ 5") && !TPL.review.includes('max="5"'), "复盘周评分按 10 分制（5 个圆点，每格 2 分）展示与录入");
ok(TPL.today.includes("weekSavedScore.toFixed(1) + ' / 10'"), "今日页本周进展同步 10 分制");

/* ---- 4b. 习惯生命周期：进行中 / 已归档两态（2026-12-19 对齐滴答清单） ---- */
const todayTpl = TPL.today;
ok(!src.includes("已停用 (") && !src.includes("idleHabits") && !src.includes("toggleActive"), "模板不再有「已停用」区（旧停用并入已归档）");
ok(todayTpl.includes("已归档 ({{ archivedHabits.length }})") && todayTpl.includes("历史记录与统计保留"), "今日页已归档区写明保留历史记录与统计");
ok(todayTpl.includes("habitSpan(h.id)") && todayTpl.includes("habitDays(h.id)"), "已归档行展示完成天数与存续期");
ok(!src.includes("不计入评分与热力图") && !src.includes("封存前完成"), "旧的「封存不计统计」文案已移除");
ok(!src.includes("restoreAndActivateHabit"), "已移除「恢复并启用」双按钮（恢复即回到进行中）");

/* ---- 5. 行动层入口不回归 ---- */
[["目标打卡档位", "gc-rat"], ["复盘转行动", "addReviewActions"]].forEach(([name, needle]) => {
  ok(src.includes(needle), "仍包含：" + name);
});
ok(!src.includes("quick-modal") && !src.includes("quick-overlay"), "快速捕捉弹层模板已整套移除（quick-modal / quick-overlay）");
ok(!src.includes('class="quick-capture"'), "行动中心顶部不再有快速捕捉条（quick-capture）");
ok(src.includes('class="action-topbar ac-deck-topbar"') && acTpl.includes("ac-deck-events"), "行动中心页头（head.js 的 .ac-deck-topbar）与右栏倒数日卡（.ac-deck-events）承接原时间条 / 倒数日卡");

/* ---- 6. 全局保存状态反馈 ---- */
ok(src.includes("save-state"), "显示全局保存状态");
ok(src.includes("retrySave"), "保存失败时提供重试入口");
ok(src.includes("仅保存在当前浏览器"), "降级模式明确说明本地保存位置");
ok(src.includes("storageHint"), "显示当前数据源提示");
ok(src.includes("effectiveSlots"), "年度统计显示有效打卡名额");
ok(src.includes("monthDraft.score"), "月总结支持独立数值评分");
ok(src.includes("日间终端") && src.includes("午夜终端") && src.includes("石墨终端") && src.includes("Daylight Terminal") && src.includes("Night Terminal") && src.includes("Graphite Terminal"), "设置中提供日间终端 / 午夜终端 / 石墨终端三套主题预览卡");
ok(src.includes("setTheme('light')") && src.includes("setTheme('dark')") && src.includes("setTheme('graphite')"), "主题选择调用 setTheme");
ok(src.includes('class="sb-theme"') && src.includes("cycleTheme()") && TPL.head.includes(":title=\"'切换到' + themeNextName\""), "侧栏底部提供一键循环切换主题按钮（日间 → 午夜 → 石墨）");
ok(TPL.head.includes('class="sb-theme"') && TPL.head.indexOf('class="sb-theme"') < TPL.head.indexOf('class="sb-backup"'), "侧栏主题切换按钮位于导出备份按钮之上");
ok(TPL.head.includes(':name="themeIcon"') && TPL.head.includes("{{ themeName }}") && TPL.head.includes("@click=\"cycleTheme()\""), "侧栏主题按钮按当前主题切换图标 / 名称（sun / moon / palette）");
/* ---- 7. 理财模块内联：不再是 iframe 里的独立应用 ---- */
ok(!/src="wealth\/index\.html"/.test(src), "主壳模板不再引用 wealth 独立页面");
ok(count(src, /<iframe/g) === 0, "主壳模板中不再出现 iframe");
ok(typeof TPL.wealthPanel === "string" && TPL.wealthPanel.includes('class="wd-page"'), "理财面板模板存在且根节点为 .wd-page");
ok(wealthPanel.includes("window.WealthPanel = Panel"), "理财面板以 window.WealthPanel 组件形式注册");
ok(wealthPanel.includes("template: window.TPL.wealthPanel"), "理财面板模板取自 TPL.wealthPanel");
ok(!wealthPanel.includes("app.mount("), "理财面板不再自己 mount 独立应用");
ok(!wealthPanel.includes("life-system-theme"), "理财面板不再走 postMessage 主题桥接");

/* ---- 8. 理财样式作用域：不污染主壳同名类 ---- */
const bareRules = (wealthCss.match(/\n\s*(body|#app|:root|\*)\s*\{/g) || []).length;
ok(bareRules === 0, "理财样式中没有裸 body/#app/:root/* 规则", bareRules);
const unscoped = (wealthCss.match(/\n\s*\.(card|btn|badge|tbl|topbar|stat|muted|pos|neg)\s*\{/g) || []).length;
ok(unscoped === 0, "理财样式通用类已全部作用域到 .wd-page", unscoped);
ok(wealthCss.includes('html[data-theme="dark"] .wd-page'), "理财暗色主题跟随主壳 html[data-theme]");

/* ---- 9. 侧栏顺序 + 设置嵌入页（不再走弹层） ---- */
const appSrc = fs.readFileSync(require("path").join(__dirname, "../js/ui/app.js"), "utf8");
const navBlock = (appSrc.match(/navGroups:\s*\[([\s\S]*?)\n\s*\]/) || [])[1] || "";
const navKeys = [...navBlock.matchAll(/key:\s*"([a-z-]+)"/g)].map((m) => m[1]);
ok(JSON.stringify(navKeys) === JSON.stringify(["action-center", "review", "health", "wealth", "dashboard", "shop", "mine"]),
  "侧栏顺序：行动中心→复盘→健康→理财→数据分析→奖励→设置", navKeys);
ok(src.includes("settings-page") && !src.includes("showSettings"), "设置是嵌入页且模板里不再出现 showSettings 弹层");
ok(appSrc.includes("this.goPage(\"mine\")"), "openSettings 走页面切换而不是打开弹层");

/* ---- 10. 设计 token 单一来源：css/tokens.css（亮 :root / 暗 [data-theme="dark"]） ---- */
/* 主壳样式按 index.html 的真实 <link> 顺序读入并拼接（01–14 分块，层叠顺序即加载顺序） */
const cssFiles = fs.readdirSync(path.join(ROOT, "css")).filter((f) => f.endsWith(".css")).map((f) => "css/" + f);
const linkedCss = [...indexHtml.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">/g)].map((m) => m[1]);
ok(linkedCss.length === cssFiles.length && cssFiles.every((f) => linkedCss.includes(f)), "index.html 覆盖 css/ 下全部样式文件", { linked: linkedCss.length, files: cssFiles.length });
const shellCss = linkedCss.filter((f) => f !== "css/tokens.css" && f !== "css/wealth.css");
const styleCss = shellCss.map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("");
const tokensCss = fs.readFileSync(path.join(ROOT, "css/tokens.css"), "utf8");
const posOf = (f) => indexHtml.indexOf('href="' + f + '"');
const iTok = posOf("css/tokens.css"), iWea = posOf("css/wealth.css");
const shellPos = shellCss.map(posOf);
ok(iTok > 0 && Math.min(...shellPos) > iTok && Math.max(...shellPos) < iWea, "index.html 样式加载顺序：tokens.css → 主壳分块 01–07 → 排版层 08–14 → wealth.css", { iTok, first: Math.min(...shellPos), last: Math.max(...shellPos), iWea });
ok(/^:root\s*\{/m.test(tokensCss) && /^\[data-theme="dark"\]\s*\{/m.test(tokensCss), "tokens.css 含亮色 :root 与暗色 [data-theme=\"dark\"] 两块");
const mustTokens = ["--bg-0", "--bg-1", "--card", "--line", "--line-soft", "--line-strong", "--line-hover", "--text", "--muted", "--faint", "--accent", "--accent-deep", "--accent-soft", "--on-accent", "--amber", "--rose", "--cyan", "--sky", "--sidebar", "--sidebar-soft", "--grid-line", "--panel-highlight", "--overlay", "--hm-1", "--hm-2", "--hm-3", "--blue-1", "--blue-5", "--radius-lg", "--radius-md", "--radius-sm", "--radius-pill", "--sp-1", "--sp-8", "--fs-hero", "--fs-num", "--fs-num3", "--fs-title", "--fs-body", "--fs-note", "--shadow", "--shadow-lift", "--shadow-soft", "--focus-ring", "--font", "--mono", "--serif", "--ink-950", "--rate-excellent", "--rate-good", "--rate-qualified", "--rate-fail", "--ac-paper", "--ac-raise", "--hb-1-soft", "--hb-5-line"];
const missingTokens = mustTokens.filter((t) => !new RegExp("^\\s*" + t + "\\s*:", "m").test(tokensCss));
ok(missingTokens.length === 0, "tokens.css 覆盖核心 token（画布 / 文字 / 主色 / 圆角 / 间距 / 字号 / 阴影 / 字体 / 档位 / 行动中心 / 看板 / v7 终极端）", missingTokens);
/* v7 终极端：亮暗两套值都在 tokens.css，日间终端为 :root，午夜终端为 [data-theme="dark"] */
const darkBlock = (tokensCss.match(/^\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/m) || [])[1] || "";
const v7Pairs = [["--bg-0", "#f1f3ee", "#0b1015"], ["--card", "#fbfcf9", "#111821"], ["--line", "#d8dfd6", "#1e2a36"], ["--accent", "#4c7a39", "#a9cf8e"], ["--on-accent", "#f7fbf2", "#0b1015"], ["--text", "#111b16", "#e9eff5"], ["--radius-lg", "10px", "10px"], ["--radius-md", "6px", "6px"], ["--radius-sm", "4px", "4px"]];
const badPairs = v7Pairs.filter(([t, light, dark]) => {
  const reL = new RegExp("^\\s*" + t + "\\s*:\\s*([^;]+);", "m");
  const ml = tokensCss.match(reL);
  const md = darkBlock.match(reL);
  const lv = (ml ? ml[1] : "").trim().toLowerCase(), dv = (md ? md[1] : (t.startsWith("--radius") ? lv : "")).trim().toLowerCase();
  return lv !== light || dv !== dark;
});
ok(badPairs.length === 0, "tokens.css v7 双主题取值正确（日间终端 :root / 午夜终端 [data-theme=\"dark\"]）", badPairs);
/* 第三套配色 · 石墨终端：tokens.css 第三块 [data-theme="dark"][data-palette="graphite"]，明暗结构沿用 dark、只覆盖配色 */
const graphiteBlock = (tokensCss.match(/^\[data-theme="dark"\]\[data-palette="graphite"\]\s*\{([\s\S]*?)\n\}/m) || [])[1] || "";
const gPairs = [["--bg-0", "#111214"], ["--card", "#1a1c1e"], ["--line", "#2c2f33"], ["--accent", "#c9cdd2"], ["--on-accent", "#111214"], ["--text", "#eceef0"], ["--muted", "#9ea2a8"], ["--sidebar", "#131517"]];
const badG = gPairs.filter(([t, want]) => {
  const m = graphiteBlock.match(new RegExp("^\\s*" + t + "\\s*:\\s*([^;]+);", "m"));
  return !m || m[1].trim().toLowerCase() !== want;
});
ok(graphiteBlock.length > 0 && badG.length === 0, "tokens.css 石墨终端块（[data-theme=\"dark\"][data-palette=\"graphite\"]）核心取值正确", badG);
const mustGraphite = ["--accent-soft", "--accent-deep", "--cyan", "--amber", "--rose", "--blue-5", "--hm-3", "--ac-teal", "--ac-raise", "--hb-5-line", "--focus-ring", "--shadow-lift"];
const missingG = mustGraphite.filter((t) => !new RegExp("^\\s*" + t + "\\s*:", "m").test(graphiteBlock));
ok(missingG.length === 0, "tokens.css 石墨终端块覆盖语义色 / 热力图 / 行动中心 / 看板 / 焦点环全套 token（与 dark 块同构）", missingG);
ok(appSrc.includes("const THEME_ORDER = [\"light\", \"dark\", \"graphite\"]") && appSrc.includes("cycleTheme() { this.setTheme(this.themeNext); }"), "app.js：三主题顺序 light → dark → graphite + 侧栏一键循环 cycleTheme");
ok(appSrc.includes("themeIcon() { return THEME_META[this.themeKey].icon; }") && appSrc.includes("themeNextName() { return THEME_META[this.themeNext].name; }"), "app.js：主题派生值 themeName / themeIcon / themeNextName 走 THEME_META");
ok(appSrc.includes("normalizeTheme(theme) { return THEME_META[theme] ? theme : \"light\"; }") && appSrc.includes("root.dataset.theme = next === \"graphite\" ? \"dark\" : next") && appSrc.includes("root.dataset.palette = \"graphite\"") && appSrc.includes("else delete root.dataset.palette;"), "app.js：石墨主题映射为 data-theme=\"dark\" + data-palette=\"graphite\"（其它主题清掉 data-palette）");
ok(indexHtml.includes("GRAPHITE") && indexHtml.includes('attributeFilter: ["data-theme", "data-palette"]'), "index.html：theme-color 同步识别 data-palette=graphite");
ok(fs.readFileSync(path.join(ROOT, "js/ui/icons.js"), "utf8").includes('"palette":'), "icons.js 提供 palette 图标（石墨终端主题按钮）");
ok(/--radius-lg:\s*10px/.test(tokensCss) && /--radius-md:\s*6px/.test(tokensCss) && /--radius-sm:\s*4px/.test(tokensCss), "v7 圆角四级：10 / 6 / 4 / pill");
/* 字体：自托管 JetBrains Mono（4 个字重），@font-face 在 01-base.css 顶部，文件真实存在 */
const baseCss = fs.readFileSync(path.join(ROOT, "css/01-base.css"), "utf8");
const monoFaces = [...baseCss.matchAll(/@font-face\s*\{[^}]*JetBrains Mono[^}]*\}/g)];
ok(monoFaces.length === 4, "01-base.css 声明 JetBrains Mono 四个 @font-face 字重", monoFaces.length);
const monoFiles = ["400", "500", "600", "700"].map((w) => "assets/fonts/jetbrains-mono-latin-" + w + ".woff2");
ok(monoFiles.every((f) => baseCss.includes(f) && fs.existsSync(path.join(ROOT, f))), "JetBrains Mono woff2 字体文件存在且被 @font-face 引用", monoFiles.filter((f) => !fs.existsSync(path.join(ROOT, f))));
ok(/--mono:\s*"JetBrains Mono"/.test(tokensCss) && /--serif:\s*var\(--font\)/.test(tokensCss), "等宽 token 首选 JetBrains Mono，衬线别名退回无衬线");
/* 风格守门：不再出现旧版衬线标题 / 1.5px 粗描边 / 大圆角 999px 胶囊按钮 / 深色渐变实底卡片 */
const v7Core = ["css/01-base.css", "css/02-layout.css", "css/07-skin.css"].map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("");
const legacySkin = [/font-family:\s*var\(--serif\)/g, /linear-gradient\(135deg,\s*var\(--accent-deep\)/g, /linear-gradient\(125deg/g, /border:\s*1\.5px/g].map((re) => (v7Core.match(re) || []).length);
ok(legacySkin.every((n) => n === 0), "基础层（01/02/07）不再用衬线标题 / 深色渐变实底 / 1.5px 粗描边（v7 终端：无衬线 + 1px 描边）", legacySkin);
ok(styleCss.includes(".sb-theme"), "07-skin.css 含侧栏主题切换按钮 .sb-theme 样式");
ok(!styleCss.includes(".theme-choice"), "旧主题预览卡 .theme-choice 已移除（现行主题切换走侧栏 .sb-theme）");
ok((styleCss.match(/^\s*:root\s*\{/gm) || []).length === 0, "主壳样式分块不再定义 :root token 块（唯一来源 tokens.css）");
ok((styleCss.match(/^\s*\[data-theme="dark"\]\s*\{/gm) || []).length === 0, "主壳样式分块不再定义 [data-theme=\"dark\"] token 块");
const wdTokDefs = [...wealthCss.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]).sort();
const wdTokAllowed = ["--bg", "--border", "--border-strong", "--danger-bg", "--down", "--font", "--ok-bg", "--radius-md", "--shadow", "--up", "--warn", "--warn-bg"];
ok(JSON.stringify(wdTokDefs) === JSON.stringify(wdTokAllowed), "wealth.css 只在 .wd-page 里定义理财专属 / 别名 token（其余继承 tokens.css）", wdTokDefs);

/* ---- 11. P0③ 单次任务归档生命周期：列表归档池可见 / 可恢复 / 可删除，抽屉有恢复与删除入口 ---- */
ok(acTpl.includes("archivedOneOffTasks"), "行动中心模板引用 archivedOneOffTasks（已归档单次任务池）");
ok(acTpl.includes("oneOffArchOpen"), "已归档任务池折叠态 oneOffArchOpen 已绑定");
ok(acTpl.includes("restoreArchivedTask"), "模板引用 restoreArchivedTask（池内 / 抽屉恢复）");
ok(acTpl.includes("confirmRemoveAction"), "模板引用 confirmRemoveAction（删除先走确认）");
ok(/async confirmRemoveAction\(task\)\s*\{[\s\S]*?this\.removeAction\(task\)/.test(appSrc), "confirmRemoveAction 确认后调用 removeAction（模板删除入口 → 确认 → removeAction 调用链，P0③ 回归点）");
ok(acTpl.includes("已归档任务"), "列表底部有「已归档任务」折叠池标题");
ok(acTpl.includes("封存 · 可恢复或删除"), "已归档任务池说明文案");
ok(acTpl.includes('<option value="archived">已归档</option>'), "抽屉单次任务状态下拉含「已归档」选项（归档后不再显示错位）");
ok(count(acTpl, /删除任务/g) === 1 && acTpl.includes('<button class="btn btn-sm btn-danger" @click="confirmRemoveAction(selectedTask)">删除任务</button>'), "抽屉操作区有共享「删除任务」按钮（位于周期/单次分支之外，两类任务抽屉都渲染，走 confirmRemoveAction）", count(acTpl, /删除任务/g));
ok(acTpl.includes('@click.stop="restoreArchivedTask(t)"') && acTpl.includes('@click.stop="confirmRemoveAction(t)"'), "归档池行内有「恢复」「删除」操作且阻止冒泡");
ok(appSrc.includes("archivedOneOffTasks()"), "app.js 定义 archivedOneOffTasks computed");
ok(appSrc.includes("oneOffArchOpen: false"), "app.js data 新增 oneOffArchOpen 折叠态");
const restoreBlock = (appSrc.match(/restoreArchivedTask\(task\)\s*\{([\s\S]*?)\n\s{6}\},/) || [])[1] || "";
ok(restoreBlock.includes('task.status = "todo"') && restoreBlock.includes('task.completedAt = ""') && restoreBlock.includes("this.saveTasks()") && restoreBlock.includes("已恢复任务："), "restoreArchivedTask 置 todo、清 completedAt、落库并提示");
ok(appSrc.includes('askConfirm("删除任务 [" + task.title + "]？"') && appSrc.includes("删除后任务及其完成记录将被移除，无法恢复。") && appSrc.includes('{ confirmText: "删除", danger: true }'), "confirmRemoveAction 走危险确认弹窗（标题 / 文案 / 危险按钮）");
const removeBlock = (appSrc.match(/removeAction\(action\)\s*\{([\s\S]*?)\n\s{6}\},/) || [])[1] || "";
ok(removeBlock.includes("this.tasks = (this.tasks || []).filter") && removeBlock.includes("delete this.taskLogs[action.id]") && removeBlock.includes("this.selectedTaskId === action.id") && removeBlock.includes("this.saveActions()"), "removeAction 保留同步删除语义（tasks / taskLogs / saveActions）并清空选中态关闭抽屉");

/* ---- 12. P1① 结束重复 + 单次例外（skip/move）+ 错过留痕：UI 层 ---- */
/* 行动中心模板：已结束重复池 / 折叠态 / 恢复入口 / 抽屉结束日期编辑 */
ok(acTpl.includes("endedRecurringTasks"), "行动中心模板引用 endedRecurringTasks（已结束重复池）");
ok(acTpl.includes("recurEndedOpen"), "已结束重复池折叠态 recurEndedOpen 已绑定");
ok(acTpl.includes("resumeEndedRecurring(t)"), "结束池行内有「恢复重复」入口");
ok(acTpl.includes("已结束重复"), "列表底部有「已结束重复」池标题");
ok(acTpl.includes("setTaskEnd(selectedTask"), "抽屉结束重复输入走 setTaskEnd 守卫（不 v-model 直写）");
ok(acTpl.includes("clearTaskEnd(selectedTask"), "抽屉有「永不结束」清除入口 clearTaskEnd");
ok(!acTpl.includes('v-model="selectedTask.endDate"'), "抽屉结束日期不用 v-model 直接写 selectedTask.endDate");
ok(acTpl.includes("actionDraft.schedEnd"), "行动中心快捷添加表单绑定 actionDraft.schedEnd");
/* 抽屉单次例外区：未来排程跳过 / 改期、已设例外取消、错过留痕 */
ok(acTpl.includes("skipTaskOccurrence(selectedTask"), "抽屉未来排程有「跳过这次」skipTaskOccurrence");
ok(acTpl.includes("moveTaskOccurrence(selectedTask"), "抽屉未来排程有「改期…」moveTaskOccurrence");
ok(acTpl.includes("clearTaskOccurrenceException(selectedTask"), "已设例外有「取消」clearTaskOccurrenceException");
ok(acTpl.includes("taskMissed(selectedTask"), "抽屉展示错过留痕 taskMissed");
ok(acTpl.includes("taskExceptions(selectedTask"), "抽屉展示已设例外 taskExceptions");
ok(acTpl.includes("taskUpcoming(selectedTask"), "抽屉展示未来排程 taskUpcoming");
ok(acTpl.includes("结束重复"), "抽屉有「结束重复」标签");
ok(acTpl.includes("ac-recur-ex"), "抽屉例外区使用 ac-recur-ex 样式容器");
/* 日历 chip 例外态类名与 title 后缀 */
ok(acTpl.includes("taskDayMark(t, day.date)==='skip'") && acTpl.includes("taskDayMark(t, day.date)==='moved'") && acTpl.includes("taskDayMark(t, day.date)==='missed'"), "日历 chip 按 occurrenceMark 加 skip/moved/missed 类");
ok(acTpl.includes("已跳过这次") && acTpl.includes("已改期") && acTpl.includes("已错过"), "日历 chip title 追加跳过 / 改期 / 错过后缀");
/* 抽屉禁态按钮覆盖 ended / skipped */
ok(acTpl.includes("code === 'ended' ? '已结束重复'") && acTpl.includes("code === 'skipped' ? '本次已跳过'"), "抽屉禁态文案覆盖「已结束重复」「本次已跳过」");
/* 看板周期卡显示结束标签 */
ok(acTpl.includes("taskEndLabel(task)"), "看板周期卡 meta 显示 taskEndLabel");
/* app.js：computed / 守卫转发 / 新方法 / 锚点 past_end */
ok(appSrc.includes("endedRecurringTasks()"), "app.js 定义 endedRecurringTasks computed");
ok(appSrc.includes("!Tasks.isRecurringEnded(t, E.today())"), "idleRecurringTasks 排除已结束任务（暂停且结束归结束池）");
ok(appSrc.includes("Tasks.isRecurringEnded(t, today)"), "boardCols 周期分支排除 ended（boardSource 只覆盖单次，周期手动循环需补守卫）");
ok(appSrc.includes("Tasks.occurrenceMark(t, lg, date, today)"), "calendarDays 用 occurrenceMark 统一标记");
ok(appSrc.includes("Tasks.endDateChangeBlock("), "setTaskEnd / createTask 走 endDateChangeBlock 守卫");
ok(appSrc.includes("Tasks.moveOccurrenceBlock(") && appSrc.includes("Tasks.skipOccurrenceBlock("), "跳过 / 改期走领域守卫");
ok(appSrc.includes('block.code === "past_end"'), "setTaskAnchor 处理 past_end（新锚点晚于结束日）");
ok(appSrc.includes("resumeEndedRecurring(t)"), "app.js 定义 resumeEndedRecurring");
ok(appSrc.includes("skipTaskOccurrence(t, date)") && appSrc.includes("moveTaskOccurrence(t, date)") && appSrc.includes("clearTaskOccurrenceException(t, date)"), "app.js 定义跳过 / 改期 / 取消例外方法");
ok(appSrc.includes('task.endDate = val') && appSrc.includes('task.endDate = ""'), "setTaskEnd 落库 / clearTaskEnd 清空 endDate");
ok(appSrc.includes("endDate: options.endDate"), "createAction 透传 endDate 到 createTask");
ok(appSrc.includes("schedEnd: \"\""), "addAction 成功后重置 actionDraft.schedEnd");
ok(appSrc.includes('block.code === "ended"') && appSrc.includes('block.code === "skipped"'), "completeAction 拦截 ended / skipped");
/* 今日页模板：表单结束日期 + 行内结束标签 */
ok(todayTpl.includes("actionDraft.schedEnd"), "今日页添加表单绑定 actionDraft.schedEnd");
ok(todayTpl.includes("taskEndLabel(a)"), "今日页周期行 meta 显示 taskEndLabel");

/* ---- P1⑥ 三层校验统一：排程参数输入框按类型动态 min/max，不再硬编码统一 1–365 ---- */
ok(!acTpl.includes('max="365"') && !todayTpl.includes('max="365"'), "任务排程输入框不再硬编码统一 max=365（习惯表单 max=30 不受影响）");
ok(acTpl.includes(":min=\"schedMin(") && acTpl.includes(":max=\"schedMax("), "行动中心排程输入框绑定动态 schedMin/schedMax");
ok(todayTpl.includes(":min=\"schedMin(actionDraft.schedType)\"") && todayTpl.includes(":max=\"schedMax(actionDraft.schedType)\""), "今日页表单排程输入框绑定动态 schedMin/schedMax");
ok(acTpl.includes("v-if=\"a.schedType === 'weeklyOn'\"") && acTpl.includes("v-for=\"d in 7\""), "weeklyOn 仍是 1–7 星期下拉");
ok(appSrc.includes("schedLimit(type)") && appSrc.includes("schedMin(type)") && appSrc.includes("schedMax(type)"), "app.js 暴露 schedLimit/schedMin/schedMax 转发到 domain");
ok((appSrc.match(/Tasks\.scheduleParamBlock\(/g) || []).length >= 2, "createTask 与 setTaskSchedule 写入口都走 Tasks.scheduleParamBlock");
ok(appSrc.includes("event.target.value = typeChanged ? t.schedType : t.schedN"), "setTaskSchedule 拒绝后复原输入框为原值");
const schedCalls = acTpl.match(/setTaskSchedule\([^)]*\)/g) || [];
ok(schedCalls.length >= 6 && schedCalls.every((c) => c.includes("$event")), "行动中心所有 setTaskSchedule 调用都传 $event（拒绝后可复原）", { count: schedCalls.length });
ok(appSrc.includes("Tasks.scheduleDefaultN(this.actionDraft.schedType)"), "onActionSchedTypeChange 默认 N 走 domain scheduleDefaultN");
/* ---- 13. P1③ 抽屉完成历史 / ④ 日历 daily·weekly 降噪 / ⑦ 今日页全量任务 ---- */
/* ③ 抽屉「完成历史」小节 + taskHistory 方法绑定（只读派生，不写库） */
ok(acTpl.includes("完成历史"), "抽屉包含「完成历史」小节");
ok(acTpl.includes("taskHistory(selectedTask)"), "抽屉完成历史绑定 taskHistory(selectedTask)");
ok(acTpl.includes("暂无完成记录"), "无完成记录时显示「暂无完成记录」");
ok(acTpl.includes("共 {{ taskHistory(selectedTask, 9999).length }} 次完成"), "完成历史显示总次数");
ok(acTpl.includes("taskDateLabel(d)"), "完成历史日期复用 taskDateLabel（MM-DD 周X）");
ok(appSrc.includes("taskHistory(t, limit)") && appSrc.includes("Tasks.completionHistory("), "app.js 转发 taskHistory 到 Tasks.completionHistory");
/* ④ 日历降噪：occurrenceMark 是唯一标记来源，calendarDays 不另写 daily/weekly 过滤规则 */
ok(appSrc.includes("Tasks.occurrenceMark(t, lg, date, today)"), "calendarDays 统一走 occurrenceMark（④ 降噪规则在 domain，UI 不复制）");
/* ⑦ 今日页：去掉 slice(0,3) 截断与「还有 N 个待办」行，全部任务渲染，保留计数与查看全部 */
ok(appSrc.includes("todayActions() { return this.actionList; }") && !appSrc.includes("this.actionList.slice(0, 3)"), "todayActions 返回全部 actionList（去掉 slice(0,3) 截断）");
ok(!appSrc.includes("moreActionCount"), "moreActionCount 已删除（无死引用）");
ok(todayTpl.includes('v-for="a in todayActions"') && todayTpl.includes('v-if="todayActions.length"'), "今日页遍历 todayActions 渲染全部任务行");
ok(!todayTpl.includes(".slice(0, 3)"), "今日页模板无 slice(0,3) 截断");
ok(!todayTpl.includes("moreActionCount") && !todayTpl.includes("个待办"), "今日页移除「还有 N 个待办」截断行");
ok(todayTpl.includes("{{ actionList.length }}") && todayTpl.includes("goPage('action-center')"), "今日页保留 sec-count 计数与「查看全部」入口");
/* ---- 14. P1② UI：任务积分触发 + 积分规则 + 周复盘/仪表盘任务统计 + 月报传参 ---- */
const shopSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-shop.mixin.js"), "utf8");
const reviewMixinSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-review.mixin.js"), "utf8");
const dashMixinSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-dashboard.mixin.js"), "utf8");
/* 商城积分规则卡片新增两条（分值取 RULES.POINTS，不写死数字） */
ok(shopSrc.includes('name: "完成任务"') && shopSrc.includes("P.taskDone"), "积分规则含「完成任务」+P.taskDone");
ok(shopSrc.includes('name: "每周目标达成"') && shopSrc.includes("P.taskWeek"), "积分规则含「每周目标达成」+P.taskWeek");
ok(shopSrc.includes("跳过、改期不算完成"), "完成任务规则说明含「跳过、改期不算完成」");
ok(shopSrc.includes("自然周内完成达标，每周一次"), "周目标规则说明含「自然周内完成达标，每周一次」");
/* award 包装：调 Points 纯函数，有 added 才更新内存并 savePointLogs，返回新增分值 */
ok(/awardTaskDone\(task, date\)\s*\{[\s\S]*?P\.earnTaskDone\(this\.pointLogs, task, date\)[\s\S]*?if \(r\.added\)[\s\S]*?this\.savePointLogs\(\)/.test(shopSrc), "awardTaskDone 调 earnTaskDone 且有新增才 savePointLogs");
ok(/awardTaskWeek\(task, date\)\s*\{[\s\S]*?P\.earnTaskWeek\(this\.pointLogs, task, this\.taskLogs \|\| \{\}, date\)/.test(shopSrc), "awardTaskWeek 调 earnTaskWeek 并传 taskLogs");
ok(shopSrc.includes("tasks: this.tasks, taskLogs: this.taskLogs"), "rebuildPoints 的 store 追加 tasks/taskLogs");
/* app.js 完成触发：只奖不罚、幂等；撤销/归档/恢复/提升不撤分 */
ok(/completeAction\(action\)[\s\S]*?awardTaskDone\(action, today\)[\s\S]*?awardTaskWeek\(action, today\)/.test(appSrc), "completeAction 周期分支完成后发 taskDone + taskWeek");
ok(/completeAction\(action\)[\s\S]*?awardTaskDone\(action, action\.completedAt\)/.test(appSrc), "completeAction 单次分支完成后发 taskDone");
ok(/toggleTask\(task\)[\s\S]*?if \(toDone\) this\.awardTaskDone\(task, task\.completedAt\)/.test(appSrc), "toggleTask 单次切到 done 时发分");
ok(/addBoardTask\(colKey\)[\s\S]*?this\.awardTaskDone\(t, t\.completedAt\)/.test(appSrc), "addBoardTask 建到 done 列后发分");
ok(/moveTaskToStatus\(task, colKey, beforeTaskId\)[\s\S]*?if \(colKey === "done"\) this\.awardTaskDone\(task, task\.completedAt\)/.test(appSrc), "moveTaskToStatus 单次移到 done 后发分");
ok(/onTaskStatusChange\(task\)[\s\S]*?if \(task\.status === "done" && !Tasks\.isRecurring\(task\)\) this\.awardTaskDone/.test(appSrc), "onTaskStatusChange 单次变 done 发分（周期不在此发）");
ok(appSrc.includes("tasks: this.tasks, taskLogs: this.taskLogs"), "genMonthReport 的 store 追加 tasks/taskLogs");
ok(/recentDoneActions\(\)[\s\S]*?!Tasks\.isRecurring\(a\) && a\.status === "done"/.test(appSrc), "recentDoneActions 排除周期任务（周期完成只认 taskLogs）");
/* 周复盘：weekTaskStats 解析 wKey → 周一~周日，走统一事实源；模板 review-brief 加一行 */
ok(reviewMixinSrc.includes("weekTaskStats()") && /T\.taskCompletionSummary\(this\.tasks, this\.taskLogs, mon, sun, E\.today\(\)\)/.test(reviewMixinSrc), "review computed weekTaskStats 用周一~周日调 taskCompletionSummary");
ok(reviewMixinSrc.includes("const E = window.Engine, R = window.RULES, S = window.Store, T = window.Tasks"), "review mixin 顶部引入 window.Tasks");
ok(TPL.review.includes("本周任务：已完成 {{ weekTaskStats.counts.done }}") && TPL.review.includes("weekTaskStats.counts.skipped") && TPL.review.includes("weekTaskStats.counts.moved") && TPL.review.includes("weekTaskStats.counts.missed"), "复盘顶部 review-brief 展示本周任务四项统计");
/* 仪表盘：dash() store 传参 + 本月任务卡片 */
ok(dashMixinSrc.includes("tasks: this.tasks,") && dashMixinSrc.includes("taskLogs: this.taskLogs"), "dash() 的 store 追加 tasks/taskLogs");
ok(TPL.dashboard.includes("本月任务") && TPL.dashboard.includes("dash.tasks.counts.done") && TPL.dashboard.includes("dash.tasks.counts.skipped") && TPL.dashboard.includes("dash.tasks.counts.moved") && TPL.dashboard.includes("dash.tasks.counts.missed"), "仪表盘新增「本月任务」卡片四项数字");
ok(TPL.dashboard.includes("周期任务按 taskLogs 计，单次按完成态计；跳过、改期不算完成"), "本月任务卡片含统一口径小字");

/* ---- P2-A 四种新排程类型端到端：下拉选项 + 条件控件 + app.js 方法绑定 ---- */
["每周多选", "每月第 N 个周几", "每年", "每年农历"].forEach((label) => {
  ok(acTpl.includes(">" + label + "</option>") && todayTpl.includes(">" + label + "</option>"), "行动中心与今日页排程下拉都含「" + label + "」选项");
});
ok(todayTpl.includes("toggleActionWeekday(d)") && acTpl.includes("toggleActionWeekday(d)"), "添加表单 weeklyDays 7 个切换按钮绑定 toggleActionWeekday");
ok(acTpl.includes("toggleTaskWeekday(selectedTask, d)"), "抽屉 weeklyDays 按钮绑定 toggleTaskWeekday");
ok(acTpl.includes("setTaskScheduleExtra(selectedTask.id") && appSrc.includes("setTaskScheduleExtra(id, extra, event)"), "抽屉 extra 编辑走 setTaskScheduleExtra");
ok(acTpl.includes("setTaskLunarPart(selectedTask, 'm'") && acTpl.includes("setTaskLunarPart(selectedTask, 'd'"), "抽屉农历月/日下拉绑定 setTaskLunarPart");
ok(todayTpl.includes("onActionLunarPart('m'") && todayTpl.includes("onActionLunarPart('d'"), "今日页农历月/日下拉绑定 onActionLunarPart");
ok(acTpl.includes("lunarMonthName(m)") && acTpl.includes("lunarDayName(d)") && todayTpl.includes("lunarMonthName(m)"), "模板农历月/日文案走 lunarMonthName/lunarDayName");
ok(appSrc.includes("Tasks.scheduleDefaultExtra(this.actionDraft.schedType, this.actionDraft.dueDate") && appSrc.includes("Tasks.scheduleDefaultExtra(type, t.dueDate"), "换类型默认 extra 走 scheduleDefaultExtra（草稿与抽屉）");
ok(appSrc.includes("schedExtra: sc.extra") && appSrc.includes("remindTime: options.remindTime || \"\""), "createTask 落库 schedExtra/remindTime");
ok(appSrc.includes("schedExtra: this.actionDraft.schedExtra") && appSrc.includes("schedExtra: \"\""), "addAction 透传 schedExtra 并在成功后重置");
ok(appSrc.includes("Tasks.scheduleExtraBlock("), "createTask 与 setTaskScheduleExtra 写入口走 scheduleExtraBlock");
ok(acTpl.includes(":value=\"5\">最后一个"), "monthlyWeekday 序数下拉含「最后一个」(n=5)");
ok(acTpl.includes("按起始日的月-日每年重复") && todayTpl.includes("按起始日的月-日每年重复"), "yearly 表单有月-日重复提示文案");
ok(acTpl.includes("hl-sched-label") && acTpl.includes("taskSchedLabel(a)") && acTpl.includes("taskSchedLabel(t)"), "列表行新类型显示只读排程 label（详细参数进抽屉）");
ok(appSrc.includes("cur.extra !== sc.extra") && appSrc.includes("t.schedExtra = sc.extra"), "setTaskSchedule 变化比较含 extra 并持久化");

/* ---- 15. P2-B 任务提醒（remindTime + 到点提醒）：抽屉 / 表单 / 行内 / 轮询 / CSS ---- */
/* 抽屉提醒行：time 输入走 setTaskRemindTime，清除走 clearTaskRemindTime，提示由本机服务弹 Windows 通知 */
ok(acTpl.includes('aria-label="提醒时间"') && acTpl.includes("setTaskRemindTime(selectedTask, $event)"), "行动中心抽屉提醒时间 input 绑定 setTaskRemindTime");
ok(acTpl.includes("clearTaskRemindTime(selectedTask)"), "抽屉有清除提醒按钮 clearTaskRemindTime");
ok(acTpl.includes("当天到点提醒（由本机服务弹 Windows 通知）"), "抽屉提醒行含「由本机服务弹 Windows 通知」提示");
/* 两个新建表单都有可选提醒时间，绑定 actionDraft.remindTime */
ok(todayTpl.includes('v-model="actionDraft.remindTime"') && acTpl.includes('v-model="actionDraft.remindTime"'), "今日页与行动中心添加表单都绑定 actionDraft.remindTime");
ok(todayTpl.includes('type="time"') && acTpl.includes('type="time"'), "两个添加表单都有 time 输入");
/* 任务行 / 看板卡片展示 ⏰ 标签 */
ok(todayTpl.includes("taskRemindLabel(a)") && todayTpl.includes('class="task-remind"'), "今日任务行渲染 taskRemindLabel 的 ⏰ 标签");
ok(acTpl.includes("taskRemindLabel(a)") && acTpl.includes('class="ac-tag task-remind"'), "行动中心列表行渲染 ⏰ 标签");
ok(acTpl.includes("taskRemindLabel(task)") && acTpl.includes('class="kb-chip task-remind"'), "看板卡片 meta 渲染 ⏰ 标签");
/* app.js：domain 转发 + 轮询四件套 + 持久化 / 重置 / 去重 / 生命周期 */
ok(appSrc.includes("taskRemindLabel(t)") && appSrc.includes("Tasks.remindTimeOf(t)"), "app.js taskRemindLabel 转发 Tasks.remindTimeOf");
ok(appSrc.includes("Tasks.dueReminders(") && appSrc.includes("checkReminders()") && appSrc.includes("startRemindTimer()") && appSrc.includes("nowHHMM()"), "app.js 含 dueReminders/checkReminders/startRemindTimer/nowHHMM");
ok(appSrc.includes("setTaskRemindTime(task, event)") && appSrc.includes("clearTaskRemindTime(task)"), "app.js 定义 setTaskRemindTime / clearTaskRemindTime");
ok(appSrc.includes("remindTime: options.remindTime || \"\"") && appSrc.includes("remindTime: this.actionDraft.remindTime"), "createAction 透传 remindTime 到 createTask，addAction 传草稿值");
ok(appSrc.includes('schedEnd: "", remindTime: ""'), "addAction 成功后重置 actionDraft.remindTime");
ok(appSrc.includes("actionDraft: { title: \"\", dueDate: \"\", status: \"next\", schedType: \"none\", schedN: 1, schedExtra: \"\", schedEnd: \"\", remindTime: \"\" }"), "actionDraft 初始含 remindTime 空串");
ok(appSrc.includes('r.id + "@" + today + "@" + r.remindTime'), "checkReminders 用 id@today@remindTime 会话内去重");
ok(appSrc.includes("this.startRemindTimer()") && appSrc.includes("clearInterval(this._remindTimer)"), "mounted 启动提醒轮询、beforeUnmount 清理定时器");
ok(appSrc.includes("setInterval(() => { try { this.checkReminders(); } catch (e) { /* 轮询异常不炸定时器 */ } }, 30000)"), "提醒轮询间隔 30s 且异常不炸定时器");
/* 前端不再用浏览器通知：桌面系统通知统一由服务端定时任务弹；app.js 只保留页面内 flash 与会话内去重 */
ok(!appSrc.includes("new window.Notification") && !appSrc.includes("requestPermission"), "任务提醒不再用浏览器 Notification（系统通知统一由服务端弹）");
ok(appSrc.includes("到点由本机服务弹 Windows 通知"), "setTaskRemindTime 成功提示含「到点由本机服务弹 Windows 通知」");
const anniSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-anniversary.mixin.js"), "utf8");
ok(!anniSrc.includes("new window.Notification") && !anniSrc.includes("enableNotif") && !anniSrc.includes("notifPerm") && !anniSrc.includes("notifMap") && !anniSrc.includes("notifOn"), "纪念日 mixin 已清掉浏览器通知字段与方法");
ok(TPL.countdown.includes("本机服务提醒") && !TPL.countdown.includes("enableNotif") && !TPL.countdown.includes("notifOn"), "countdown 头部为静态本机服务提示，无开启/已开启按钮");
/* CSS：行内胶囊 + 抽屉提示样式存在且复用 token */
const actionCss = fs.readFileSync(path.join(ROOT, "css/06-action-center.css"), "utf8");
ok(actionCss.includes(".task-remind") && actionCss.includes(".ac-drawer-remind-hint"), "06-action-center.css 含 .task-remind 与抽屉提示样式");
/* P3 子任务清单（方案 A 轻量 checklist）：抽屉子任务区 / 列表标签 / 看板进度条 / 今日页与周期总览徽标 */
["ac-subtask-box", "ac-subtask-list", "ac-subtask-check", "ac-subtask-text", "ac-subtask-del", "ac-subtask-input", "每次出现重新勾", "toggleSubtask(selectedTask", "renameSubtask(selectedTask", "removeSubtask(selectedTask", "addSubtask(selectedTask", "subtaskDraft"].forEach((needle) => { ok(acTpl.includes(needle), "抽屉子任务区：" + needle); });
ok(acTpl.includes('class="ac-tag subtask"') && acTpl.includes('name="list-todo"'), "列表 / 已完成 / 周期分组行显示子任务进度标签（ac-tag subtask）");
ok(acTpl.includes("kb-subtasks") && acTpl.includes("kb-subtask-bar") && acTpl.includes("taskChecklistPct(task)"), "看板卡片显示子任务进度条");
ok(todayTpl.includes("task-subtask-chip"), "今日页任务行显示子任务进度 chip");
ok(TPL.recurring.includes('class="ac-tag subtask"'), "周期任务总览行显示子任务进度标签");
ok(actionCss.includes(".ac-subtask-check") && actionCss.includes(".ac-subtask-text") && actionCss.includes(".kb-subtask-bar") && actionCss.includes(".ac-tag.subtask"), "06-action-center.css 含子任务抽屉 / 看板 / 标签样式");
ok(/toggleSubtask\(task, id\)\s*\{[\s\S]*?recurringCompleteBlock[\s\S]*?this\.completeAction\(task\)/.test(appSrc), "toggleSubtask：周期先过完成守卫，全部勾完调用 completeAction 自动完成父任务");

/* ---- 16. P2-C 周期任务总览页（page='recurring'）：模板挂载 + 汇总分组 + 行操作 + app.js 包装方法 ---- */
const recurringSrc = fs.readFileSync(path.join(ROOT, "js/ui/templates/recurring.js"), "utf8");
ok(typeof TPL.recurring === "string" && TPL.recurring.length > 200, "recurring 模板存在且非空");
ok(TPL.full.includes("page==='recurring'") && TPL.full.includes("recurringOverview"), "T.full 已并入 recurring 页（主壳渲染）");
ok(indexHtml.includes('js/ui/templates/recurring.js'), "index.html 模板脚本区引入 recurring.js");
ok(indexHtml.indexOf("templates/countdown.js") < indexHtml.indexOf("templates/recurring.js") && indexHtml.indexOf("templates/recurring.js") < indexHtml.indexOf("templates/_full.js"), "recurring.js 位于 countdown.js 之后、_full.js 之前");
ok(recurringSrc.includes('LS.register("ui.templates.recurring", ["ui.templates"], T.recurring)'), "recurring 模板按约定 LS.register 依赖 ui.templates");
ok(TPL.recurring.includes("page==='recurring'") && TPL.recurring.includes("recurringOverview.groups"), "recurring 页根 section 条件与分组 v-for");
ok(TPL.recurring.includes("v-if=\"recurringOverview.summary.total\""), "汇总卡/分组块按 recurringOverview.summary.total 显隐（total 在 summary 内）");
ok(TPL.recurring.includes("返回行动中心") && TPL.recurring.includes("goPage('action-center')"), "页头返回按钮回行动中心");
ok(acTpl.includes("rec-entry-btn") && acTpl.includes("goPage('recurring')"), "行动中心列表工具区有「周期总览」入口按钮");
["启用中", "已暂停", "已结束重复", "已归档", "今日应做"].forEach((label) => {
  ok(TPL.recurring.includes(label), "总览页汇总/分组含文案：" + label);
});
["summary.active", "summary.paused", "summary.ended", "summary.archived", "summary.dueToday"].forEach((f) => {
  ok(TPL.recurring.includes(f), "汇总卡绑定 recurringOverview." + f);
});
["item.label", "item.stateText", "item.nextText", "item.endLabel", "item.doneCount", "item.missedCount", "item.exceptionCount"].forEach((f) => {
  ok(TPL.recurring.includes(f), "总览行展示字段：" + f);
});
["openTaskFromOverview", "pauseRecurringFromOverview", "resumeRecurringFromOverview", "archiveRecurringFromOverview", "restoreRecurringFromOverview"].forEach((m) => {
  ok(TPL.recurring.includes(m), "总览行操作绑定方法：" + m);
});
[["详情", "openTaskFromOverview(item.task)"], ["暂停", "pauseRecurringFromOverview(item.task)"], ["启用", "resumeRecurringFromOverview(item.task)"], ["归档", "archiveRecurringFromOverview(item.task)"], ["恢复重复", "resumeRecurringFromOverview(item.task)"], ["恢复", "restoreRecurringFromOverview(item.task)"]].forEach(([label, binding]) => {
  ok(TPL.recurring.includes(">" + label + "<") && TPL.recurring.includes(binding), "操作按钮「" + label + "」绑定 " + binding);
});
ok(TPL.recurring.includes("还没有周期任务") && TPL.recurring.includes("rec-empty"), "全部为空时显示空态「还没有周期任务」");
ok(TPL.recurring.includes("v-if=\"item.missedCount > 0\""), "错过数仅 >0 时显示");
/* app.js computed：四分组顺序 + 纯函数复用 */
ok(appSrc.includes("recurringOverview()"), "app.js 定义 recurringOverview computed");
const gOrder = ["active", "paused", "ended", "archived"].map((k) => appSrc.indexOf('key: "' + k + '"'));
ok(gOrder.every((i) => i >= 0) && gOrder[0] < gOrder[1] && gOrder[1] < gOrder[2] && gOrder[2] < gOrder[3], "分组顺序固定为 启用中/已暂停/已结束重复/已归档", gOrder);
ok(appSrc.includes("Tasks.isRecurring(t)") && appSrc.includes("Tasks.scheduleLabel(t, today)") && appSrc.includes("Tasks.recurState(t, tlogs, today)"), "overview 复用 isRecurring/scheduleLabel/recurState");
ok(appSrc.includes("Tasks.completionHistory(t, tlogs, 100000).length") && appSrc.includes("Tasks.missedOccurrences(t, tlogs, today).length") && appSrc.includes("Tasks.exceptionsOf(t, tlogs)"), "overview 完成次数/错过数/例外数走 domain 纯函数");
ok(appSrc.includes("Tasks.isRecurringEnded(t, today)") && appSrc.includes('t.status === "archived"'), "分类优先级 archived → ended → paused → active");
ok(appSrc.includes("dueToday++"), "今日应做仅统计启用中且 st.state==='due'");
/* app.js 包装方法：转发既有动作，不重复造逻辑 */
ok(/openTaskFromOverview\(t\)\s*\{[\s\S]*?this\.goPage\("action-center"\)[\s\S]*?this\.selectedTaskId = t\.id/.test(appSrc), "openTaskFromOverview 切回行动中心并设置 selectedTaskId 打开抽屉");
ok(/pauseRecurringFromOverview\(t\)\s*\{[^}]*this\.pauseRecurringTask\(t\)/.test(appSrc), "pauseRecurringFromOverview 转发 pauseRecurringTask");
ok(/resumeRecurringFromOverview\(t\)\s*\{[\s\S]*?Tasks\.isRecurringEnded\(t, E\.today\(\)\)[\s\S]*?this\.resumeEndedRecurring\(t\)[\s\S]*?this\.toggleRecurringActive\(t\)/.test(appSrc), "resumeRecurringFromOverview：已结束走 resumeEndedRecurring，否则 toggleRecurringActive 启用");
ok(/archiveRecurringFromOverview\(t\)\s*\{[^}]*this\.archiveTask\(t\)/.test(appSrc), "archiveRecurringFromOverview 转发 archiveTask");
ok(/restoreRecurringFromOverview\(t\)\s*\{[^}]*this\.restoreAndEnableRecurringTask\(t\)/.test(appSrc), "restoreRecurringFromOverview 转发 restoreAndEnableRecurringTask（取消归档回启用中）");

/* ---- 17. 2026-12-22 奖励 B「货架橱窗」+ 设置 C「运维终端」排版层 ---- */
const shopTpl = TPL.shop, tailTpl = TPL.tail;
const css13 = fs.readFileSync(path.join(ROOT, "css/13-rewards-showcase.css"), "utf8");
const css14 = fs.readFileSync(path.join(ROOT, "css/14-settings-ops.css"), "utf8");
const stripCmt = (c) => c.replace(/\/\*[\s\S]*?\*\//g, "");
ok(indexHtml.includes('href="css/13-rewards-showcase.css"') && indexHtml.includes('href="css/14-settings-ops.css"'), "index.html 挂载 13 / 14 两个排版层");
ok(indexHtml.indexOf("css/12-data-bento.css") < indexHtml.indexOf("css/13-rewards-showcase.css") && indexHtml.indexOf("css/13-rewards-showcase.css") < indexHtml.indexOf("css/14-settings-ops.css") && indexHtml.indexOf("css/14-settings-ops.css") < indexHtml.indexOf("css/wealth.css"), "13 / 14 依次排在 12 之后、wealth.css 之前");
[["13-rewards-showcase.css", css13], ["14-settings-ops.css", css14]].forEach(([name, c]) => {
  ok(!/^\s*:root\s*\{/m.test(c) && !/^\s*\[data-theme="dark"\]\s*\{/m.test(c), name + " 不定义 token 块（只消费 tokens.css 变量）");
});
ok((css13.match(/\.shop-page\b/g) || []).length >= 60 && css13.includes(".shop-page .rw-grid4") && css13.includes(".shop-page .rw-balbar") && css13.includes(".shop-page .rw-bottom"), "13-rewards-showcase.css 规则全部限定在 .shop-page 下，含余额条 / 4 列网格 / 底部两栏");
ok((css14.match(/\.ops-page\b/g) || []).length >= 60 && css14.includes(".ops-page .ops-grid") && css14.includes(".ops-page .ops-dbgrid") && css14.includes(".ops-page .ops-cmdbar"), "14-settings-ops.css 规则全部限定在 .ops-page 下，含 12 栏网格 / 数据库 7+5 / 命令行");
ok(!/#[0-9a-fA-F]{3,8}\b/.test(stripCmt(css13)), "13-rewards-showcase.css 不写 hex 颜色（全部走 token）");
ok(css13.includes("@media (max-width: 1100px)") && css13.includes("@media (max-width: 640px)") && css13.includes("@media (max-width: 460px)"), "13 含 1100 / 640 / 460 响应式断点");
ok(css14.includes("@media (max-width: 1100px)") && css14.includes("@media (max-width: 860px)") && css14.includes("@media (max-width: 640px)"), "14 含 1100 / 860 / 640 响应式断点");
/* —— 奖励 B 模板结构 —— */
ok(shopTpl.includes('class="shop-page"') && shopTpl.includes('class="rw-top"') && shopTpl.includes("rw-kick"), "奖励页根 section 带 .shop-page，页头 kicker + 大标题 + 摘要");
ok(shopTpl.includes('class="rw-balbar"') && shopTpl.includes("rw-bb-big") && shopTpl.includes("rw-bb-next") && shopTpl.includes('class="rw-bar"'), "余额条：可兑换 / 今日 / 总积分 / 已兑换 / 下一奖励 + 进度条");
ok(shopTpl.includes('class="rw-cats"') && shopTpl.includes('class="rw-grid4"') && shopTpl.includes('class="rw-card"') && shopTpl.includes('class="rw-bottom"'), "分类筛选 chips + 4 列商品卡 + 底部两栏（流水 + 规则）");
ok(shopTpl.includes('class="rw-panel rw-feedp"') && shopTpl.includes('class="rw-panel rw-rulesp"'), "底部左 7 列积分流水（rw-feedp）+ 右 5 列积分获取规则（rw-rulesp）");
ok(shopTpl.includes("rwCat='全部'") && shopTpl.includes("rwCat=c.name") && shopTpl.includes('class="rw-chip"') && shopTpl.includes(":aria-pressed"), "分类筛选 chips 绑定 rwCat（全部 / 各分类），带 aria-pressed");
ok(shopTpl.includes("@click=\"rwToggleSort\"") && shopTpl.includes("rwSortLabel"), "排序 chip 绑定 rwToggleSort，文案走 rwSortLabel");
ok(shopTpl.includes("pointTotals.balance") && shopTpl.includes("pointTotals.todayEarned") && shopTpl.includes("pointTotals.earned") && shopTpl.includes("pointTotals.spent") && shopTpl.includes("rwSpendCount"), "余额条 / 摘要数字全部绑定真实 pointTotals（另加 rwSpendCount 次数）");
ok(shopTpl.includes("nextReward") && shopTpl.includes("rwNextGap") && shopTpl.includes("rwNextPct") && shopTpl.includes('role="progressbar"'), "下一奖励：名称 / 还差分 / 进度条（rwNextGap / rwNextPct）");
ok(shopTpl.includes("rwRetiredNames.join('、')") && shopTpl.includes("shopRetired.length"), "已删默认奖励提示走 rwRetiredNames");
/* 交互逐一保留 */
[["恢复默认", "restoreDefaultItems"], ["补算历史积分", "rebuildPoints(false)"], ["新增奖励", "openAddItem"], ["添加", "addShopItem"], ["取消", "cancelEdit"],
 ["保存", "saveEditItem"], ["编辑", "startEditItem(it)"], ["删除", "removeShopItem(it)"], ["立即兑换", "doRedeem(it)"], ["撤销", "revokeRedeem(l)"]].forEach(([name, needle]) => {
  ok(shopTpl.includes(needle), "奖励 B 保留交互：" + name + " → " + needle);
});
ok(shopTpl.includes('v-if="isAddingItem"') && shopTpl.includes('class="rw-editcard"') && shopTpl.includes("shopEditingId===it.id"), "新增 / 编辑态保留（isAddingItem 编辑卡 + 行内 editing 态）");
ok(shopTpl.includes('v-model="ef.emoji"') && shopTpl.includes('v-model="ef.name"') && shopTpl.includes('v-model.number="ef.cost"') && shopTpl.includes('v-model="ef.desc"') && shopTpl.includes('v-for="c in shopCats"'), "编辑表单字段齐全（emoji / name / cost / cat / desc）");
ok(shopTpl.includes(":disabled=\"!it.affordable\"") && shopTpl.includes("差 ' + (it.cost - pointTotals.balance) + ' 分'"), "积分不足卡片：按钮禁用并显示还差多少分");
ok(shopTpl.includes("feedList") && shopTpl.includes("rwFeed") && shopTpl.includes("rwFeedOpen") && shopTpl.includes("pointLogs.length") && shopTpl.includes("formatPointTime(l.at)") && shopTpl.includes("l.kind==='spend'"), "积分流水保留：rwFeed 折叠 / feedList / 总条数 / 时间格式化 / 兑换行");
ok(shopSrc.includes("rwFeed()") && /rwFeed\(\)\s*\{\s*const list = this\.feedList[\s\S]*?this\.rwFeedOpen \? list : list\.slice\(0, 10\)/.test(shopSrc), "rwFeed：默认最近 10 条，rwFeedOpen 展开完整 feedList");
ok(appSrc.includes("this.lastDbBackup = new Date().toISOString()") && appSrc.includes("const newest = this.backups[0]") && appSrc.includes("const when = this.fmtStamp(backup.mtime)"), "备份时间：backupDbNow 不再把 {file,removed,integrity} 对象塞进 lastDbBackup；loadBackups 用最新备份 mtime 回填；恢复确认用 fmtStamp 本地时间");
ok(shopTpl.includes("rw-empty") && shopTpl.includes("查看全部奖励") && shopTpl.includes("还没有积分记录"), "空态：分类无奖励（可回全部）+ 流水为空");
ok(shopTpl.includes("rulesOpen") && shopTpl.includes("rwRulesBrief") && shopTpl.includes("rwRuleGroups") && shopTpl.includes("pointRules.length"), "规则折叠：收起速览 rwRulesBrief / 展开分组 rwRuleGroups（20 条）");
ok(shopTpl.includes("只奖不罚：加分自动判定、不重复发放；在商城兑换奖励会扣除对应积分。"), "积分规则说明文案保留");
/* —— 设置 C 模板结构 —— */
ok(tailTpl.includes('class="settings-page ops-page"') && tailTpl.includes('class="ops-top"') && tailTpl.includes("ops-kick"), "设置页根 section 追加 .ops-page（兼容旧 .settings-page 钩子），页头 ops-top");
ok(tailTpl.includes("SETTINGS · OPS TERMINAL") && tailTpl.includes("dbFileName") && tailTpl.includes("dbVersion"), "页头 kicker：SETTINGS · OPS TERMINAL · db/文件名 · schema vN");
ok(tailTpl.includes('class="ops-grid"') && (tailTpl.match(/class="ops-card ops-c4"/g) || []).length === 3, "12 栏网格 + 3 张 4 列窄卡（外观 / 复盘评分 / 收支分类）");
ok(tailTpl.includes('class="ops-card ops-c12 ops-cmd"') && tailTpl.includes("› SYNC · OBSIDIAN") && tailTpl.includes("› BACKUP · MIGRATE"), "两条命令行：Obsidian 同步 / 备份与迁移");
ok(tailTpl.includes('class="ops-card ops-c12 ops-db"') && tailTpl.includes('class="ops-dbgrid"') && tailTpl.includes('class="ops-dbmain"') && tailTpl.includes('class="ops-dbside"'), "数据库主区：ops-dbgrid 7+5（集合统计表 + 备份时间线）");
ok(tailTpl.includes("dbOverview.left") && tailTpl.includes("dbOverview.right") && tailTpl.includes("dbOverview.topCount") && tailTpl.includes("dbOverview.restCount") && tailTpl.includes("dbOverview.restAlive"), "集合统计表两列各 7 行 + 其余集合汇总（dbOverview）");
ok(tailTpl.includes('class="ops-dbt"') && tailTpl.includes('class="ops-bkl"') && tailTpl.includes("fmtStamp(b.mtime)") && tailTpl.includes("restoreFromBackup(b)") && tailTpl.includes("b.integrity === 'ok'"), "备份列表：时间走 fmtStamp、恢复按钮绑定 restoreFromBackup、完整性异常禁用");
ok(tailTpl.includes("dbOverview.totalAlive.toLocaleString()") && tailTpl.includes("dbOverview.totalDeleted") && tailTpl.includes("dbOverview.count"), "页头摘要与状态 chips 走 dbOverview 聚合（集合数 / 行 / 已删）");
ok(tailTpl.includes("dbDiagnosis.errors.length") && tailTpl.includes("dbDiagnosis.warnings.length") && tailTpl.includes("dbDiagnosisAt") && tailTpl.includes('v-for="(w,i) in dbDiagnosis.warnings"'), "诊断：计数 + 时刻 + 明细列表（errors / warnings）");
ok(tailTpl.includes('v-if="dbMode !== \'db\'" class="ops-degrade"') && tailTpl.includes("启动生活系统.bat"), "localStorage 降级态保留提示（ops-degrade）");
/* 设置交互逐一保留 */
[["外观日间", "setTheme('light')"], ["外观午夜", "setTheme('dark')"], ["外观石墨", "setTheme('graphite')"], ["周维度删除", "removeDim(i)"], ["周维度添加", "addDim"], ["权重保存", "saveWeights"],
 ["支出分类删除", "removeCat(i)"], ["支出分类添加", "addCat"], ["收入分类删除", "removeInCat(i)"], ["收入分类添加", "addInCat"],
 ["Obsidian 目录", 'v-model="obsDir"'], ["Obsidian 保存", "saveObsDir"], ["导出备份", "doExport"], ["导入备份", "onImportFile"], ["旧版迁移", "doMigrate"],
 ["刷新状态", "loadDbStats"], ["运行诊断", "runDbDiagnosis"], ["备份 SQLite", "backupDbNow"], ["清理已删", "purgeDb"], ["刷新备份列表", "loadBackups"]].forEach(([name, needle]) => {
  ok(tailTpl.includes(needle), "设置 C 保留交互：" + name + " → " + needle);
});
ok(tailTpl.includes("settings.weekDims") && tailTpl.includes("settings.outCats") && tailTpl.includes("settings.inCats") && tailTpl.includes("settings.weights.week") && tailTpl.includes("settings.weights.goal") && tailTpl.includes("settings.weights.habit"), "评分维度 / 收支分类 / 权重输入全部绑定 settings");
ok(tailTpl.includes("opsWeightSum") && tailTpl.includes("opsMonthScore") && tailTpl.includes("= {{ opsMonthScore }} 月评分"), "权重和提示（opsWeightSum）+ 实时月评分预览（opsMonthScore）");
ok(tailTpl.includes("storageHint") && tailTpl.includes("lastDbBackup ? fmtStamp(lastDbBackup)") && tailTpl.includes("最近 SQLite 备份：{{ fmtStamp(lastDbBackup) }}"), "存储提示与最近备份时刻（fmtStamp 本地时区）");
/* —— app.js 新增成员 —— */
[["dbOverview()", "dbOverview 聚合"], ["opsWeightSum()", "opsWeightSum 权重和"], ["opsMonthScore()", "opsMonthScore 月评分预览"], ["dbFileName()", "dbFileName 文件名"], ["fmtStamp(v)", "fmtStamp 时间戳→本地 MM-DD HH:MM"]].forEach(([needle, name]) => {
  ok(appSrc.includes(needle), "app.js 定义：" + name);
});
ok(appSrc.includes("this.dbVersion = d.stats.version || null") && appSrc.includes("this.dbDiagnosisAt = this.fmtStamp(new Date().toISOString()).slice(6)"), "loadDbStats 记录 dbVersion / dbLoadedAt，runDbDiagnosis 记录 dbDiagnosisAt");
ok(/dbOverview\(\)\s*\{[\s\S]*?rows\.sort\(\(a, b\) => \(b\.alive - a\.alive\)[\s\S]*?top = rows\.slice\(0, 14\)[\s\S]*?left: top\.slice\(0, 7\), right: top\.slice\(7, 14\)/.test(appSrc), "dbOverview 按存活数降序取前 14 并切左右各 7 行");
/* —— 商城 mixin 新增 rw* computed —— */
[["rwSpendCount()", "rwSpendCount 兑换次数"], ["rwNextGap()", "rwNextGap 还差分"], ["rwNextPct()", "rwNextPct 进度"], ["rwRetiredNames()", "rwRetiredNames 已删默认名"], ["rwCats()", "rwCats 分类计数"], ["rwGrid()", "rwGrid 筛选排序后的货架"], ["rwSortLabel()", "rwSortLabel 排序文案"], ["rwRulesBrief()", "rwRulesBrief 规则速览"], ["rwRuleGroups()", "rwRuleGroups 规则分组"]].forEach(([needle, name]) => {
  ok(shopSrc.includes(needle), "app-shop.mixin.js 定义：" + name);
});
ok(shopSrc.includes('rwToggleSort() { this.rwSort = this.rwSort === "desc" ? "asc" : "desc"; }'), "rwToggleSort 切换升降序");
const ruleNames = [...shopSrc.matchAll(/\{ ico: "[^"]+", name: "([^"]+)"/g)].map((m) => m[1]);
const gStart = shopSrc.indexOf("rwRuleGroups() {");
const gEnd = shopSrc.indexOf("methods: {", gStart);
const grpSeg = shopSrc.slice(gStart, gEnd > gStart ? gEnd : undefined);
const missingInGroups = ruleNames.filter((n) => !grpSeg.includes('"' + n + '"'));
ok(ruleNames.length === 20 && missingInGroups.length === 0, "rwRuleGroups 按 name 覆盖 pointRules 全部 20 条（一条都不丢）", { total: ruleNames.length, missing: missingInGroups });
ok(shopSrc.includes("rwRulesBrief") && shopSrc.includes("p.checkin") && shopSrc.includes("p.taskDone") && shopSrc.includes("p.taskWeek") && shopSrc.includes("p.streak[100]") && shopSrc.includes("p.monthScore[9]") && shopSrc.includes("p.healthCheckupOnTime"), "rwRulesBrief 分值全部取 RULES.POINTS（不写死数字）");

/* ---- 18. PWA：manifest 字段 / 颜色对齐 tokens.css / 图标 IHDR 像素 / 零缓存 pass-through SW ---- */
/* 颜色期望值直接从 tokens.css 读，避免把 hex 写死在测试里（亮 :root / 暗 [data-theme="dark"]） */
const pwaRootBlock = (tokensCss.match(/^:root\s*\{([\s\S]*?)\n\}/m) || [])[1] || "";
const pwaToken = (block, name) => {
  const m = block.match(new RegExp("^\\s*" + name + "\\s*:\\s*([^;]+);", "m"));
  return m ? m[1].trim().toLowerCase() : "";
};
const pwaLightBg = pwaToken(pwaRootBlock, "--bg-0");
const pwaLightAccent = pwaToken(pwaRootBlock, "--accent");
const pwaDarkAccent = pwaToken(darkBlock, "--accent");

const manifestPath = path.join(ROOT, "manifest.webmanifest");
ok(fs.existsSync(manifestPath), "manifest.webmanifest 存在于项目根");
let manifest = null;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  ok(true, "manifest.webmanifest 是合法 JSON");
} catch (e) {
  ok(false, "manifest.webmanifest 是合法 JSON", e && e.message);
}
if (manifest) {
  ok(typeof manifest.name === "string" && manifest.name.includes("生活系统"), "manifest.name 为「生活系统」", manifest.name);
  ok(typeof manifest.short_name === "string" && manifest.short_name.length > 0, "manifest.short_name 非空", manifest.short_name);
  ok(manifest.display === "standalone", "manifest.display = standalone", manifest.display);
  ok(manifest.start_url === "/", "manifest.start_url = /", manifest.start_url);
  ok(manifest.scope === "/", "manifest.scope = /", manifest.scope);
  ok(manifest.id === "/", "manifest.id = /", manifest.id);
  ok(manifest.lang === "zh-CN", "manifest.lang = zh-CN", manifest.lang);
  ok(/^#[0-9a-f]{6}$/i.test(manifest.background_color || ""), "manifest.background_color 为 6 位 hex", manifest.background_color);
  ok(/^#[0-9a-f]{6}$/i.test(manifest.theme_color || ""), "manifest.theme_color 为 6 位 hex", manifest.theme_color);
  ok((manifest.background_color || "").toLowerCase() === pwaLightBg, "manifest.background_color 对齐 tokens.css 亮色 --bg-0", { manifest: manifest.background_color, token: pwaLightBg });
  ok((manifest.theme_color || "").toLowerCase() === pwaLightAccent, "manifest.theme_color 对齐 tokens.css 亮色 --accent（manifest 单 theme_color 取亮色默认）", { manifest: manifest.theme_color, token: pwaLightAccent });

  /* 图标：声明、落盘、读 PNG IHDR 宽高字节验证真实像素，不依赖外部库 */
  const pngSize = (file) => {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString("ascii", 12, 16) !== "IHDR") return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  };
  [["192x192", "assets/icon-192.png"], ["512x512", "assets/icon-512.png"]].forEach(([size, src]) => {
    const icon = (manifest.icons || []).find((i) => i.src === src && i.sizes === size);
    ok(!!icon, "manifest.icons 声明 " + size + " → " + src);
    if (icon) {
      ok(icon.type === "image/png", "图标 type=image/png：" + src, icon.type);
      ok(icon.purpose === "any", "图标 purpose=any：" + src, icon.purpose);
    }
    const abs = path.join(ROOT, src);
    ok(fs.existsSync(abs), "manifest 图标文件真实存在：" + src);
    if (fs.existsSync(abs)) {
      const dim = pngSize(abs);
      const [w, h] = size.split("x").map(Number);
      ok(!!dim && dim.width === w && dim.height === h, "PNG 实际像素为 " + size + "（IHDR 宽高字节校验）", dim);
    }
  });
}

/* index.html：manifest 链接 + theme-color（亮/暗 media 分别对齐 tokens）+ apple-touch-icon */
ok(/<link[^>]*rel="manifest"[^>]*href="manifest\.webmanifest"[^>]*>|<link[^>]*href="manifest\.webmanifest"[^>]*rel="manifest"[^>]*>/.test(indexHtml), "index.html 含 <link rel=\"manifest\" href=\"manifest.webmanifest\">");
const themeMetas = [...indexHtml.matchAll(/<meta[^>]*name="theme-color"[^>]*>/g)].map((m) => m[0]);
ok(themeMetas.length >= 1, "index.html 含 name=\"theme-color\" 的 meta", themeMetas.length);
const metaAttr = (tag, name) => (tag.match(new RegExp(name + '="([^"]*)"')) || [])[1] || "";
const lightThemeMeta = themeMetas.find((t) => /prefers-color-scheme:\s*light/.test(metaAttr(t, "media")));
const darkThemeMeta = themeMetas.find((t) => /prefers-color-scheme:\s*dark/.test(metaAttr(t, "media")));
ok(!!lightThemeMeta && metaAttr(lightThemeMeta, "content").toLowerCase() === pwaLightAccent, "亮色 theme-color meta 对齐 tokens.css 亮色 --accent", lightThemeMeta);
ok(!!darkThemeMeta && metaAttr(darkThemeMeta, "content").toLowerCase() === pwaDarkAccent, "暗色 theme-color meta 对齐 tokens.css 暗色 --accent", darkThemeMeta);
ok(indexHtml.includes('rel="apple-touch-icon"') && indexHtml.includes('href="assets/icon-192.png"'), "index.html 含 apple-touch-icon（复用 192 图标）");
ok(/MutationObserver/.test(indexHtml) && /data-theme/.test(indexHtml), "theme-color 内联脚本跟随 html[data-theme] 手动换肤（media meta 作初始兜底）");

/* sw.js：零缓存 pass-through；index.html 内联注册且有协议/特性守卫与静默 catch */
const swPath = path.join(ROOT, "sw.js");
ok(fs.existsSync(swPath), "sw.js 存在（零缓存 pass-through Service Worker）");
if (fs.existsSync(swPath)) {
  const swSrc = fs.readFileSync(swPath, "utf8");
  ok(!/caches\.open/.test(swSrc) && !/respondWith/.test(swSrc), "sw.js 零缓存：不含 caches.open / respondWith（请求走浏览器默认网络路径）");
  ok(/skipWaiting\s*\(/.test(swSrc) && /clients\.claim\s*\(/.test(swSrc), "sw.js install 调 skipWaiting、activate 调 clients.claim");
}
ok(/serviceWorker\.register\(\s*["']sw\.js["']/.test(indexHtml), "index.html 内联注册 sw.js（navigator.serviceWorker.register）");
ok(/location\.protocol/.test(indexHtml) && /["']serviceWorker["']\s+in\s+navigator/.test(indexHtml), "SW 注册有 http/https 协议与 serviceWorker 特性守卫");
ok(/register\(\s*["']sw\.js["']\s*\)[\s\S]{0,120}\.catch\(/.test(indexHtml), "SW 注册失败静默 catch，不影响应用");

/* ---- 10b. 方案 B「图标轨道 · 宽幅」+ 习惯子任务（2026-12-26）：防止回归 ---- */
const planBCssPath = path.join(ROOT, "css/15-plan-b.css");
ok(fs.existsSync(planBCssPath), "css/15-plan-b.css 存在（方案 B 壳层与行动中心样式层）");
if (fs.existsSync(planBCssPath)) {
  const planB = fs.readFileSync(planBCssPath, "utf8");
  const noCmt = planB.replace(/\/\*[\s\S]*?\*\//g, "");
  ok(!/^\s*(\:root|\[data-theme="dark"\])\s*\{/m.test(noCmt), "15-plan-b.css 不写 :root / [data-theme] token 块（token 只在 tokens.css）");
  ok(!/#[0-9a-fA-F]{3,8}\b/.test(noCmt), "15-plan-b.css 不写死 hex 颜色（只用 tokens 变量 / color-mix）");
  const bOpen = (noCmt.match(/\{/g) || []).length, bClose = (noCmt.match(/\}/g) || []).length;
  ok(bOpen === bClose, "15-plan-b.css 花括号配对", bOpen + "/" + bClose);
  /* 2026-12-27 方案 B：侧栏轨道从 62px 调回 80px（88px 的 −9%）；唯一允许 <13px 字号的位置是侧栏轨道里的保存状态 */
  const smallBlocks = [...noCmt.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => [...m[2].matchAll(/font-size\s*:\s*([\d.]+)px/g)].some((x) => parseFloat(x[1]) < 13));
  const smallOutsideSidebar = smallBlocks.filter((m) => !/\.sidebar/.test(m[1]));
  ok(smallOutsideSidebar.length === 0, "15-plan-b.css：<13px 字号只允许出现在侧栏图标轨道（其余仍 ≥13px）", smallOutsideSidebar.map((m) => m[1].trim().slice(0, 44)));
  const smallVals = [...noCmt.matchAll(/font-size\s*:\s*([\d.]+)px/g)].map((m) => parseFloat(m[1])).filter((n) => n < 13);
  ok(smallVals.length > 0 && smallVals.every((n) => n >= 12.5), "侧栏轨道字号下限 12.5px（导航回到 13px / 保存状态 12.5px）", smallVals);
  ok(/@media\s*\(min-width:\s*921px\)\s*\{[\s\S]{0,400}\.sidebar\s*\{[\s\S]{0,160}width:\s*80px/.test(noCmt), "桌面（≥921px）侧栏为 80px 图标轨道（88px 的 −9%，2026-12-27 从 62px 调回）");
  ok(/\.sidebar\s+\.sb-item\s*\{[\s\S]{0,360}gap:\s*4px[\s\S]{0,120}padding:\s*6px 1px 5px[\s\S]{0,80}font-size:\s*13px/.test(noCmt), "导航项：文字 13px、单项约 64×50");
  ok(/\.sidebar\s+\.sb-item\s+\.sb-ico\s+\.ui-icon\s*\{[\s\S]{0,80}width:\s*20px[\s\S]{0,40}height:\s*20px/.test(noCmt), "导航图标 20px");
  ok(/\.sidebar\s+\.sb-mark\s*\{[\s\S]{0,80}width:\s*34px[\s\S]{0,60}height:\s*34px/.test(noCmt), "品牌标 .sb-mark 34×34");
  ok(/\.sidebar\s+\.sb-theme,\s*\.sidebar\s+\.sb-backup\s*\{[\s\S]{0,120}width:\s*34px[\s\S]{0,60}height:\s*34px/.test(noCmt), "底部主题 / 备份按钮 34×34");
  ok(/\.main\s*\{[\s\S]{0,80}margin-left:\s*80px/.test(noCmt), "主区让位 80px 轨道（margin-left: 80px）");
  ok(/\.layout\.page-action-center\s+\.ac-deck-col-left\s*\{[\s\S]{0,160}gap:\s*10px/.test(noCmt) && /\.ac-deck-col-left\s+\.ac-habits-dock\s*\{[\s\S]{0,120}flex:\s*0 0 auto/.test(noCmt), "左栏上下分卡：习惯卡 auto 高不拉伸，任务卡占满余高");
  ok(/\.action-center-page\s+\.ac-habit-chip\s*\{[\s\S]{0,320}height:\s*36px/.test(noCmt) && /\.action-center-page\s+\.ac-habit-detail\s*\{[\s\S]{0,200}dashed/.test(noCmt), "习惯胶囊 36px 高 + 详情面板虚线框样式就位");
  ok(/\.layout\.page-action-center\s*\{[\s\S]{0,300}100vh[\s\S]{0,160}overflow:\s*hidden/.test(noCmt), "行动中心页锁 100vh + overflow:hidden（一屏固定）");
  ok(/\.action-list\s*\{[\s\S]{0,200}overflow-y:\s*auto/.test(noCmt), "今日任务列表保留内部滚动兜底（数据多时）");
  ok(/\.ac-cal-grid\s*\{[\s\S]{0,260}repeat\(var\(--cal-weeks,\s*6\),\s*minmax\(0,\s*1fr\)\)/.test(noCmt), "日历网格按当月实际周数等分高度（--cal-weeks，默认 6）");
  ok(/\.ac-hsub-check\b/.test(noCmt) && /\.ac-hsub-input\b/.test(noCmt) && /\.kb-subtasks\b/.test(fs.readFileSync(path.join(ROOT, "css/06-action-center.css"), "utf8")), "习惯子任务勾选、内联输入（15 层）与看板进度（复用 06 的 .kb-subtasks）样式就位");
  ok(/\.action-center-page\s+\.type-badge\s*\{[\s\S]{0,120}font-size:\s*13px/.test(noCmt), "行动中心「习惯/任务」类型徽标字号 ≥ 13px");
}
const link15 = indexHtml.indexOf('href="css/15-plan-b.css"'), link14 = indexHtml.indexOf('href="css/14-settings-ops.css"'), linkWea = indexHtml.indexOf('href="css/wealth.css"');
ok(link15 > link14 && link15 < linkWea, "index.html 在 14-settings-ops 之后、wealth.css 之前挂 15-plan-b.css", [link14, link15, linkWea]);
ok(headTpl.includes(`:class="{'page-action-center': page==='action-center'}"`), "head.js 根节点按 page 挂 page-action-center 类");
ok(headTpl.includes('class="sb-backup-text"') && headTpl.includes(':title="it.name"'), "head.js 轨道：导航项带 title、备份按钮文字可隐藏");
ok(acTpl.includes('class="ac-habit-detail"') && acTpl.includes('class="ac-habit-sub"'), "行动中心习惯详情面板：.ac-habit-detail 包住 .ac-habit-sub 子任务区");
ok(acTpl.includes('v-model="habitSubtaskDraft"') && acTpl.includes('@keydown.enter.prevent="addHabitSubtask(h)"') && acTpl.includes('@click="toggleHabitSubtask(h, it.id)"'), "习惯子任务：内联输入（回车保存）+ 勾选走 toggleHabitSubtask");
ok(acTpl.includes('removeHabitSubtask(h, it.id)') && acTpl.includes('renameHabitSubtask(h, it.id, $event)'), "习惯子任务：改名 / 删除绑定齐全");
ok(acTpl.includes('class="kb-subtasks kb-habit-subtasks"') && acTpl.includes('habitChecklistPct(h)'), "看板习惯卡显示子任务进度条");
ok(iGoalStack > acTpl.indexOf('class="ac-deck-col-right"') && iGoalStack < iBoardView, "年度目标（.ac-goal-stack）已移入右栏且仍在列表视图内（看板之前）");
ok(acTpl.includes('data-habit-id="h.id"') && (acTpl.match(/data-habit-id="h\.id"/g) || []).length === 2, "列表习惯行 + 看板习惯卡各带 data-habit-id");

/* ---- 10c. 年度目标：标题去 2026 + 年份切换可提前编辑明年 + 每年最多 10 个 + 改内容（2026-12-27） ---- */
ok(acTpl.includes('<span class="ac-block-title">年度目标</span>') && !acTpl.includes("{{ yYM }} 年度目标"), "年度目标卡标题为「年度目标」，不再带当前年份");
ok(acTpl.includes('class="yg-year-bar"') && acTpl.includes("shiftGoalYear(-1)") && acTpl.includes("shiftGoalYear(1)") && acTpl.includes("setGoalYear(thisYear)"), "年度目标卡有年份切换条（上一年 / 下一年 / 回到今年）");
ok(acTpl.includes("editYearGoal(g.id)") && acTpl.includes('class="goal-edit"'), "年度目标行有修改内容按钮（editYearGoal）");
ok(acTpl.includes("ygYM + ' 年想完成的大事…'") && acTpl.includes("还没有 {{ ygYM }} 年的年度目标"), "空态与输入提示跟随所选年份");
const rulesSrc = fs.readFileSync(path.join(ROOT, "js/core/rules-config.js"), "utf8");
const lifeMixinSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-life.mixin.js"), "utf8");
ok(/MAX_YEAR_GOALS:\s*10\b/.test(rulesSrc), "年度目标上限 MAX_YEAR_GOALS = 10");
ok(lifeMixinSrc.includes("ygYM: String(new Date().getFullYear())") && lifeMixinSrc.includes("String(g.yr) === this.ygYM"), "年度目标按独立年份 ygYM 过滤（不跟年度热力图 yYM 共用）");
ok(/canAddYear\(\)\s*\{\s*return this\.yearGoalsOfYear\.length < this\.MAX_YEAR_GOALS;\s*\}/.test(lifeMixinSrc), "canAddYear 按所选年份在列目标数判断（每年 10 个、归档不占名额）");
ok(/editYearGoal\(id\)\s*\{[\s\S]{0,300}?askPrompt\(/.test(lifeMixinSrc), "editYearGoal 走统一文本弹层修改目标内容");
ok(lifeMixinSrc.includes("yr: +this.ygYM"), "添加年度目标写入所选年份 yr");

/* ---- 10d. 方案 A 上下分卡·习惯胶囊条 + 侧栏 −30%（2026-12-27）：JS 状态与计数 ---- */
ok(appSrc.includes('habitDockOpen: ""') && appSrc.includes("toggleHabitDock(h) {"), "app.js：习惯详情展开状态 habitDockOpen + toggleHabitDock（同一时间只开一个）");
ok(/toggleHabitDock\(h\)\s*\{[\s\S]{0,420}this\.habitDockOpen = "";[\s\S]{0,120}cancelHabitSubtask\(\)/.test(appSrc), "再点同一个习惯 = 收起详情并清掉子任务输入框");
ok(lifeMixinSrc.includes("deckHabitProgress()") && lifeMixinSrc.includes("deckTaskProgress()"), "两张卡各自计数：deckHabitProgress（今日应做习惯）/ deckTaskProgress（今日任务）");
ok(/deckTodayProgress\(\)\s*\{[\s\S]{0,260}this\.deckHabitProgress/.test(lifeMixinSrc), "总进度 deckTodayProgress 复用 deckHabitProgress，口径不分叉");
ok(/archiveHabit\(id\)[\s\S]{0,900}this\.habitDockOpen === id/.test(lifeMixinSrc), "归档正在展开详情的习惯时收起详情面板");

/* ---- 10e. 复盘：旧生活趣事卡下线 + 周复盘第 4 项「趣事」（2026-12-26） ---- */
ok(!/fun-card|centerFunList|funScope|reviewEditingId|funEvents/.test(TPL.review), "复盘模板不再含独立生活趣事卡（fun-card / centerFunList / reviewEditingId / funEvents）");
ok(!/fun-card|funList|addFun|removeFun|focusFun/.test(TPL.today), "今日页模板不再含旧生活趣事卡与入口");
ok(TPL.review.includes('id="rv-j-fun"') && TPL.review.includes('v-model="weekDraft.fun"'), "本周复盘 JOURNAL 第 4 项趣事：rv-j-fun + weekDraft.fun");
ok(TPL.review.includes("04 · 趣事 FUN MOMENTS"), "趣事标签编号为 04 · 趣事");
ok(TPL.review.includes('id="rv-j-hl"') && TPL.review.includes('id="rv-j-sc"') && TPL.review.includes('id="rv-j-np"'), "原有三段（亮点 / 不足 / 下周 3 件事）保留");
ok(TPL.review.indexOf('id="rv-j-np"') > 0 && TPL.review.indexOf('id="rv-j-fun"') > TPL.review.indexOf('id="rv-j-np"'), "趣事排在 03 下周 3 件事之后（第 4 项）");

/* ---- 10f. 复盘周复盘三段改为「三格清单」方案 A（2026-12-29）：每段固定 3 个单行格，最多 3 条 ---- */
ok((TPL.review.match(/class="rv-j-slots"/g) || []).length === 3, "亮点 / 不足 / 下周计划各有一个 rv-j-slots 三格容器");
ok(TPL.review.includes('id="rv-j-hl"') && TPL.review.includes('id="rv-j-sc"') && TPL.review.includes('id="rv-j-np"') &&
   TPL.review.includes("weekDraft.slots.highlights") && TPL.review.includes("weekDraft.slots.shortcomings") && TPL.review.includes("weekDraft.slots.nextPlan"),
   "三段槽位分别绑定 weekDraft.slots 的 highlights / shortcomings / nextPlan");
ok(TPL.review.includes("已写 <b>{{ reviewSlotCounts.highlights }}</b> / 3 条") &&
   TPL.review.includes("已写 <b>{{ reviewSlotCounts.shortcomings }}</b> / 3 条") &&
   TPL.review.includes("已写 <b>{{ reviewSlotCounts.nextPlan }}</b> / 3 条"), "三段各显示「已写 N / 3 条」计数");
ok(TPL.review.includes("setReviewSlot('highlights', i, $event.target.value)") &&
   TPL.review.includes("onReviewSlotKeydown('highlights', i, $event)") &&
   TPL.review.includes("onReviewSlotPaste('highlights', i, $event)"), "槽位输入 / 键盘 / 粘贴事件接上方案 A 方法");
ok(!/<textarea[^>]*v-model="weekDraft\.(highlights|shortcomings|nextPlan)"/.test(TPL.review), "亮点 / 不足 / 下周计划不再用整段 textarea（趣事保留 textarea）");
{
  const rvCss = fs.readFileSync(path.join(ROOT, "css/09-review-rubric.css"), "utf8");
  ok(rvCss.includes(".review-page .rv-j-slot") && rvCss.includes(".review-page .rv-j-slot.is-filled .rv-j-slot-no") &&
     rvCss.includes(".review-page .rv-j-count"), "09-review-rubric.css 包含三格清单样式（槽位框 / 已填编号 / 计数）");
}
{
  const baseCss = fs.readFileSync(path.join(ROOT, "css/01-base.css"), "utf8");
  const layoutCss = fs.readFileSync(path.join(ROOT, "css/02-layout.css"), "utf8");
  ok(!/\.fun-card|\.fun-quick-form|\.fun-edit-form|\.tl-node|\.tl-date-pill|\.tl-del|\.tl-text/.test(baseCss + layoutCss), "css 中旧生活趣事样式（.fun-* / .tl-*）已清理");
  const cssAll = fs.readdirSync(path.join(ROOT, "css")).filter((f) => f.endsWith(".css")).map((f) => fs.readFileSync(path.join(ROOT, "css", f), "utf8")).join("\n");
  ok(!/\.fun-card\b|\.fun-quick-form\b|\.fun-edit-form\b/.test(cssAll), "全部 css 不再引用旧趣事卡选择器");
}

/* ---- 10g. 训练热力图从健康页迁到数据分析页（2026-12-29） ---- */
{
  const healthMixinSrc = fs.readFileSync(path.join(ROOT, "js/ui/app-health.mixin.js"), "utf8");
  const dashCss = fs.readFileSync(path.join(ROOT, "css/12-data-bento.css"), "utf8");
  const healthCss = fs.readFileSync(path.join(ROOT, "css/05-health.css"), "utf8");
  ok(!TPL.health.includes("h-heat") && !TPL.health.includes("hHeat"), "健康页模板不再渲染训练热力图（hHeat / h-heat 已移除）");
  ok(!/hHeat\s*\(/.test(healthMixinSrc) && !/hToday\s*\(/.test(healthMixinSrc), "健康页 mixin 移除 hHeat / hToday computed");
  ok(TPL.dashboard.includes("bentoWorkoutHeat") && TPL.dashboard.includes("bt-heat-grid") && TPL.dashboard.includes("年度训练"), "数据分析页模板新增年度训练热力图卡片（bentoWorkoutHeat）");
  ok(dashMixinSrc.includes("bentoWorkoutHeat()") && dashMixinSrc.includes("HD.heatmap(this.workouts"), "仪表盘 mixin 用 Health.heatmap 生成近一年训练热力图");
  ok(dashMixinSrc.includes('"domain.health"'), "仪表盘 mixin 依赖登记 domain.health");
  ok(dashCss.includes(".dashboard-page .bt-heat-grid") && dashCss.includes(".dashboard-page .bt-heat-cell.lv3"), "12-data-bento.css 包含训练热力图样式 .bt-heat-*");
  ok(!healthCss.includes(".h-heat-grid") && !healthCss.includes(".h-heat-cell"), "05-health.css 不再保留旧 .h-heat-* 样式");
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);

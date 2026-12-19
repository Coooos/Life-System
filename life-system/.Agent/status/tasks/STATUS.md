# tasks · 当前状态

> 上次更新：2026-12-19

## 正在做
- 任务：行动中心统一工作台（三视图 + 日历节假日/倒数日 + 看板习惯彩色卡片 + 顶部改版 v5：左区三卡并排「本周训练 / 月评分 / 习惯打卡率」+ 204 宽小月历（点格子选日期，底部 `.mc-foot` 细条 ‹ / 今天·回到今天 / › 逐日切换），右列 = 倒数日卡 + 236 宽三格「列表/看板/日历」切换卡；习惯打卡率照仪表盘 `dk-habit` 口径（`dash.habits.rate` + 5px 细进度条 + 打卡 a/b 格 · n 个习惯），跟随锚点月；v4 加的「目标完成率」卡按用户要求已去掉（仪表盘那张 KPI 保留）；1516 时三卡各 243×187、顶栏 187 高，≤1180 折 2 列 + 打卡率通栏，921–1024 收紧内边距防折字；列表视图任务与习惯合并成一张「今日行动」卡（蓝 / 青绿卡片区分），目标折叠区只留列表视图、排在它下方，看板不显示目标）｜ 状态：已通过 21 套件全量测试（template 138）与实机验收（verify-v5：28 项全过——1516 三卡 243×187、无目标完成率残留、与仪表盘数值一致、进度条 = 百分比、切 11 月同步、1180 起通栏、1100/640 无溢出、亮暗可读）｜ 依赖：无

## 下一步
- 等用户实机验收顶部 v5（三卡并排：本周训练 / 月评分 / 习惯打卡率 + 小月历；≤1180 折 2 列 + 打卡率通栏）。
- 若要扩展：清单重命名与归档入口 / 2028 年节假日（等国务院公布后补 `SCHEDULES`）/ 任务卡片标签，都先问用户，不要自己加。

## 已排除
| 方向 | 为什么 |
|---|---|
| 行动中心另开独立「看板」或保留独立「任务」页 | 用户明确要「行动中心就是一套系统，直接切 列表/看板/日历」，旧 `tasks` 页已删除，别再建回来 |
| 分段标签 / tab 切换任务与习惯（曾实现一版） | 用户要的是列表视图里四块直接同屏，不折叠不分页 |
| 日历保留 1/2/4 周 / 周日开头多日视图 | 统一成周一为首列的 42 格月历，不再做多日范围切换 |
| 看板四列 + 「等待」状态 | 用户明确要「精简成三列」，不做 waiting |
| 收集箱单独成列 | 收集箱并入待办列，卡片带「收集箱」徽标 |
| 卡片子任务进度（checklist）/ 标签 / 评论 / 附件 | 用户明确一期不要；要加先走 SOP-8 给 `tasks` 加字段 |

## 坑
- 行动中心看板固定「全部未归档任务」口径：`boardCols = Tasks.boardColumns(tasks, "all", today)`，依赖 `js/domain/tasks.js` 的 `boardSource` 里 `view === "all"` 分支；`inbox` 并入待办列，别再改回按 `taskView` 过滤。
- 三视图共用 `selectedTaskId` 打开同一个 `.ac-drawer.task-detail`；`setTaskMode` 切视图会清空选中。抽屉 CSS 必须保留 `left:auto`，否则会被旧 `.task-detail` 的媒体规则拉回静态流。
- 旧 `.task-workspace` / `.kb-mode` 样式仍留在 `css/style.css`（模板已不引用，`template.test.js` 断言无 `task-workspace`）；新行动中心样式全部 `.ac-*` 前缀追加在文件末尾，暗色用 `[data-theme="dark"]` 覆盖 `--ac-*`。
- 看板拖拽 `moveTaskToStatus` 会重写同列全部任务 `sortOrder`；列表 / 看板都以 `sortOrder` 为准，排序测试要按实际 `sortOrder` 断言。
- 今日任务口径含 `doing`：`Tasks.todayTasks`、`tools/weekly-brief.js` 的 openDue 统一用 `Tasks.isOpenStatus`（todo + doing），别再写死 `status === 'todo'`。
- 今日页 `T.today` 仍是 `.action-section` 任务 / 习惯两段同屏结构（行动中心已改为四张 `.ac-block`），改段标题布局时别把两页混在一起改。
- 浏览器交互回归不落真库：参考 `.shots/ac-workspace/verify.mjs`（只读点击 + 截图，三视图 / 抽屉 / 切月 / 暗色 / 窄屏），需要写操作时先 `vm.saveTasks = () => {}` 再测。
- 行动中心四块列表的 `.ac-row-tools` 桌面 hover / focus-within 才显形，触屏用 `@media (hover:none)` 常显；别给桌面默认 opacity 1，会把行挤乱。
- 日历节假日数据在 `js/domain/holiday.js` 的 `SCHEDULES`（2026 / 2027 官方通知，`tests/holiday.test.js` 守护）；其它年份 `isHoliday/isMakeupWorkday` 恒 false，只判周末、不猜排期。新增年份只补 `SCHEDULES` 与测试，别改模板。`index.html` 必须在 `app.js` 前加载 `holiday.js`，`app.js` 的 `LS.register` 已声明 `domain.holiday` 依赖。
- `calendarDays` 的 `annis` 用 `Anni.occurrenceInYear(a, yy)` 按 42 格覆盖年份换算（农历依赖 `Lunar`，`once` 只落其年份）；`holidayFirst` 只在假期首日显示节假日名，其余假期日只显示「休」；调休上班的周末 `isRestDay=false` 且显示「班」。
- 看板习惯卡片在 `boardHabitsCols`：已打卡进 `done` 列，其余（含今日无需）进 `todo` 列；`tone` 必须按 `activeHabits` 下标算，不能用 `centerHabits` 排序后的下标（否则打卡后卡片颜色会跳）。`boardCols.total` 含习惯用于列头计数，`taskTotal` 才是任务数（「查看全部 N 条」用它）。旧 `.ac-habit-pill` 已删，别再恢复看板底部今日习惯胶囊条。
- 行动中心顶部 `.action-topbar`（2026-12-18 v3）是两列等高 grid `minmax(0,1fr) 236px`：左 `.at-main > .global-timebar` 是**透明无边框排布容器**（padding 0、border 0、align-items stretch、gap 12），里面 = `.gt-cards`（两列等宽：`.gt-card.gt-train` 本周训练 + `.gt-card.gt-score` 月评分）+ `.mini-cal`（204 宽，≤1240px 190）；右 `.at-right`（gap 10）= `.countdown-panel`（flex:1）+ `.ac-view-switch`（236 宽，按钮 min-height 46）。对齐靠三处：`align-items: stretch`、`.action-topbar .global-timebar { flex: 1 }`、`.at-right .countdown-panel { flex: 1 }`。整块实测高 187（原 266），要再调尺寸改 `.mc-day` 高度（现 18px，连同 22px `.mc-foot` 决定小月历与整块高度）并同步右列。日期文字块 `.gt-main` / `.gt-date` / `.gt-info` / `.gt-today` 与 `.action-topbar .global-timebar .btn-sm` 规则已删，别再恢复；逐日切换 / 回到今天改挂 `.mini-cal` 底部 `.mc-foot`（`.mc-step` 26×22 ‹ › → `shiftAnchorDays(±1)`；中间 `.mc-today` 11.5px：今天时「今天」+ `.off` 置灰，非今天「回到今天」→ `goTodayAnchor`；暗色 `.mc-today.off:hover` 必须透明，否则 hover 出灰底）。小月历 `miniCalendarDays` 跟 `anchorYM` 走，点格子 / 切月都直接改全局锚点（`setAnchorDate` / `shiftAnchorMonth`），不要再加第二份月份状态。`.gt-train` 样式照健康页 `.ps-card`、`.gt-score` 照仪表盘 `.dk-score`（数据 `hWeek`/`hTarget`、`dash.score.*` + `scoreText()`，`dashEmpty` 时总分显示 —），换肤段要保持 `.action-topbar .global-timebar` 亮暗都透明（暗色有专门覆盖，且已从暗色容器清单移除）。
- 行动中心顶部 `.gt-cards`（2026-12-19 v5）是 3 列等宽 grid `repeat(3, minmax(0,1fr))`：训练 / 月评分 / `.gt-card.gt-rate`（习惯打卡率）。v4 曾加两张完成率卡（目标完成率 + 习惯打卡率），v5 按用户要求去掉「目标完成率」只留打卡率——**别再恢复目标完成率卡**（模板断言会挡 `目标完成率` / `dash.goals.rate` / `dash.goals.done`；仪表盘页的 KPI 卡不受影响）。`.gt-rate` 与 `.gt-train` 同纸卡皮肤（换肤段选择器已含 `.gt-rate`，暗色同 `.gt-train`），数据直接取 `dash.habits.*`（与仪表盘同源，`dashYM` 随锚点月同步，别另算）。响应式：`@media (max-width:1180px)` 折 `repeat(2, minmax(0,1fr))` 且 `.gt-card.gt-rate { grid-column: 1 / -1 }` 打卡率通栏跨两列（顶栏变高 ~263，小月历与右列跟着拉伸，属预期）；`@media (min-width:921px) and (max-width:1024px)` 收紧 `.gt-card` padding 10/12 + `.gt-k` 12px/gap 4 + `.t-ico` 15px（这段侧栏还在、内容区最窄，不收紧标题会折行；≤920 侧栏收起反而够宽）。阈值别乱动：1181 三列每卡 136 宽仍不折字，1180 起 2 列 + 通栏。`.gt-sub` 语义片段用 `.gt-nw`（nowrap）包住时，**两段之间的空格必须与两个 span 写在同一行**（`</span> <span ...>`；换行会被 Vue 空白压缩吃掉 → 没有换行点 → nowrap 段被 `.gt-card` 的 `overflow:hidden` 裁掉，实测 1281 时「180 分钟 · 平均 RPE 6.7」被切）。模板断言取卡片 index 用 `</span>习惯打卡率</div>` 这类带标签标记（注释 / aria-label 里也有这个词会误导）。
- 列表折叠状态是 `app.js` 的 `acTaskOpen / acGoalOpen / acYearOpen`（目标默认 false、今日行动默认 true，不持久化；`acHabitOpen` 已随任务/习惯合并删除），目标折叠区 `.ac-goal-stack` 只在 `.ac-list-view` 内（看板 / 日历都不显示目标，见下条）；各块标题栏必须是 `.ac-block-toggle` 按钮且带 `aria-expanded`；折叠时正文用 `template v-if` 整块卸掉、工具 `.ac-block-tools` 用 `v-show` 隐藏，标题摘要/计数留在 header。模板断言会校验目标区在列表/看板视图之前、看板旧底部摘要不回归。
- 列表视图只有一张「今日行动」卡 `.ac-block-today`：任务行与习惯行同在 `.ac-rows.ac-cards` 里，靠卡片颜色区分（蓝 = 任务 `--ac-task-ink/--ac-task-soft`，青绿 = 习惯 `--ac-teal/--ac-teal-soft`），别再拆回 `.ac-block-task` / `.ac-block-habit` 两块；卡头用 `.ac-dot` 小圆点做图例，模板断言会挡 `ac-block-habit` / `acHabitOpen` 回归。卡片行样式放在 `.ac-habit-row.rest` 之后（要晚于 `.ac-row` / `.ac-rows > .ac-row:last-child` 才能覆盖掉原来的分隔线列表样式）。
- 目标折叠区 `.ac-goal-stack` 现在只属于列表视图（`app-templates.js` 的 `.ac-list-view` 内、`<section class="ac-block-today">` 之后，没有 `taskMode` 条件）：看板与日历都不显示目标，别再给看板加回去。顶部日期文字块 `.gt-main`（`.gt-date` / `.gt-info` / `.gt-today` / 逐日箭头 + 回到今天）已于 2026-12-18 整块删除，`app.js` 的 `anchorDateText` / `anchorWeekday` 一并删了，日期只靠小月历点选；`shiftAnchorDays` / `goTodayAnchor` 保留并挂到 `.mc-foot`。模板断言会挡 `gt-main` / `gt-date` / `gt-info` / `anchorDateText` 回归，并断言 `.mc-foot` / `shiftAnchorDays(±1)` / `goTodayAnchor` 在顶部。模板断言里取「本月目标 / 年度目标 / 今日任务 / 今日习惯」的 index 要用带标签的具体标记，注释里也有这几个词会误导。

## 验证
| 验什么 | 命令 | 结果 |
|---|---|---|
| 全部套件 | `node tests/run-all.js` | 21 个套件全绿（template 140 / tasks 含 `all` 看板断言 / holiday 含 2026、2027 官方排期断言） |
| 顶部 v5 验收（三卡：训练 / 月评分 / 习惯打卡率 + 小月历 + 底部逐日条；去掉目标完成率） | `node .shots/ac-head/verify-v5.mjs` | 通过（28 项）：1516 三卡各 243×187、顶栏 187、底边同 y=286；正文无「目标完成率」、模板无 `dash.goals.*`；文案「习惯打卡率 80% 打卡 33/41 格 · 3 个习惯」与数据分析页 KPI 一致（仪表盘仍有目标完成率 KPI）、进度条宽 = 80%；切 11 月同步（66% 40/61 格）并回今天复原；1440 / 1240 三列、1181 最窄三列无裁切、1180 起 2 列 + 打卡率通栏跨两列；1100 / 980 / 640 无溢出无裁切；亮暗可读、console 无报错；截图 `.shots/ac-head/ac-v5-list.png` / `ac-v5-list-dark.png` / `ac-v5-1100.png` / `ac-v5-640.png` |
| 顶部 v4 验收（四卡：训练 / 月评分 / 目标完成率 / 习惯打卡率 + 小月历 + 底部逐日条；已过时：v5 去掉目标完成率卡，看 verify-v5.mjs） | `node .shots/ac-head/verify-v4.mjs` | 历史通过（28 项）：1516 四卡各 179×187、顶栏 187、底边同 y=286；文案「目标完成率 100% 已完成 2/2」「习惯打卡率 80% 打卡 33/41 格 · 3 个习惯」与数据分析页 KPI 一致，进度条宽 = 100% / 80%；切 11 月两卡同步（100% 已完成 3/3、66% 40/61 格）并回今天复原；1440/1366/1281 四列、1280 起 2×2；1100 / 640 无溢出无裁切；亮暗可读、console 无报错；截图 `.shots/ac-head/ac-v4-list.png` / `ac-v4-list-dark.png` / `ac-v4-1100.png` / `ac-v4-640.png` |
| 顶部 v3 验收（训练 + 月评分 + 小月历 + 底部逐日条，整块缩 30%；已过时：左区已是三卡，看 verify-v5.mjs） | `node .shots/ac-head/verify-v3.mjs` | 历史通过（1516 / 1100 / 640）：整块顶栏 187 高（原 266，−30%）；训练 370×187 / 月评分 370×187 / 小月历 204×187（`.mc-foot` 186×22）/ 倒数日 236×118 / 切换 236×59；左列三卡底边与右列底边同 y=286；`.gt-main` / `.gt-date` / `.gt-info` 已无、正文不含 2026/12/18；文案「本周训练 3 / 3 次 180 分钟 · 平均 RPE 6.7 本周已达标」「7.1 月评分 / 10 周评分 8.1 目标 7.0 习惯 4.9」；STEP 逐日条：锚点 2026-12-18（按钮「今天」off）→ 后一天 12-19（按钮变「回到今天」）→ 前一天回 12-18 → 后一天再点「回到今天」回 12-18；1100 / 640 无横向溢出；亮暗可读、console 无报错；截图 `.shots/ac-head/ac-v3-list.png` / `ac-v3-list-dark.png` / `ac-v3-step.png` / `ac-v3-1100.png` / `ac-v3-640.png` |
| 日期块居中 + 目标下移验收（已过时：`.gt-date` 已删） | `node .shots/ac-head/verify-v2.mjs` | 历史通过（日期 9px 版本）：`.gt-date` / `.gt-info` / 顶栏按钮均 9px，日期块中心 x=582、纵向中心 232；列表 DOM 顺序 `.ac-block-today` → `.ac-goal-stack`（默认折叠），收合今日行动后目标区紧跟其下；切看板 / 日历无目标；无横向溢出、console 无报错。顶部改版后脚本里 gt-date 字段会取空，看 verify-v3.mjs |
| 今日行动合并卡验收 | `node .shots/ac-head/verify-list.mjs` | 通过（1516，日期 11px 之前的版本）：`.ac-block-today` 存在、`.ac-block-habit` 已无；同卡 3 任务行 + 3 习惯行；任务卡底色 `rgb(233,238,245)` + 蓝色左边条 `rgb(61,90,128)`，习惯卡底色 `rgb(226,241,238)` + 青绿左边条 `rgb(47,143,131)`，圆角 12px；卡头图例两个圆点；亮 / 暗可读、无横向溢出、console 无报错；截图 `.shots/ac-head/ac-list-1516*.png` |
| 行动中心顶部改版验收 | `node .shots/ac-head/verify.mjs` | 历史通过（日期 13px 版本）：无 `.ac-head` / 无摘要文字 / 无 `quick-capture` / 无 `hero-date`；左日期卡与右列同为 266 高（顶 99 底 365），切换卡 280×83 与倒数日卡同宽同右缘；小月历 272×232、42 格、标题「2026年12月」，当前锚点高亮、休息日绿 / 节假日琥珀，点 12-31 日期变 2026/12/31 且「回到今天」可复位；640 竖排；亮/暗可读、无横向溢出、console 无报错；截图 `.shots/ac-head/ac-head-*.png`。当前尺寸看 verify-v2.mjs |
| 列表折叠实机验收 | `node .shots/list-collapsible/verify.mjs` | 历史通过（合并卡之前）：默认顺序 本月目标/2026 年度目标（collapsed=true）/ 今日任务 / 今日习惯（展开）；四块点击标题栏切换折叠/展开、全部折叠后仅剩 4 行摘要；暗色可读，1024/820 无横向溢出，console 无报错；截图 `.shots/list-collapsible/*.png`。任务与习惯合并、目标下移后由 `verify-v2.mjs` 接手 |
| 看板目标前置折叠验收 | `node .shots/board-goals-top/verify.mjs` | 历史通过（已过时）：当时看板默认 本月目标 / 2026 年度目标在 `.kb-board` 上方折叠；2026-12-17 起看板不再显示目标，改为 `verify-v2.mjs` 的 BOARD 段断言 `.ac-goal-stack` / `.ac-block-goal` = 0 |
| 看板习惯卡片实机验收 | `node .shots/board-habits/verify.mjs` | 通过：3 张习惯卡各有不同色条与彩色标签（青/蓝/琥珀），已完成列 11 = 5 任务 + 3 习惯，旧胶囊条为 0，目标摘要 2 行，亮暗可读，1024/820 无横向溢出，console 无报错；截图 `.shots/board-habits/*.png` |
| 日历节假日 / 倒数日实机验收 | `node .shots/calendar-holiday/verify.mjs` | 通过：2026-12 周末 8 个休 + 12/21 妈妈、12/29 爸爸倒数日；2027-01 元旦 1/1-1/3 休 + 1/31 班 + 1/2 恋爱纪念日；2027-02 春节 2/5-2/13 休 + 2/14 班 + 2/24 姐姐（农历换算）；暗色可读、1024/820 无横向溢出、console 无报错 |
| 只读实机验收（三视图 / 抽屉 / 切月 / 暗色 / 窄屏） | `node .shots/ac-workspace/verify.mjs` | 通过：列表 4 块 + 3 习惯、看板三列 待办 1 / 进行中 0 / 已完成 8、日历 42 格 + 周一开头 + 切月可回、列表/看板/日历点开抽屉正常、1024/820 无横向溢出、console 无报错；截图 `.shots/ac-workspace/*.png` |
| 两段同屏 / 热力图 / 深色（今日页回归） | `node .shots/today-sections.mjs` | 历史通过：两页都是 `bothVisible: true`；今日页习惯段带热力图与月切换 |
| 看板交互（内存，不落库，旧任务页脚本） | `node .shots/kanban-design/interact.mjs` | 旧任务页已删，仅供旧逻辑参考；新页面用 `verify.mjs` |
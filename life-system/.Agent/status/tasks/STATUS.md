# tasks · 当前状态

> 上次更新：2026-12-17

## 正在做
- 任务：行动中心统一工作台（三视图 + 日历节假日/倒数日 + 看板习惯彩色卡片 + 顶部改版：页头 `.ac-head` 整块删除，日期卡内嵌小月历可点选，日期卡与右列「倒数日卡 + 视图切换卡」两列等高对齐 + 列表视图任务与习惯合并成一张「今日行动」卡，用蓝 / 青绿卡片颜色区分，顶部日期 9px 居中；目标折叠区只留列表视图、排在「今日行动」卡下方，看板不再显示目标）｜ 状态：已通过 21 套件全量测试（template 118）与实机验收（顶部两列对齐 + 小月历点选、合并卡颜色区分、日期块居中 9px、列表今日行动→本月目标→年度目标、看板/日历无目标）；本地 `dev` 已合并，待推送 `origin/dev` ｜ 依赖：无

## 下一步
- 等用户实机验收：列表「今日行动」卡（任务蓝卡 / 习惯青绿卡）→ 本月目标 → 年度目标（默认折叠，可点标题栏展开）；看板只显示三列任务 / 习惯卡片，不再有目标；顶部日期 9px 居中 + 右侧小月历点选。
- 若要扩展：清单重命名与归档入口 / 月历高度压缩 / 2028 年节假日（等国务院公布后补 `SCHEDULES`）/ 任务卡片标签，都先问用户，不要自己加。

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
- 行动中心顶部 `.action-topbar` 是两列等高 grid：左 `.at-main > .global-timebar`（`.gt-main` 日期行 + 右侧 272 宽 `.mini-cal` 小月历内嵌卡），右 `.at-right`（`.countdown-panel` + `.ac-view-switch`）。对齐靠三处：`align-items: stretch`、`.action-topbar .global-timebar { flex: 1 }`、`.at-right .countdown-panel { flex: 1 }`——少任何一处左卡或右列就会按内容高、底边对不齐。`.ac-view-switch` 固定 `width: 280px` 与倒数日卡同宽同列，≤640px 才 `width: 100%`；小月历 ≤1240px 收窄到 232，别再让它铺满整张卡（铺满会变成又宽又扁的大表格）。小月历 `miniCalendarDays` 跟 `anchorYM` 走，点格子 / 切月都直接改全局锚点（`setAnchorDate` / `shiftAnchorMonth`），不要再加第二份月份状态；`.ac-head` 已整块删除，别把摘要文字加回来。
- 列表折叠状态是 `app.js` 的 `acTaskOpen / acGoalOpen / acYearOpen`（目标默认 false、今日行动默认 true，不持久化；`acHabitOpen` 已随任务/习惯合并删除），目标前置区 `.ac-goal-stack` 由列表和看板共用（`v-if="taskMode!=='calendar'"`），目标两块在 `.ac-list-view` 之外；各块标题栏必须是 `.ac-block-toggle` 按钮且带 `aria-expanded`；折叠时正文用 `template v-if` 整块卸掉、工具 `.ac-block-tools` 用 `v-show` 隐藏，标题摘要/计数留在 header。模板断言会校验目标区在列表/看板视图之前、看板旧底部摘要不回归。
- 列表视图只有一张「今日行动」卡 `.ac-block-today`：任务行与习惯行同在 `.ac-rows.ac-cards` 里，靠卡片颜色区分（蓝 = 任务 `--ac-task-ink/--ac-task-soft`，青绿 = 习惯 `--ac-teal/--ac-teal-soft`），别再拆回 `.ac-block-task` / `.ac-block-habit` 两块；卡头用 `.ac-dot` 小圆点做图例，模板断言会挡 `ac-block-habit` / `acHabitOpen` 回归。卡片行样式放在 `.ac-habit-row.rest` 之后（要晚于 `.ac-row` / `.ac-rows > .ac-row:last-child` 才能覆盖掉原来的分隔线列表样式）。
- 目标折叠区 `.ac-goal-stack` 现在只属于列表视图（`app-templates.js` 的 `.ac-list-view` 内、`<section class="ac-block-today">` 之后，没有 `taskMode` 条件）：看板与日历都不显示目标，别再给看板加回去。顶部日期块 `.gt-main` 靠 `align-items:center; justify-content:center; text-align:center` + `.gt-row { justify-content:center }` 在左卡可用区（小月历左侧那块）里居中，`.gt-today` 的 `margin-left:auto` 在顶栏里要压成 0；`.gt-date` / `.gt-info` / 顶栏 `.btn-sm` 都是 9px（26 → 13 → 11 → 9 改过三轮，别再放大）。模板断言里取「本月目标 / 年度目标 / 今日任务 / 今日习惯」的 index 要用带标签的具体标记，注释里也有这几个词会误导。

## 验证
| 验什么 | 命令 | 结果 |
|---|---|---|
| 全部套件 | `node tests/run-all.js` | 21 个套件全绿（template 118 / tasks 含 `all` 看板断言 / holiday 含 2026、2027 官方排期断言） |
| 日期块居中 + 目标下移验收 | `node .shots/ac-head/verify-v2.mjs` | 通过（1516 / 1100 / 640）：`.gt-date` / `.gt-info` / 顶栏按钮均 9px（复跑自 11px 版），日期块中心 x=582（可用区中心 587）、纵向中心 232 = 左卡中心 232；列表 DOM 顺序 `.ac-block-today` → `.ac-goal-stack`（本月目标 / 2026 年度目标，默认折叠），收合今日行动后目标区紧跟其下；切看板 / 日历 `.ac-goal-stack` 与 `.ac-block-goal` 均为 0、正文不含「本月目标 / 年度目标」，看板三列正常；无横向溢出、console 无报错；截图 `.shots/ac-head/ac-v2-*.png` |
| 今日行动合并卡验收 | `node .shots/ac-head/verify-list.mjs` | 通过（1516，日期 11px 之前的版本）：`.ac-block-today` 存在、`.ac-block-habit` 已无；同卡 3 任务行 + 3 习惯行；任务卡底色 `rgb(233,238,245)` + 蓝色左边条 `rgb(61,90,128)`，习惯卡底色 `rgb(226,241,238)` + 青绿左边条 `rgb(47,143,131)`，圆角 12px；卡头图例两个圆点；亮 / 暗可读、无横向溢出、console 无报错；截图 `.shots/ac-head/ac-list-1516*.png` |
| 行动中心顶部改版验收 | `node .shots/ac-head/verify.mjs` | 历史通过（日期 13px 版本）：无 `.ac-head` / 无摘要文字 / 无 `quick-capture` / 无 `hero-date`；左日期卡与右列同为 266 高（顶 99 底 365），切换卡 280×83 与倒数日卡同宽同右缘；小月历 272×232、42 格、标题「2026年12月」，当前锚点高亮、休息日绿 / 节假日琥珀，点 12-31 日期变 2026/12/31 且「回到今天」可复位；640 竖排；亮/暗可读、无横向溢出、console 无报错；截图 `.shots/ac-head/ac-head-*.png`。当前尺寸看 verify-v2.mjs |
| 列表折叠实机验收 | `node .shots/list-collapsible/verify.mjs` | 历史通过（合并卡之前）：默认顺序 本月目标/2026 年度目标（collapsed=true）/ 今日任务 / 今日习惯（展开）；四块点击标题栏切换折叠/展开、全部折叠后仅剩 4 行摘要；暗色可读，1024/820 无横向溢出，console 无报错；截图 `.shots/list-collapsible/*.png`。任务与习惯合并、目标下移后由 `verify-v2.mjs` 接手 |
| 看板目标前置折叠验收 | `node .shots/board-goals-top/verify.mjs` | 历史通过（已过时）：当时看板默认 本月目标 / 2026 年度目标在 `.kb-board` 上方折叠；2026-12-17 起看板不再显示目标，改为 `verify-v2.mjs` 的 BOARD 段断言 `.ac-goal-stack` / `.ac-block-goal` = 0 |
| 看板习惯卡片实机验收 | `node .shots/board-habits/verify.mjs` | 通过：3 张习惯卡各有不同色条与彩色标签（青/蓝/琥珀），已完成列 11 = 5 任务 + 3 习惯，旧胶囊条为 0，目标摘要 2 行，亮暗可读，1024/820 无横向溢出，console 无报错；截图 `.shots/board-habits/*.png` |
| 日历节假日 / 倒数日实机验收 | `node .shots/calendar-holiday/verify.mjs` | 通过：2026-12 周末 8 个休 + 12/21 妈妈、12/29 爸爸倒数日；2027-01 元旦 1/1-1/3 休 + 1/31 班 + 1/2 恋爱纪念日；2027-02 春节 2/5-2/13 休 + 2/14 班 + 2/24 姐姐（农历换算）；暗色可读、1024/820 无横向溢出、console 无报错 |
| 只读实机验收（三视图 / 抽屉 / 切月 / 暗色 / 窄屏） | `node .shots/ac-workspace/verify.mjs` | 通过：列表 4 块 + 3 习惯、看板三列 待办 1 / 进行中 0 / 已完成 8、日历 42 格 + 周一开头 + 切月可回、列表/看板/日历点开抽屉正常、1024/820 无横向溢出、console 无报错；截图 `.shots/ac-workspace/*.png` |
| 两段同屏 / 热力图 / 深色（今日页回归） | `node .shots/today-sections.mjs` | 历史通过：两页都是 `bothVisible: true`；今日页习惯段带热力图与月切换 |
| 看板交互（内存，不落库，旧任务页脚本） | `node .shots/kanban-design/interact.mjs` | 旧任务页已删，仅供旧逻辑参考；新页面用 `verify.mjs` |
# tasks · 当前状态

> 上次更新：2026-12-16

## 正在做
- 任务：行动中心统一工作台（三视图 列表 / 看板 / 日历 + 共享详情抽屉；今日任务、今日习惯、本月目标、年度目标收进同一页；原独立任务工作台 `tasks` 删除并重定向）｜ 状态：已通过全量测试与实机只读验收，已合入本地 `dev`（`e0783a6`），待推送 `origin/dev`（GitHub 连接被重置）｜ 依赖：网络恢复

## 下一步
- 等用户实机验收三视图：重点看列表四张纸卡的节奏、看板三列 + 下方习惯胶囊 / 目标摘要、月历格内信息密度、三视图共用详情抽屉。
- 若要扩展：日历显示年度目标 / 清单重命名与归档入口 / 月历高度压缩，都先问用户，不要自己加。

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

## 验证
| 验什么 | 命令 | 结果 |
|---|---|---|
| 全部套件 | `node tests/run-all.js` | 20 个套件全绿（template 88 / tasks 含 `all` 看板断言） |
| 只读实机验收（三视图 / 抽屉 / 切月 / 暗色 / 窄屏） | `node .shots/ac-workspace/verify.mjs` | 通过：列表 4 块 + 3 习惯、看板三列 待办 1 / 进行中 0 / 已完成 8、日历 42 格 + 周一开头 + 切月可回、列表/看板/日历点开抽屉正常、1024/820 无横向溢出、console 无报错；截图 `.shots/ac-workspace/*.png` |
| 两段同屏 / 热力图 / 深色（今日页回归） | `node .shots/today-sections.mjs` | 历史通过：两页都是 `bothVisible: true`；今日页习惯段带热力图与月切换 |
| 看板交互（内存，不落库，旧任务页脚本） | `node .shots/kanban-design/interact.mjs` | 旧任务页已删，仅供旧逻辑参考；新页面用 `verify.mjs` |
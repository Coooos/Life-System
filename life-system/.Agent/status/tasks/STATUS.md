# tasks · 当前状态

> 上次更新：2026-12-16

## 正在做
- 任务：任务工作台新增看板第三视图（三列「待办 / 进行中 / 已完成」：列内添加、拖拽跨列改状态与列内排序、`⋯` 菜单、详情变右侧抽屉 + 状态下拉；新增任务状态 `doing`）｜ 状态：已合入 `dev`，等用户看实机 ｜ 依赖：无

## 下一步
- 等用户实机验收看板：重点看拖拽手感（跨列 / 卡片排序 / 触屏暂不支持）、已完成列 5 条折叠是否合适、看板里 `inbox` 任务并入待办列带「收集箱」徽标是否顺眼。
- 若要扩展：列可配置 / WIP 上限 / 标签 / 子任务（`checklist` 需走 SOP-8 加字段）都先问用户，不要自己加。

## 已排除
| 方向 | 为什么 |
|---|---|
| 分段标签 / tab 切换（曾实现一版） | 用户明确要「不要分成两页，得放一起」，tab 会把一支藏起来；已回退，别再提 |
| 在侧栏新增独立「任务」入口 | 任务工作区已是二级页（行动中心「打开任务」进入），再开一个侧栏项会和行动中心重复 |
| 两个分段各占一张卡 | 用户要的是「放在一起但区分开」，拆两张卡等于又回到今日页那种并列布局 |
| 看板独立成新页面 / 新 collection | 用户选了「任务工作台第三视图」，与列表/日历共用 `tasks`；不另建 board/card |
| 看板四列 + 「等待」状态 | 用户明确要「精简成三列」，不做 waiting |
| 卡片子任务进度（checklist） | 用户明确一期不要；要加先走 SOP-8 给 `tasks` 加字段 |

## 坑
- 分区标题的底色是区分的另一半：`.action-sec-head` 灰底=任务、`.sec-habit` 青底=习惯；只留色点或只用分隔线都会糊。
- 今日页习惯段的 `.sec-tools` 同时挂了 `.month-switch`，改段标题布局时两页要一起看，别只改一处。
- 看板的「待办」列 = `todo` + `inbox`（收集箱任务不隐藏，卡片带「收集箱」徽标）；`archived` 不上板。别再改回「inbox 独立成列」或把它藏掉。
- 今日任务口径已含 `doing`：`Tasks.todayTasks`、`taskRows` 的 today/upcoming、`tools/weekly-brief.js` 的 openDue 统一用 `Tasks.isOpenStatus`（todo + doing），别再写死 `status === 'todo'`。
- 看板拖拽排序重写的是全库同列任务的 `sortOrder`（跨清单共用列，冲突无害，因为列表/看板都先按当前视图过滤）。
- 在浏览器里做看板交互回归时记得把 `vm.saveTasks` 置空（内存操作），别让测试卡片落到真库；`.shots/kanban-design/interact.mjs` 是现成脚本。
- **行动中心任务段的「打开任务」按钮必须常显**（`@click="goPage('tasks')"`）。以前只有 `moreActionCount > 0` 才出入口，今日待办少/为空时用户根本进不了任务工作台、自然也看不到看板（2026-12-16 补的 `fix/task-entry`）。验证入口要用真实点击路径：`node .shots/kanban-design/verify-ui.mjs`。

## 验证
| 验什么 | 命令 | 结果 |
|---|---|---|
| 全部套件 | `node tests/run-all.js` | 19 个套件全绿（template 77 / tasks 含看板断言） |
| 看板交互（内存，不落库） | `node .shots/kanban-design/interact.mjs` | 9 通过 / 0 失败：列内添加、拖拽跨列、拖到已完成写 completedAt、⋯ 菜单、详情抽屉、状态下拉；无 console 报错 |
| 看板真机截图（亮 / 抽屉 / 暗） | `node .shots/kanban-design/live.mjs` | 12 条真实任务：待办 9 / 进行中 0 / 已完成 0；抽屉与暗色可读，无报错 |
| 两段同屏 / 热力图 / 深色 | `node .shots/today-sections.mjs` | 两页都是 `bothVisible: true`；今日页习惯段带热力图与月切换；深色可读；无 console 报错 |
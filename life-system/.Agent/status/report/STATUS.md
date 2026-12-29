# report · 当前状态

> 上次更新：2026-12-29

## 正在做
- 任务：年度训练热力图迁入数据分析页 ｜ 状态：已合入 dev 待验收 ｜ 依赖：`domain.health`（2026-12-29）
- 任务：数据分析页「加深理解」两张图 ｜ 状态：已完成待用户验收（2026-12-02） ｜ 依赖：无

已完成（2026-12-29）：

- 健康页训练卡的近一年热力图迁到数据分析 Bento 主区「年度训练 TRAINING · 53 周」卡（`.bt-heat-*`，在 `12-data-bento.css`）；`bentoWorkoutHeat` 复用 `Health.heatmap(workouts, today, 53)`，注册依赖补 `domain.health`；健康页删 `h-heat` / `hHeat` / `hToday` 与旧样式。回归 `tests/template.test.js` 10g 段 7 条。

已完成（2026-12-02）：

- 五维周评分 `Dash.weekDims`：近 4 周 × `WEEK_DIMS`，只取有记录的周，缺维为 null；UI 是**能力雷达**（`DimRadar` computed 算几何：实线＝最近有值那周、虚线＝4 周均值），右侧列本周/均值/差值。
- 星期节律 `Dash.weekdayStats`：复用 `habitDaily`，周一起始、只算已过日期、并列不标峰谷；UI 是 7 格迷你柱。
- 两块都挂在 `Dash.month` 返回的 `dims` / `weekday` 上，**不新增集合、不改 schema**。

## 下一步
- 用户在页面上看真实数据的效果（需要至少 2 周带维度的周评分，否则五维卡是空态）。
- 若继续做上一轮列的其余四条：习惯单体排行、环比 delta、积分来源拆分、到期压力视图。

## 已排除
| 方向 | 为什么 |
|---|---|
| 趋势预测 / 引入图表库 | 单人数据量太小，预测是噪声；现有手绘 CSS 已够 |
| 五维画雷达图 | 5 个维度用雷达图会压字，且项目其它图全是柱/折线，风格不统一 |

## 坑
- `Dash.month` 里的 `habitDaily` 是唯一日粒度来源，星期节律不要再自己遍历 `habitLogs`，否则「未来天不计」的口径会分叉。
- `weekDims` 从「该月最后一天所在周」往前找，不做「最近 N 周不限月份」——切到 8 月就该看 8 月附近的周，跳月看不到别的月份是预期行为。
- `tests/dashboard.test.js` 有历史断言依赖习惯存在期（`validFrom` / 首次打卡日）；fixture 不显式给 `validFrom` 会随真实日期漂移，本次已一并修正 5 条。

## 验证
| 验什么 | 命令 | 结果 |
|---|---|---|
| 聚合口径（含五维 / 星期） | `node tests/dashboard.test.js` | 48 通过 / 0 失败 |
| 全量回归 | `node tests/run-all.js` | 17 个套件全部通过（本次把 dashboard 套件补进 SUITES） |
| 真实页面渲染 | CDP 打开 `127.0.0.1:8848` → 数据分析 | `.dwd` 5 行、`.dwk` 7 格，无 Vue 报错 |
| 亮/暗/窄屏排版 | Chrome 无头截图 `%TEMP%\dash-shot\*.png` | 通过（空槽底色已加深） |

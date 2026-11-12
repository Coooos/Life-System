# 行动中心与复盘拆分实现计划

日期：2026-11-01
范围：把「行动中心」拆成两个不同性质的场景——**行动（做）** 与 **复盘（看）**。

## 目标

- 行动中心只放「要去做的事」：任务、习惯打卡、目标推进、周/月复盘填写、倒数日。
- 月度仪表盘等数据展示独立为一级导航「复盘」，成为更科学分析自己的场景。
- 理财、奖励、财务、设置的位置与业务规则一律不动；评分、积分、财务、理财口径冻结。

## 新导航结构

| 分组 | 页面 | 说明 |
|---|---|---|
| 行动中心 | action-center | 行动执行场景（首页） |
| 复盘 | dashboard | 数据显示的复盘（原月度仪表盘扩展） |
| 财务 | finance 收支 / wealth 理财 | 不动 |
| 奖励 | shop 奖励 / mine 设置 | 不动 |

## 行动中心（action-center）新结构

- 首屏 = 行动优先：
  - header：月份 + 「行动中心」+ 今日待完成统计 + 「开始下一步」
  - 今日待办任务卡（≤3 条 + 更多入口 + 添加）
  - 今日习惯打卡卡（✓ 打卡 / × 放弃 / 连续天数）
  - 折叠摘要区：本月目标 / 周·月复盘 / 倒数日（保留）
- 「开始下一步」执行框架（任务 + 习惯）保留。
- **移除**：原拼接进来的月度仪表盘卡（KPI、评分构成、每日打卡柱、目标明细、积分趋势）。

## 复盘页（dashboard）新结构

- 月度仪表盘（原样保留）：月评分 KPI、坚持情况、评分构成、每日打卡柱、目标明细、近 6 月积分。
- 追加：
  - 周评分趋势（recentWeeks，自 review 页迁入）
  - 年度打卡总览（yearData，自 review 页迁入，含展开/收起）
  - 积分流水（feedList 简版 + 去商城）
  - 本月财务摘要（finStats/budgetLeft 简版 + 去财务）
  - 生成月度复盘报告（genMonthReport(dashYM)）

## review 页调整

- 移除「周评分趋势」与「年度打卡总览」两块数据展示（迁至复盘页）。
- 保留：本周复盘表单、本月总结表单（含生成月度复盘报告，用 mYM）。

## 代码改动清单

1. `js/app.js`
   - navGroups 增加「复盘」组（key: dashboard）。
   - `genMonthReport(ym)` 支持可选月份参数（复盘页用 dashYM，review 页用 mYM）。
2. `js/app-templates.js`
   - 重写 `T.actionCenter`（行动优先，保留 action-center / 开始下一步 / action-center-next / countdown）。
   - 扩展 `T.dashboard`（复盘页完整结构）。
   - `T.review` 移除数据展示块。
   - 删除文件末尾 action-center 运行时拼接块（1281–1296 行）。
3. 文档同步：README / REQUIREMENTS / ARCHITECTURE / .Agent/knowledge/knowledge.md。

## 验证清单

- [ ] `node --check` 全部改动 JS
- [ ] `node tests/run-all.js` 全绿（template.test.js 的关键断言保持通过）
- [ ] 1366×768 / 390×844 无页面级横向溢出
- [ ] 复盘页月份切换（dashYM）、周/年度数据正确
- [ ] 行动中心完成动作 → 复盘页数据即时反映

## 红线

- 不改评分、积分、财务、理财业务口径；不改 SQLite 结构；不改数据集合。

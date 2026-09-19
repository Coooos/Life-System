# 生活系统 开发计划（plan.md）

> 版本：V1
> 日期：2026-09-16
> 上游：`PRD.md`；技术参考：`Tools/wealth-dashboard`（Vue3 本地库 + localStorage，零构建双击即开）

---

## 1. 目标

按 PRD 用 JS 重做生活系统：**打卡 / 目标 / 周复盘 / 月复盘 / 趣事 / 财务 / 设置** 7 个页面模块，双击 `index.html` 即用，全离线本地存储。

## 2. 目录结构（与 wealth-dashboard 对齐）

```
生活系统/
├── index.html              # 单页入口，Vue 模板 + 脚本引入
├── run.bat                 # 双击启动（默认浏览器打开 index.html）
├── lib/vue.global.prod.js  # Vue3 本地库（复制自 wealth-dashboard/lib）
├── css/style.css           # 全局样式 + CSS 变量
├── js/
│   ├── rules-config.js     # 常量：3 上限、6:2:2 权重、默认维度/分类、localStorage keys
│   ├── engine.js           # 纯函数：评分、统计、约束、ISO 周、热力图数据（无 DOM 依赖）
│   ├── store.js            # localStorage 读写 + 备份导出/导入 + 旧版迁移
│   └── app.js              # Vue 应用（options API），7 个 tab 页面
├── test.html               # engine 断言自检页
├── PRD.md                  # 需求文档（已就绪）
└── 历史版本/               # 归档：网页版v1、cpp版
```

## 3. 模块与关键函数

### js/rules-config.js → `window.RULES`
- `MAX_HABITS = 3`、`MAX_GOALS = 3`
- `WEEK_DIMS = ["健康","学习工作","情绪","社交","财务"]`
- `OUT_CATS = ["餐饮","交通","购物","娱乐","学习","医疗","其他"]`
- `WEIGHTS = { week:60, goal:20, habit:20 }`
- `DEFAULT_GROUPS = ["健康","学习","理财","关系"]`
- 评分上下限 `MIN=1 MAX=10`，目标状态枚举

### js/engine.js → `window.Engine`（纯函数，可被 test.html / node 测试）
- 日期/周：`today()`、`monthKey(y,m)`、`isoWeekKey(date)`、`shiftMonth`、`daysInMonth`、`mondayOfWeek`
- 评分：`weekAvgScore(store, wk)`、`monthWeekAvg(store, ym)`、`goalScore(store, ym)`、`habitScore(store, ym)`、`monthScore(store, ym)`（6:2:2）
- 约束：`activeHabitCount(store)`、`canAddHabit`、`canAddGoal(store, ym)`
- 统计：`monthHabitRate`、`calcStreak(store)`、`financeStats(store, ym)`、`budgetLeft`
- 热力图：`monthHeatmap(store, ym)` → 生成 7 列日历格子数组
- 周趋势：`recentWeekScores(store, n)`

### js/store.js → `window.Store`
- `load(key)` / `save(key, value)`，keys 前缀 `ls_`（habits/habitLogs/goals/weekScores/weekSummaries/monthSummaries/funEvents/transactions/budgets/settings）
- `uid()`、`exportAll()`（下载 JSON）、`importAll(dump)`（校验后覆盖）
- `migrateFromV1()`：读取旧网页版 `localStorage.lifeSystem_v1` → 转换写入，兼容键名

### js/app.js → Vue 应用
- tabs：`打卡 / 目标 / 周复盘 / 月复盘 / 趣事 / 财务 / 设置`
- 打卡：月度热力图、习惯管理（添加/停用/删除，3 上限）、当日打卡、完成率/连续天数
- 目标：当月列表、添加（3 上限）、状态流转、完成度条
- 周复盘：五维评分、周总结三栏、自动分/覆盖、周切换、趋势
- 月复盘：数据底座（周均/目标/习惯/财务结余）+ 月评分 6:2:2 构成 + 月总结
- 趣事：记录（日期/内容/标签）、时间线、按月筛选、删除
- 财务：记一笔、月度统计（收/支/结余/分类占比）、预算、明细删除
- 设置：维度/分类/权重管理（和=100 校验）、导出/导入、旧版迁移按钮

## 4. 执行步骤

| 步骤 | 动作 | 验证 |
|---|---|---|
| S1 | 归档旧版到 `历史版本/` | 目录只留 PRD.md + 新工程 |
| S2 | 建目录，复制 vue.global.prod.js | 文件存在、大小 ~147KB |
| S3 | 写 rules-config.js / engine.js / store.js | node 或 test.html 断言通过 |
| S4 | 写 index.html / css / app.js | 浏览器打开无报错，7 tab 可切 |
| S5 | 写 test.html 自检页 | 断言全绿 |
| S6 | 全流程冒烟（模拟录入/评分/导出） | 数据落 localStorage、月评分正确 |

## 5. 验收标准

- 双击 index.html 直接可用，断网可用
- 习惯/目标第 4 个被拦截（界面提示）
- 月评分 = 周均×60% + 目标×20% + 习惯×20%（与 PRD 公式一致，test 覆盖）
- 旧网页版数据可一键迁移
- 设置页可导出/导入 JSON 备份

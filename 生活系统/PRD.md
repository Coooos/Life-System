# 生活系统 PRD（life-system）

> 版本：V1 草案
> 日期：2026-09-15
> 状态：需求确认完毕，待评审后开发
> 技术参考：`Tools/wealth-dashboard`（零安装、零构建、零联网依赖，双击即开）

---

## 1. 一句话目标

替代手写 + 拍照打卡，做一个本地生活管理系统：**习惯打卡、目标、周/月复盘评分、趣事、财务管理**，每天打开就能用，双击 index.html 即开。

## 2. 技术基线（完全对齐 wealth-dashboard）

| 层 | 选型 |
|---|---|
| 页面框架 | Vue 3 组合式 API，本地 `lib/vue.global.prod.js` 单文件引入 |
| 样式 | 原生 CSS + CSS 变量 |
| 存储 | localStorage + JSON 导出/导入（无后端、无数据库） |
| 运行 | `run.bat` 或直接双击 `index.html` |
| 分层 | `js/rules-config.js`（规则常量）→ `js/engine.js`（纯函数）→ `js/store.js`（存储）→ `js/app.js`（Vue 应用） |
| 自检 | `test.html` 断言页（engine 纯函数可测） |

目录结构：

```
生活系统/
├── index.html
├── run.bat
├── lib/vue.global.prod.js
├── css/style.css
├── js/
│   ├── rules-config.js   # 常量：3 上限、评分权重、默认维度/分类
│   ├── engine.js         # 纯函数：评分、统计、约束校验
│   ├── store.js          # localStorage 读写 + 备份导入导出
│   └── app.js            # Vue 应用入口
├── test.html
└── PRD.md / design.md / tech-stack.md
```

## 3. 核心规则（已锁定，写死为常量）

| 规则 | 值 |
|---|---|
| 习惯上限 | 每月最多启用 **3** 个，第 4 个拦截 |
| 目标上限 | 每月最多 **3** 个，第 4 个拦截 |
| 周评分维度 | 健康 / 学习工作 / 情绪 / 社交 / 财务（1-10 分） |
| 周综合分 | 各维度均值（保留 1 位小数） |
| 周总结评分 | = 周综合分，可手动覆盖 |
| 月评分 | 周评分平均 × 60% + 目标完成度 × 20% + 习惯培养度 × 20% |
| 目标完成度 | 达成数 / 总数 × 10 |
| 习惯培养度 | 当月完成率 × 10（只统计到今天） |

## 4. 功能模块

### P0-1 月习惯打卡
- 月度热力图（每日完成密度）+ 习惯明细表（√/×）
- 习惯管理：添加 / 删除 / 停用启用（3 上限）
- 统计：当月完成率、连续打卡天数
- 数据：每日每习惯 0/1 打卡

### P0-2 月目标
- 本月目标列表（≤3），优先级 高/中/低
- 状态流转：达成 / 部分 / 未达成
- 完成度进度条（达成数/总数）

### P0-3 周复盘
- 五维度评分（1-10）+ 自动周综合分
- 周总结：本周亮点 / 本周不足 / 下周计划
- 周总结评分：默认自动均值，可手动覆盖

### P0-4 月复盘
- 数据底座：周评分平均、目标完成度、习惯培养度、财务结余
- 月评分（6:2:2 构成展示）
- 月总结：本月亮点 / 本月不足 / 下月计划

### P0-5 生活趣事
- 记录：日期 + 内容 + 标签
- 时间线浏览（可按月份筛选）

### P0-6 财务管理
- 记一笔：收支类型、分类、金额、备注
- 月度统计：收入 / 支出 / 结余、分类占比
- 预算设置 + 剩余额度（超支提醒）

### P0-7 设置
- 周评分维度管理、支出分类管理、月评分权重（默认 60/20/20，和须为 100）
- 数据导出 / 导入（JSON 备份，防丢）

## 5. 数据模型（localStorage keys 前缀 `ls_`）

| key | 内容 |
|---|---|
| ls_habits | 习惯列表 [{id,name,group,active,createdAt}] |
| ls_habitLogs | {habitId: {"YYYY-MM-DD": bool}} |
| ls_goals | {"YYYY-MM": [{id,text,prio,status,note}]} |
| ls_weekScores | {"YYYY-Wxx": {维度: 1-10}} |
| ls_weekSummaries | {亮点/不足/下周计划/override/total} |
| ls_monthSummaries | {亮点/不足/下月计划} |
| ls_funEvents | [{id,date,content,tags}] |
| ls_transactions | [{id,date,type,cat,amount,note}] |
| ls_budgets | {"YYYY-MM": 金额} |
| ls_settings | {weekDims, outCats, weights} |

> 键名与旧网页版导出格式兼容，旧数据可直接导入迁移。

## 6. 非功能要求

- 全离线、无云端、仅电脑端
- 数据防丢：写操作后导出提醒（可关）+ 设置页一键导出 JSON
- 财务模块数据格式与 4-Wealth「40个人财务」对齐，后期可合并迁移

## 7. 不做（V1 明确排除）

- 不做云端同步 / 多端 / 移动端
- 不做图表库（占比/趋势用 CSS 就够）
- 不做 TypeScript / 构建链（规模小，JSDoc 足够）

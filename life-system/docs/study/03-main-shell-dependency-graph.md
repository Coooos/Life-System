# 03 · 主壳模块依赖图与两条完整数据流

## 实际加载与依赖关系

```mermaid
flowchart TD
  L[logger.js] --> V[Vue runtime]
  V --> R[rules-config.js]
  R --> E[engine.js]
  E --> LU[lunar.js]
  R --> S[store.js]
  E --> P[points.js]
  LU --> A[anniversary.js]
  E --> RP[report.js]
  E --> D[dashboard.js]
  R --> P
  S --> APP[app.js]
  E --> APP
  P --> APP
  RP --> APP
  D --> APP
  T[app-templates.js] --> APP
  LIFE[app-life.mixin.js] --> APP
  FIN[app-finance.mixin.js] --> APP
  SHOP[app-shop.mixin.js] --> APP
  ANN[app-anniversary.mixin.js] --> APP
  DASH[app-dashboard.mixin.js] --> APP
  APP --> MOUNT[Vue mount #app]
```

这里的箭头表示“后者会读取前者提供的全局对象或功能”，不等同于所有函数都直接调用所有上游模块。比如 `engine.js` 暴露 `window.Engine`，Node 测试又可以通过 `module.exports` 引入同一份纯函数。

## 页面状态与应用层

主壳使用 Vue Options API。`app.js` 创建一个 App 配置对象：

- `data()` 初始化导航、当前页面、数据库镜像和表单状态；
- `computed` 计算当前页面需要的派生数据；
- `methods` 处理导航、设置、备份和通用保存；
- `mixins` 注入生活、财务、商城、纪念日和仪表盘分区逻辑；
- `template` 指向 `window.TPL.full`，模板本身在 `app-templates.js`。

主壳页面不是 URL 路由。`data.page` 的值决定模板中哪个 section 显示：`today`、`dashboard`、`goals`、`review`、`finance`、`wealth`、`shop`。点击导航时 `goPage()` 改变状态；理财页内容由内联子组件 `<wealth-panel>` 渲染，不再是 iframe。

## 数据流一：点击一次习惯打卡

以“今天页点击某个习惯的完成按钮”为例：

```text
1. app-templates.js
   @click="toggleHabit(h.id)"
          │
2. app-life.mixin.js
   toggleHabit(id)
   ├─ 确保 habitLogs[id] 存在
   ├─ 如果当天已完成 → 删除当天记录
   └─ 否则写入 true，并调用 awardCheckin()
          │
3. app-shop.mixin.js
   awardCheckin(habitId, date)
   ├─ Points.earnCheckin() 按 source + ref 幂等加 1 分
   ├─ Engine.calcStreak() 计算连续打卡
   ├─ Points.streakAwards() 检查 7/30/100 天里程碑
   └─ S.save("pointLogs", logs)
          │
4. app-life.mixin.js
   saveLogs() → S.save("habitLogs", habitLogs)
          │
5. store.js
   ├─ 更新内存 cache
   ├─ 更新 ls_habitLogs / ls_pointLogs 镜像
   └─ db 模式下标记两个集合 dirty，稍后 flush
          │
6. flush()
   POST /api/db/habitLogs
   POST /api/db/pointLogs
          │
7. server.js → LifeDb.replace()
   upsert 行、清理本次未出现的旧行、返回写入统计
```

撤销打卡时，界面记录会被删除，但历史已经发出的积分不会自动扣回；积分系统的设计是“只奖不罚”。重复点击完成、刷新页面或重新进入系统不会重复发放同一个 `source + ref` 的奖励。

## 数据流二：生成一份月度复盘报告

```text
1. review 页面点击“生成月度复盘报告”
          │
2. app.js
   组装当前 store 快照
          │
3. report.js
   Report.build(store, ym)
   ├─ Engine 计算月评分、习惯与财务事实
   ├─ 收集周复盘、目标、年度目标和趣事
   └─ 输出 Markdown 字符串
          │
4a. http 模式
   POST /api/report/YYYY-MM
   ├─ server.js 检查目录和内容长度
   └─ 写入 YYYY-MM月度复盘报告.md

4b. file:// 模式或请求失败
   浏览器生成 Blob 并下载 Markdown
```

报告生成器是纯函数，所以它不需要浏览器、文件系统或真实 Obsidian 就能测试。真正写文件的动作只发生在服务端 API 或浏览器下载分支。

## 规则、计算、存储和界面如何协作

以月评分为例：

```text
RULES.WEIGHTS = { week: 60, goal: 20, habit: 20 }
          ↓
Engine.monthScore(store, ym)
          ↓
app 的 computed / Dashboard 聚合
          ↓
app-templates.js 显示数字和进度条
```

如果要把权重从 60/20/20 改成别的比例，应该先改 `rules-config.js`，再检查 `engine.test.js`、`dashboard.test.js`、报告测试和页面文案。不要只在模板中改显示数字，否则计算与显示会失去一致性。

## 阅读源码时的调试方法

遇到一个页面行为，按以下顺序定位：

1. 在 `app-templates.js` 找到按钮、字段或 `v-if`。
2. 根据事件名找到对应 mixin 或 `app.js` method。
3. 看 method 修改了哪个 data 集合，是否调用了 Engine/Points。
4. 找 `S.save()` 对应的集合键，再到 `rules-config.js` 看存储键。
5. 若为 db 模式，追到 `/api/db/{key}`、`schema.js` 集合映射和 `LifeDb.replace()`。
6. 找最近的测试，确认已有口径和边界。

这条路径能把“看起来是一个按钮”的行为还原成完整的数据流。

## 自测练习

### 练习 A：新增一个“完成行动”来源

回答：模板在哪里？行动对象保存在哪个集合？完成后是否需要积分？如果需要，幂等引用应该如何构造？数据库是否需要新表？

### 练习 B：修改习惯统计

回答：停用习惯和归档习惯的统计口径有什么区别？应修改 `engine.js` 的哪些计算，而不是只修改今日页的 `v-if`？应补哪些测试？

### 练习 C：只改理财页面布局

列出允许修改的文件和必须保护的文件。验证方式至少包括理财浏览器测试、`js/domain/wealth-engine.js` 的测试，以及改动前后的风控规则文本对照。

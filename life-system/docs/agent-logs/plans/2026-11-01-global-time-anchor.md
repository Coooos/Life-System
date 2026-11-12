# 全局时间锚点实现计划

日期：2026-11-01
目标：把各模块各自为政的时间（打卡日期/目标月份/复盘周/月总结/仪表盘月份/财务月份/趣事）统一到一个**全局时间锚点**——默认今天、可编辑任意日期，全页面联动。

## 设计

- 主区顶部（快速捕捉下方）新增全局时间条：`‹ ›` 切月 + 日期选择器（可编辑任意日期）+ 切周按钮 + 「回到今天」。
- 新增 `anchorDate`（默认 `E.today()`）；派生 `anchorYM`（年月）、`anchorWKey`（ISO 周）。
- 所有页面内 ‹› 切换方法（shiftC/shiftG/shiftW/shiftM/shiftDash/shiftF、selectDate）改走锚点：调 `shiftAnchorMonth/shiftAnchorWeek/setAnchorDate`，内部 `syncFromAnchor()` 批量同步 `cYM/gYM/wKey/mYM/dashYM/fYM/selDate` 并重载周/月/财务草稿。
- 趣事 `funList` 默认按 `funFilter || anchorYM` 过滤（默认显示锚点所在月）。
- 年度热力图 `yYM`（年份 pills）与任务日历 `taskAnchor`、理财 iframe 保持独立，不并入锚点。

## 代码改动清单

1. `js/engine.js`：新增纯函数 `weekKeyOf(date)`、`shiftMonthDate(date, delta)`、`shiftDateDays(date, n)`。
2. `js/app.js`：data 加 `anchorDate`；computed `anchorYM/anchorWKey`；methods `setAnchorDate/shiftAnchorMonth/shiftAnchorWeek/goTodayAnchor/syncFromAnchor`。
3. `js/app-templates.js`：`T.head` 在 quick-capture 后插入全局时间条；行动中心 hero 时间改显示锚点。
4. `js/app-life.mixin.js`：`shiftC/shiftG/shiftW/shiftM/selectDate` 改走锚点；`funList` 默认锚点月。
5. `js/app-finance.mixin.js`：`shiftF` 改走锚点。
6. `js/app-dashboard.mixin.js`：`shiftDash` 改走锚点。
7. `css/style.css`：`.global-timebar` 及窄屏适配。
8. `tests/engine.test.js`：补 3 个新函数的断言。

## 验证清单

- [ ] `node --check` 全部改动 JS
- [ ] `node tests/run-all.js` 全绿
- [ ] 浏览器实测：锚点切月/切周/选任意日期 → 打卡、目标、复盘、仪表盘、财务、趣事联动；「回到今天」复位
- [ ] 各页面 ‹› 切换与全局时间条行为一致

## 红线

- 业务规则、数据模型、理财 iframe 不动；任务日历保持独立。

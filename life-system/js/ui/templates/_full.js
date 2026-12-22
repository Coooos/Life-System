/* templates/_full.js — 组装 TPL.full（app.js 的 template）
 * 依赖：js/ui/templates/_base.js 与全部页面模板文件；index.html 里必须排在它们之后。
 */
(function () {
  "use strict";
  const T = window.TPL;
  /* 行动中心首屏已独立为「行动优先」模板（今日任务 + 习惯打卡 + 周期折叠），
   * 不再运行时复用月度仪表盘；月度仪表盘回归独立「复盘」页（dashboard）。 */
  T.full = [T.head, T.actionCenter, T.today, T.countdown, T.recurring, T.dashboard, T.review, T.wealth, T.health, T.shop, T.tail].join("\n");
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.full", ["ui.templates"], T.full);
})();

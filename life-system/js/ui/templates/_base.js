/* templates/_base.js — 模板注册表（从 app-templates.js 拆出）
 * 依赖：无。创建 window.TPL 并登记模块 ui.templates。
 * 各页面模板文件（head / action-center / … / tail）只往 TPL 上挂一个模板字符串，
 * 最后由 _full.js 组装 TPL.full。index.html 里本文件必须排在所有模板文件之前。
 */
(function () {
  "use strict";
  const T = {};
  window.TPL = T;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates", [], T);
})();

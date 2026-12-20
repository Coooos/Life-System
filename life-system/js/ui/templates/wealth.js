/* templates/wealth.js — 理财页挂载点（内联组件 <wealth-panel />）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  /* 理财页：内联组件挂载点（原 iframe 嵌入式方案已废弃） */
  T.wealth = `
    <section v-if="page==='wealth'" class="wd-page-host">
      <wealth-panel />
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.wealth", ["ui.templates"], T.wealth);
})();

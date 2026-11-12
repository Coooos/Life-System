/* modules.js — 模块注册表（零构建下的依赖声明）
 *
 * 为什么要有它：
 *   本项目零构建、没有 import，模块之间的依赖以前只体现在 index.html 的 script 顺序里。
 *   顺序写错了不报错，只在运行到某一行时冒出 "Cannot read properties of undefined"，
 *   定位极难。这个文件让每个模块自己登记「我叫什么、我依赖谁」：
 *
 *     加载顺序错 → 当场抛明确错误，指出缺哪个依赖
 *     想查依赖图 → LS.graph() / LS.list()
 *     想确认全部就绪 → LS.check()
 *
 * 各模块文件末尾加一行即可（Node 端没有 LS，会自动跳过，不影响双端复用）：
 *   if (typeof LS !== "undefined" && LS.register) LS.register("domain.engine", ["core.rules"], Engine);
 *
 * 本文件必须最先加载（index.html 第一个 script）。
 */

(function (global) {
  "use strict";

  const REG = Object.create(null);
  const ERRORS = [];

  /* 登记一个模块。deps 必须已经注册过，否则立即失败。 */
  function register(name, deps, api) {
    if (REG[name]) {
      const dup = "[modules] 重复注册：" + name;
      ERRORS.push(dup);
      if (global.console) global.console.error(dup);
      return REG[name].api;
    }
    const depList = (deps || []).slice();
    const missing = depList.filter((d) => !REG[d]);
    if (missing.length) {
      const msg =
        "[modules] " + name + " 缺少依赖：" + missing.join(", ") +
        "\n  → index.html 里 " + name + " 的 script 必须排在依赖之后";
      ERRORS.push(msg);
      if (global.console) global.console.error(msg);
      throw new Error(msg);
    }
    REG[name] = { name: name, deps: depList, api: api };
    return api;
  }

  /* 取一个已注册模块的导出对象（等价于 import 的读取动作） */
  function requireModule(name) {
    if (!REG[name]) throw new Error("[modules] 未注册的模块：" + name);
    return REG[name].api;
  }

  function has(name) {
    return !!REG[name];
  }

  function list() {
    return Object.keys(REG).map(function (k) {
      return { name: k, deps: REG[k].deps.slice() };
    });
  }

  /* 依赖图文本，方便贴进文档或打在控制台 */
  function graph() {
    return list()
      .map(function (m) {
        return m.name + (m.deps.length ? "  ← " + m.deps.join(", ") : "  ← (无)");
      })
      .join("\n");
  }

  /* 运行期体检：是否有注册失败，是否有悬空依赖 */
  function check() {
    const names = Object.keys(REG);
    const unknown = [];
    names.forEach(function (k) {
      REG[k].deps.forEach(function (d) {
        if (!REG[d] && unknown.indexOf(d) === -1) unknown.push(d);
      });
    });
    return {
      ok: ERRORS.length === 0 && unknown.length === 0,
      count: names.length,
      errors: ERRORS.slice(),
      unknown: unknown
    };
  }

  global.LS = global.LS || {};
  global.LS.register = register;
  global.LS.require = requireModule;
  global.LS.has = has;
  global.LS.list = list;
  global.LS.graph = graph;
  global.LS.check = check;

  /* 自己也是模块，最后登记（deps 为空，所以总在首位） */
  global.LS.register("core.modules", [], global.LS);

  if (typeof module !== "undefined" && module.exports) module.exports = global.LS;
})(typeof window !== "undefined" ? window : globalThis);

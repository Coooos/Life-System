/* logger.js — 生活系统分级日志
 * 用法：window.Logger.debug/info/warn/error(...)
 * 级别：debug(10) < info(20) < warn(30) < error(40)，默认 info（生产不刷屏）
 * 调试时浏览器控制台执行：Logger.setLevel('debug') 即可看到全部日志（存 localStorage，刷新保留）
 */
(function (global) {
  "use strict";
  const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
  const DEFAULT = "info";

  function currentLevel() {
    try {
      const saved = global.localStorage.getItem("ls_logLevel");
      if (saved && LEVELS[saved] !== undefined) return saved;
    } catch (e) { /* localStorage 不可用（隐私模式），用默认级 */ }
    return DEFAULT;
  }

  function emit(level, args) {
    if (LEVELS[level] < LEVELS[currentLevel()]) return;
    const t = new Date().toISOString().slice(11, 19);
    const fn = level === "debug" ? "log" : level; // console 无 debug 方法名差异，用 log 承接
    const tag = "[" + t + "][" + level.toUpperCase() + "]";
    if (console[fn]) console[fn].apply(console, [tag].concat(args));
  }

  global.Logger = {
    debug: function () { emit("debug", arguments); },
    info: function () { emit("info", arguments); },
    warn: function () { emit("warn", arguments); },
    error: function () { emit("error", arguments); },
    setLevel: function (lv) {
      if (LEVELS[lv] === undefined) { emit("warn", "Logger.setLevel: 无效级别 " + lv + "，可选 debug/info/warn/error"); return; }
      try { global.localStorage.setItem("ls_logLevel", lv); } catch (e) { /* ignore */ }
      emit("info", "Logger 级别切换为 " + lv);
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("core.logger", [], global.Logger);
})(window);

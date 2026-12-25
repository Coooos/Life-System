/* toast.js — Windows 系统通知发送器（与到点判定拆开，纯发送）
 *
 * 职责：把一段 title / body 交给系统 toast 弹出来。不在这里判断「该不该弹」。
 * 实现：PowerShell 调 WinRT ToastNotification；AUMID 用 PowerShell 自带的
 * WindowsPowerShell 注册名（无需另外注册快捷方式），本机实测 exit 0。
 *
 * 鲁棒性：sendToast 永不抛异常、永不 reject；被环境关掉（LIFE_NO_TOAST=1 / dryRun）
 * 或平台不对时返回 { ok:false, skipped:true }，调用方照常记账，不崩服务。
 */
"use strict";
const { spawn } = require("node:child_process");

/* WinRT toast 无需另外注册快捷方式即可用的 AUMID（PowerShell 自带注册名） */
const POWERSHELL_APP_ID = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe";

/* 字符串 → base64(UTF-8)：中文标题 / 正文不直接进脚本，避免编码与 XML 注入问题 */
function b64Utf8(text) {
  return Buffer.from(String(text || ""), "utf8").toString("base64");
}

/**
 * buildToastScript({ title, body, appId }) → PowerShell 脚本字符串
 * 脚本里 base64 还原原文，再用 SecurityElement.Escape 转义后拼 ToastText02 XML。
 * 测试只测本函数输出：appId、ToastText02、base64 解码后能看到原文。
 */
function buildToastScript({ title, body, appId }) {
  const app = String(appId || POWERSHELL_APP_ID);
  const b64Title = b64Utf8(title);
  const b64Body = b64Utf8(body);
  return [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
    "$title = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + b64Title + "'))",
    "$body = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + b64Body + "'))",
    "$escTitle = [System.Security.SecurityElement]::Escape($title)",
    "$escBody = [System.Security.SecurityElement]::Escape($body)",
    "$xmlString = \"<toast><visual><binding template=`\"ToastText02`\"><text id=`\"1`\">$escTitle</text><text id=`\"2`\">$escBody</text></binding></visual></toast>\"",
    "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
    "$xml.LoadXml($xmlString)",
    "$toast = New-Object Windows.UI.Notifications.ToastNotification $xml",
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('" + app + "').Show($toast)"
  ].join("\n");
}

/**
 * sendToast({ title, body }, options) → Promise<{ ok:boolean, skipped?:boolean, error?:string }>
 *  - options.dryRun / LIFE_NO_TOAST=1：不启动子进程，返回 skipped
 *  - 非 Windows：返回 skipped
 *  - 超时默认 10s，kill 子进程；非 0 / spawn 失败 / 超时都记 error，不重抛
 */
function sendToast(payload, options = {}) {
  return new Promise((resolve) => {
    try {
      if (process.env.LIFE_NO_TOAST === "1" || options.dryRun) {
        return resolve({ ok: false, skipped: true });
      }
      if (process.platform !== "win32") {
        return resolve({ ok: false, skipped: true, error: "非 Windows 平台不发系统通知" });
      }
      const title = payload && typeof payload.title === "string" ? payload.title : "";
      const body = payload && typeof payload.body === "string" ? payload.body : "";
      const script = buildToastScript({ title, body, appId: options.appId || POWERSHELL_APP_ID });
      /* EncodedCommand 收 UTF-16LE base64：绕开命令行编码与转义问题 */
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      const powershellPath = options.powershellPath || "powershell.exe";
      const timeoutMs = Number(options.timeoutMs) || 10000;

      let child;
      try {
        child = spawn(powershellPath, [
          "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
          "-WindowStyle", "Hidden", "-EncodedCommand", encoded
        ], { windowsHide: true });
      } catch (e) {
        return resolve({ ok: false, error: "启动失败：" + (e && e.message ? e.message : String(e)) });
      }

      let stderr = "";
      const timer = setTimeout(() => {
        try { child.kill(); } catch (e) { /* 进程已退不算错 */ }
        resolve({ ok: false, error: "超时(" + Math.round(timeoutMs / 1000) + "s)" });
      }, timeoutMs);

      child.stderr.on("data", (c) => {
        stderr += c;
        if (stderr.length > 2048) stderr = stderr.slice(-2048);
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        resolve({ ok: false, error: "启动失败：" + (e && e.message ? e.message : String(e)) });
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        if (code === 0) return resolve({ ok: true });
        resolve({ ok: false, error: "退出码 " + code + (stderr ? "：" + stderr.trim().slice(-300) : "") });
      });
    } catch (e) {
      resolve({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  });
}

module.exports = { POWERSHELL_APP_ID, buildToastScript, sendToast };

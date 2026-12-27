/* sw.js — 最小 pass-through Service Worker（只用于满足 PWA 可安装性）
 *
 * 策略：不做任何缓存、不接管任何网络响应。
 *   - install：skipWaiting，让新版 SW 尽快完成安装；
 *   - activate：clients.claim，让当前已打开的页面立即受其控制；
 *   - fetch：刻意留空，不调用任何响应接管 API，请求全部走浏览器默认网络路径。
 * 因此现有静态服务的 no-cache + ETag + gzip 行为和更新节奏完全不受影响。
 * 维护约束：本文件必须保持零缓存，不要在这里加入 Cache Storage 或离线兜底逻辑。
 */
"use strict";

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", function () {
  /* 刻意空实现：不接管请求，浏览器继续走默认网络栈 */
});

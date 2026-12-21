# 自托管字体

| 文件 | 字体 | 字重 | 来源 |
|---|---|---|---|
| `jetbrains-mono-latin-400.woff2` | JetBrains Mono（latin 子集） | 400 | Fontsource CDN（jsDelivr） |
| `jetbrains-mono-latin-500.woff2` | JetBrains Mono（latin 子集） | 500 | Fontsource CDN（jsDelivr） |
| `jetbrains-mono-latin-600.woff2` | JetBrains Mono（latin 子集） | 600 | Fontsource CDN（jsDelivr） |
| `jetbrains-mono-latin-700.woff2` | JetBrains Mono（latin 子集） | 700 | Fontsource CDN（jsDelivr） |

JetBrains Mono 采用 SIL Open Font License 1.1（https://openfontlicense.org / https://www.jetbrains.com/lp/mono/）。
本地自托管的原因：LifeOS 是本地优先 / 可离线使用的应用，不依赖外部字体 CDN；中文回退到系统字体（PingFang SC / HarmonyOS Sans SC / Microsoft YaHei / Noto Sans SC）。

加载位置：`css/01-base.css` 顶部的 `@font-face`（相对路径 `../assets/fonts/…`）。

# Life System · 生活系统

纯本地、零依赖、双击即用的个人生活管理系统：习惯打卡、目标、周/月复盘、收支账本、积分奖励、理财仪表盘。数据全部留在自己电脑上，不上云、不注册。

![行动中心](life-system/docs/images/01-action-center.png)

## 30 秒跑起来

需要 Node.js 22+（用内置 `node:sqlite`，不装任何依赖）。

```bash
cd life-system
node server.js
# 打开 http://127.0.0.1:8848/
```

Windows 也可以直接双击 `life-system/启动生活系统.bat`（会先刷新理财行情，再起服务、开浏览器）。

## 有什么

| 模块 | 一句话 |
|---|---|
| ⚡ 行动中心 | 今日任务与习惯打卡、月度/年度目标、生活趣事、倒数日 |
| 📊 数据分析 | 月评分、打卡热力图、星期节律、五维能力雷达、年度总览 |
| 📋 复盘 | 5 星周复盘、月度总结、一键生成给 AI 评判的月报 Markdown |
| 💰 财务 | 总账 + 大笔明细、分类占比、预算、写回 Obsidian 月度收支 |
| 📈 理财 | 定投档位、估值判断、仓位红线、六维绿灯、评分台账 |
| 🎁 奖励 | 积分商城，完成即加分，奖励可自由增删 |

![数据分析](life-system/docs/images/02-dashboard.png)

## 文档入口

- 完整说明：[`life-system/README.md`](life-system/README.md)
- 架构与分层：[`life-system/docs/ARCHITECTURE.md`](life-system/docs/ARCHITECTURE.md)
- 从哪开始读代码：[`life-system/docs/study/00-项目地图.md`](life-system/docs/study/00-项目地图.md)
- 功能规则表：[`life-system/docs/REQUIREMENTS.md`](life-system/docs/REQUIREMENTS.md)
- 参与方式：[`life-system/CONTRIBUTING.md`](life-system/CONTRIBUTING.md)

## 隐私

仓库内不含任何真实个人数据：示例持仓、示例打卡、示例账目都是虚构的。数据库文件、私人备份区、桌面快捷方式均在 `.gitignore` 中。

## License

[MIT](life-system/LICENSE)

> 目录说明：仓库根是作者本机的 `Tools/` 容器，应用本体在 `life-system/`。clone 后进入该目录即可运行，路径不受影响。

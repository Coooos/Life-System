# 生活系统 · C++ 设计方案 v1.1

> 替代网页版（`index.html`）的个人管理程序，纯本地、无云端、控制台运行。
> 数据文件与网页版导出 JSON 键名兼容，可平滑迁移。

## 1. 技术选型

| 项 | 选择 | 说明 |
|---|---|---|
| 语言 | C++17 | 用户指定 |
| 构建 | CMake 3.29 + Ninja | MinGW Makefiles 在中文路径下有缺陷，改用 Ninja |
| 编译器 | MinGW g++ 8.1.0 | 本机已验证可用 |
| JSON | nlohmann/json v3.11.3 | header-only，`third_party/nlohmann/json.hpp` |
| 存储 | 本地 JSON 文件 `data/life_data.json` | 无数据库，坏文件自动备份重建 |
| 界面 | 控制台 + ANSI 转义 + Unicode 字符块 | 热力图/趋势图/占比条 |
| 编码 | UTF-8 内码 + `SetConsoleOutputCP(65001)` | 解决 Windows 中文乱码 |
| 日志 | 自写分级日志 `data/life.log` | DEBUG < INFO < WARN < ERROR |

## 2. 目录结构

```
cpp/
├── CMakeLists.txt          # 构建入口（glob 收集源码，ctest 注册测试）
├── src/
│   ├── main.cpp            # 入口：初始化编码/日志 → 加载 → 主循环 → 退出保存
│   ├── app.h / app.cpp     # 应用层：菜单动作的命令编排（读输入→service→落盘→渲染）
│   ├── config.h            # 常量集中地：3 个约束、路径、版本、评分上下限
│   ├── core/               # 领域层（不碰控制台，可单测）
│   │   ├── model.h         #   纯数据结构 DataStore
│   │   ├── repository.h/cpp#   JSON 读写、容错、兼容网页版键名
│   │   ├── scoring.h/cpp   #   评分纯函数（周均值 / 月评分 6:2:2）
│   │   └── service_*.h/cpp #   六个领域服务（习惯/目标/周/月/趣事/财务）
│   ├── ui/                 # UI 层
│   │   ├── ansi.h          #   颜色与 VT 启用
│   │   ├── console.h/cpp   #   渲染与输入（热力图/明细表/趋势/占比）
│   │   └── menu.h/cpp      #   注册式菜单框架
│   └── util/               # 工具层
│       ├── logger.h/cpp    #   分级日志（控制台+文件）
│       ├── date.h/cpp      #   日期 / ISO 周纯函数
│       ├── strutil.h/cpp   #   字符串工具 / ID 生成
│       └── fsutil.h/cpp    #   文件系统封装（避开 MinGW 8.1 filesystem 编码坑）
├── tests/                  # ctest 单测（与 src 同构建）
│   ├── test_scoring.cpp    #   评分公式
│   ├── test_constraints.cpp#   每月 3 个约束拦截
│   └── test_roundtrip.cpp  #   业务链路 + JSON 序列化往返
├── third_party/nlohmann/   # json.hpp
└── data/                   # 运行时生成：life_data.json / life.log / backup/
```

## 3. 分层与调用关系

```
main.cpp
   │ 加载/保存
   ▼
app.cpp ──菜单──► menu.cpp ──渲染/输入──► console.cpp / ansi.h
   │ 命令编排                        ▲
   ▼                                │ 读 DataStore 画图
service_*（业务规则，含 3 个约束）      │
   │                                │
   ▼                                │
scoring（评分纯函数） ◄──────────────┘
   │
   ▼
repository（JSON 唯一出入口） → data/life_data.json
   │
   ▼
util（logger / date / strutil / fsutil）   ← 无环依赖，方向单向向下
```

- **领域层（core）不 include `<iostream>`**：不依赖控制台，可直接单测。
- **UI → 应用 → 领域 → 仓库 → 工具**，单向向下，禁止反向依赖。
- **注册式菜单**：新增功能 = `menu.add("标题", lambda)`，主循环零改动。
- **repository 内聚存储**：要换 SQLite 只改 repository 一个文件。

## 4. 数据模型（与网页版键名兼容）

```json
{
  "habits":       [{ "id","name","group","active","createdAt" }],
  "habitLogs":    { "<habitId>": { "<YYYY-MM-DD>": true } },
  "goals":        { "<YYYY-MM>": [{ "id","text","prio","status","note" }] },
  "weekScores":   { "<YYYY-Wxx>": { "<维度>": 1-10 } },
  "weekSummaries":{ "<YYYY-Wxx>": { "highlights","shortcomings","nextPlan","override","total" } },
  "monthSummaries":{ "<YYYY-MM>": { "highlights","shortcomings","nextPlan" } },
  "funEvents":    [{ "id","date","content","tags" }],
  "transactions": [{ "id","date","type":"in|out","category","amount","note" }],
  "budgets":      { "<YYYY-MM>": 金额 },
  "settings":     { "weekDims","outCats","weights":{"week":60,"goal":20,"habit":20} }
}
```

## 5. 评分口径（用户锁定）

- 周综合分 = 各维度均值（1-10，保留 1 位小数）
- 周总结评分 = 手动覆盖值（若有），否则 = 周综合分
- 目标完成度(0-10) = 达成数 / 总数 × 10
- 习惯培养度(0-10) = 当月完成率 × 10（只统计到今天）
- **月评分 = 周评分平均 × 60% + 目标完成度 × 20% + 习惯培养度 × 20%**（权重存 settings，可改）

## 6. 硬约束

- 习惯每月最多启用 3 个（第 4 个 WARN 拦截）
- 目标每月最多 3 个（第 4 个 WARN 拦截）
- 常量集中在 `config.h`：`kMaxHabitsPerMonth` / `kMaxGoalsPerMonth` / 评分上下限

## 7. 日志设计

- 分级：DEBUG < INFO < WARN < ERROR，控制台（WARN/ERROR 着色）+ `data/life.log`
- 必打位置：
  - 启动 / 退出（版本号）
  - 数据加载 / 保存（条目数、耗时）
  - 全部写操作（Add/Remove/Set…）
  - **约束拦截（WARN）**
  - 评分入参 / 权重 / 结果（DEBUG）
  - 坏 JSON / 日期异常（WARN）
  - 未捕获异常（ERROR 兜底）

## 8. 构建与运行

```powershell
cd cpp
cmake -S . -B build -G Ninja
cmake --build build -j4
ctest --test-dir build          # 3 个单测
.\build\life_system.exe         # 运行（首次自动建 data/）
```

## 9. 可维护 / 可拓展要点

1. 分层单向依赖，领域层无 IO，公式改动只碰 scoring
2. 注册式菜单，加模块不改主循环
3. 约束常量集中 config.h，改数量不动业务代码
4. 日志分级可切 DEBUG（设置菜单）
5. 坏 JSON 自动备份重建，不丢原文件
6. ctest 回归，改完必跑
7. 数据键名与网页版一致 → 网页版数据可直接迁移

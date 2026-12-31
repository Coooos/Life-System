---
name: tdd
description: "改 `js/domain/*.js`、`js/core/*-rules-config.js` 这类纯函数，或在 bug 修复中补回归时：先写一条会失败的断言，再写最少代码让它通过。一次一个接缝、一条断言、一个垂直切片。"
---

# tdd · 测试先行（红 → 绿）

## name / description

- **name**: tdd
- **description**: 改 `js/domain/*.js`、`js/core/*-rules-config.js` 这类纯函数，或在 bug 修复中补回归时：先写一条会失败的断言，再写最少代码让它通过。一次一个接缝、一条断言、一个垂直切片。
- **来源**：借鉴 mattpocock/skills 的 `tdd`（v1.3.2，2026-12-26），按本项目改写。

## 触发条件

- 改 `js/domain/*.js`（tasks / engine / points / report / health-engine / wealth-engine 等）、`js/core/rules-config.js`、`js/core/wealth-rules-config.js` 等纯函数；
- 修 bug 补回归断言（接 `diagnosing-bugs` 第 5 步）；
- 用户说「先写测试」。

不触发：文案、样式、纯 HTML / 模板改动——直接改，再跑全量。

## 执行步骤

1. **先定接缝**：测哪个公开函数或公开对象的方法。不测私有函数，不 mock 内部协作者。
   - 每个候选写一句「能抓什么 / 抓不到什么」，先给用户确认再接；用户不在就选最外层公开接口。
   - 对着现有测试找同类写法的例子（`tests/engine.test.js`、`tests/points.test.js`、`tests/hc2-data-*.test.js` 等）。
2. **一个循环只做四步**（垂直切片，别先写一批测试再写实现）：
   - ① 在对应 `tests/<suite>.test.js` 写**一条**断言；期望值来自独立来源（手算、业务规则、文档），不照抄实现算一遍；
   - ② 跑 `node tests/<suite>.test.js`，确认它**红**（因为功能缺失而失败，不是因为写错测试）；
   - ③ 写最少代码让它变绿（不提前加还没用到的功能）；
   - ④ 跑该套件确认绿，再决定下一条。
3. **重构不混进循环**：循环里只做「让它过」；想改名、搬函数，单独做、单独跑测试。
4. **收工必做**：`node tests/run-all.js` 全绿（套件数以 `tests/run-all.js` 的 `SUITES` 为准）；结构变化先在 STATUS 记一句，**合并回 `dev` 前**按 SOP-7（`git-diff-knowledge-update`）同步 `.agent/knowledge/`；按 SOP-10 改 STATUS。

## 验收标准

- [ ] 至少有一条「先红后绿」的测试（先跑红，再变绿）；
- [ ] 断言只走公开接口，不依赖内部实现；
- [ ] 期望值不是复算一遍实现（避免 `expect(f(x)).toBe(f(x))` 这种永远绿的断言）；
- [ ] `node tests/run-all.js` 全绿；
- [ ] 没有把重构混进同一个改动里。

## 注意事项

- 浏览器行为（`tests/test.html`、`tests/wealth-browser.html`）继续手测，不硬凑自动化。
- 先写一批测试再统一实现（水平切片）是反模式：测的是想象出来的形状，不是真实行为。
- 新功能按 SOP-1 走：SOP-1 第 6 步「写测试」按本文件执行。
# tools/oneoff · 一次性脚本

这里放**跑过一次就不再日常使用**的脚本。三份脚本分两类，处置方式不同：

| 脚本 | 状态 | 说明 |
|---|---|---|
| `migrate-handwritten-2026.js` | **测试基线，别删别改路径** | `tests/migrate-handwritten.test.js` 直接 `require` 它，验证「手写月度小结 → 结构化字段」的范围、评分、预览、备份、保留数据与幂等性。仓库里只保留虚构样例数据。 |
| `migrate-handwritten-history.js` | **测试基线，别删别改路径** | `tests/handwritten-history.test.js` 直接 `require` 它，验证手写资料清单的分类规则。 |
| `merge-backup-20261103.js` | 纯留档，可随时删 | 2026-11-03 那次「localStorage 导出备份合并进 SQLite」的专用脚本，只补缺失主键（`INSERT OR IGNORE`），不覆盖已有行。**不要重跑**：现在的数据已经包含那次合并的结果，再跑一遍没有意义；真要合并新备份，先看 `tools/restore-db.js` 与 `tools/backup-db.js`。 |

## 两条规矩

1. **被测试 require 的脚本不许移动或改名**——`tests/` 里是硬编码的相对路径，移动会让套件直接 `ENOENT`。
2. 新的一次性脚本放进来时，顺手在本表加一行，写清「谁在用 / 能不能重跑」。没有引用的脚本默认按「纯留档」处理。

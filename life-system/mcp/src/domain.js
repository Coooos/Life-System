/* domain.js — 复用主应用的纯函数层（规则数字只有 rules-config 一个来源）。
 * 主应用的 rules-config / engine / tasks / points / health-engine 都是 UMD，
 * 和 tests/*.test.js 一样：先在 globalThis 上挂 window，再 require。 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
require('../../js/core/rules-config.js');
const Engine = require('../../js/domain/engine.js');
const Tasks = require('../../js/domain/tasks.js');
const Points = require('../../js/domain/points.js');
const Health = require('../../js/domain/health-engine.js');

export { Engine, Tasks, Points, Health };
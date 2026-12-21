"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { LifeDb, DEFAULT_FILE } = require("../db");

function parseArgs(args) {
  const out = { dbPath: DEFAULT_FILE };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--db") {
      /* 缺值（--db 是最后一个参数）或下一个 token 是另一个 flag（如 --db --help）
       * 都必须报错：旧写法 args[i+1] 真值判断会把 "--help" 当成数据库路径，
       * 直到 existsSync 失败才报「数据库不存在」，误导排查。 */
      const value = args[i + 1];
      if (value === undefined || String(value).startsWith("--")) {
        throw new Error("--db 缺少值（需跟一个数据库文件路径）");
      }
      out.dbPath = args[++i];
    } else if (args[i] === "--help") out.help = true;
    else throw new Error("未知参数：" + args[i]);
  }
  return out;
}

function run(options = {}) {
  const dbPath = path.resolve(options.dbPath || DEFAULT_FILE);
  if (!fs.existsSync(dbPath)) throw new Error("数据库不存在：" + dbPath);
  const db = new LifeDb(dbPath).open();
  try { return db.diagnose(); }
  finally { db.close(); }
}

if (require.main === module) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) console.log("用法：node tools/diagnose-data.js [--db 数据库文件]");
    else console.log(JSON.stringify(run(options), null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { parseArgs, run };

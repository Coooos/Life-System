"use strict";
const { DEFAULT_FILE } = require("../db");
const { backupDatabase } = require("./db-backup.js");

/* CLI：node tools/backup-db.js [dbPath] [keep]
 * keep 缺省 5；非法值（abc / 0 / 21 / 小数）直接报错，
 * 旧实现 Number("abc")=NaN 被 backupDatabase 静默回退成 5，用户以为保留了指定份数。 */
function parseArgs(args) {
  const dbPath = args[0] || DEFAULT_FILE;
  const keep = args[1] === undefined ? 5 : Number(args[1]);
  if (!Number.isInteger(keep) || keep < 1 || keep > 20) {
    throw new Error("keep 必须是 1–20 的整数（收到：" + args[1] + "）");
  }
  return { dbPath, keep };
}

async function main() {
  const { dbPath, keep } = parseArgs(process.argv.slice(2));
  console.log(JSON.stringify(await backupDatabase(dbPath, { keep }), null, 2));
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}

module.exports = { parseArgs, main };

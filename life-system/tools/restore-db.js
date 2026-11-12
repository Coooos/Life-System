"use strict";
const { restoreDatabase } = require("./db-backup.js");

const [backupPath, targetPath] = process.argv.slice(2);
if (!backupPath || !targetPath) {
  console.error("用法：node tools/restore-db.js 备份文件 目标数据库");
  process.exitCode = 1;
} else {
  try { console.log(JSON.stringify(restoreDatabase(backupPath, targetPath), null, 2)); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}

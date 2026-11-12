"use strict";
const { DEFAULT_FILE } = require("../db");
const { backupDatabase } = require("./db-backup.js");

async function main() {
  const args = process.argv.slice(2);
  const dbPath = args[0] || DEFAULT_FILE;
  const keep = args[1] === undefined ? 5 : Number(args[1]);
  console.log(JSON.stringify(await backupDatabase(dbPath, { keep }), null, 2));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });

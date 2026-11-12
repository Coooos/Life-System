"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { classifyImage, buildInventory } = require("../tools/oneoff/migrate-handwritten-history.js");

assert.equal(classifyImage("0c4be973c37bb13637602431fd530151.jpg").kind, "original");
assert.equal(classifyImage("u_0c4be973c37bb13637602431fd530151.jpg").kind, "processed-u");
assert.equal(classifyImage("v_0c4be973c37bb13637602431fd530151.jpg").kind, "processed-v");
assert.equal(classifyImage("summary-contact.jpg").kind, "contact-sheet");

const inventory = buildInventory("D:/桌面/往年笔记", [
  "0c4be973c37bb13637602431fd530151.jpg",
  "u_0c4be973c37bb13637602431fd530151.jpg",
  "v_0c4be973c37bb13637602431fd530151.jpg",
  "summary-contact.jpg"
]);
assert.equal(inventory.version, 1);
assert.equal(inventory.sourceDir, "D:/桌面/往年笔记");
assert.equal(inventory.files.length, 4);
assert.equal(inventory.files.filter((x) => x.kind === "original").length, 1);
assert.equal(inventory.files.filter((x) => x.kind === "contact-sheet").length, 1);
assert.ok(inventory.files.every((x) => x.reviewStatus === "pending"));
console.log("结果：手写资料清单分类测试通过");

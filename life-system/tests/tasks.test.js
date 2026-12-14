"use strict";

const assert = require("node:assert/strict");
const Tasks = require("../js/domain/tasks.js");

const legacy = [
  { id: "a-inbox", title: "收件", status: "inbox", source: "manual", note: "n" },
  { id: "a-next", title: "行动", status: "next", dueDate: "2026-10-30", source: "goal", sourceId: "g1" },
  { id: "a-done", title: "完成", status: "done", completedAt: "2026-10-20" },
  { id: "a-arch", title: "归档", status: "archived" }
];
const migrated = Tasks.migrateActions(legacy, [], "default");
assert.deepEqual(migrated.map(t => t.status), ["inbox", "todo", "done", "archived"]);
assert.equal(migrated[1].listId, "default");
assert.equal(migrated[1].sourceId, "g1");
assert.equal(migrated[0].note, "n");
assert.deepEqual(Tasks.migrateActions(legacy, migrated, "default"), migrated);
assert.equal(Tasks.inWeekRange("2026-10-25", "2026-10-25", 2), true);
assert.equal(Tasks.inWeekRange("2026-11-08", "2026-10-25", 2), false);
assert.equal(Tasks.weekStart("2026-10-25"), "2026-10-25");
assert.equal(Tasks.weekStart("2026-10-26"), "2026-10-25");
assert.deepEqual(Tasks.todayTasks([{id:"later",status:"todo",dueDate:"2026-11-01"},{id:"none",status:"todo",dueDate:""},{id:"inbox",status:"inbox"},{id:"overdue",status:"todo",dueDate:"2026-10-20"}],"2026-10-27").map(t=>t.id), ["overdue","none"]);
console.log("tasks tests passed");

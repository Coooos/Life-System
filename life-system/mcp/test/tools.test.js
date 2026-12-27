import test from 'node:test';
import assert from 'node:assert/strict';
import { stableToolNames } from './tool-contract.js';
import { toolDefinitions, executeTool } from '../src/tools.js';
import { Engine, Tasks, Points } from '../src/domain.js';

function fakeClient(initial = {}) {
  const state = structuredClone(initial);
  const calls = [];
  return {
    state, calls, baseUrl: 'http://127.0.0.1:8848',
    async getAll() { calls.push(['getAll']); return structuredClone(state); },
    async getCollection(key) { calls.push(['get', key]); return key in state ? structuredClone(state[key]) : undefined; },
    async saveCollection(key, value) { calls.push(['save', key]); state[key] = structuredClone(value); return { ok: true }; }
  };
}

function harness(initial) {
  const client = fakeClient(initial);
  const tools = toolDefinitions(client);
  const call = (name, args) => executeTool(tools.find((t) => t.name === name), args);
  const dataOf = (result) => {
    assert.ok(!result.isError, JSON.stringify(result.content));
    return result.structuredContent.data;
  };
  const errorOf = (result) => {
    assert.equal(result.isError, true);
    return JSON.parse(result.content[0].text).error;
  };
  return { client, tools, call, dataOf, errorOf };
}

const today = Engine.today();
const month = today.slice(0, 7);
const off = (n) => Engine.shiftDateDays(today, n);
const defaultLists = [{ id: 'default', name: '默认清单' }];
const dailyTask = (over = {}) => Object.assign({
  id: 'rec-daily', title: '每天喝水', listId: 'default', status: 'todo',
  dueDate: today, priority: 'none', note: '', source: 'manual',
  createdAt: today, completedAt: '', sortOrder: 0,
  schedType: 'daily', schedN: 1, active: true
}, over);

test('stable tool list, schemas and annotations', () => {
  const { tools } = harness({});
  assert.deepEqual(tools.map((t) => t.name).sort(), stableToolNames);
  assert.deepEqual(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name), ['life_query']);
  for (const t of tools.filter((t) => t.name.startsWith('life_delete_'))) {
    assert.equal(t.annotations.destructiveHint, true, t.name);
    assert.match(t.description, /删除/);
  }
  for (const t of tools) assert.ok(t.schema && typeof t.execute === 'function', t.name);
});

test('life_query rejects mismatched parameters before touching the client', async () => {
  const { call, errorOf, client } = harness({});
  const bad = [
    [{ type: 'overview', limit: 5 }, '不接受这些参数'],
    [{ type: 'task' }, '需要 id'],
    [{ type: 'habit_logs', habit_id: 'h1', status: 'done' }, '不接受这些参数'],
    [{ type: 'transactions', month: '2026-13' }, 'YYYY-MM'],
    [{ type: 'nope' }, 'Invalid enum value'],
    [{ type: 'tasks', status: 'open', limit: 0 }, 'greater than or equal']
  ];
  for (const [args, hint] of bad) {
    const error = errorOf(await call('life_query', args));
    assert.equal(error.code, 'validation_error', JSON.stringify(args));
    assert.match(error.message, new RegExp(hint), JSON.stringify(args));
  }
  assert.equal(client.calls.length, 0);
});

test('life_query overview summarises today, habits, goals, finance, weight, workouts and points', async () => {
  const { call, dataOf } = harness({
    habits: [{ id: 'h1', name: '早睡', active: true, archived: false, schedType: 'daily' }],
    habitLogs: { h1: { [today]: 'done' } },
    tasks: [
      { id: 't1', title: '到期未做', status: 'todo', dueDate: today, priority: 'high', sortOrder: 0 },
      { id: 't2', title: '未来任务', status: 'todo', dueDate: '2999-01-01', priority: 'none', sortOrder: 1 },
      { id: 't3', title: '已完成', status: 'done', dueDate: today, priority: 'none', sortOrder: 2 },
      { id: 't4', title: '无日期进行中', status: 'doing', dueDate: '', priority: 'low', sortOrder: 3 }
    ],
    goals: { [month]: [{ id: 'g1', text: '读一本书', prio: 'high', status: 'doing', rating: '', dueDate: '' }] },
    transactions: [
      { id: 'x1', date: today, type: 'out', category: '餐饮', amount: 25.5 },
      { id: 'x2', date: today, type: 'in', category: '工资', amount: 1000 },
      { id: 'x3', date: '2020-01-01', type: 'out', category: '其他', amount: 99 }
    ],
    budgets: { [month]: 3000 },
    bodyMetrics: [{ id: 'm1', date: '2020-01-01', weight: 80 }, { id: 'm2', date: today, weight: 78.5 }],
    workouts: [{ id: 'w1', date: today, minutes: 50 }, { id: 'w2', date: today, minutes: 30 }],
    pointLogs: [
      { id: 'p1', date: today, kind: 'earn', points: 10, source: 'checkin', ref: 'h1@' + today },
      { id: 'p2', date: '2020-01-01', kind: 'spend', points: 5, source: 'redeem', ref: 'r1' }
    ]
  });
  const data = dataOf(await call('life_query', { type: 'overview' }));
  assert.equal(data.today, today);
  assert.equal(data.month, month);
  assert.equal(data.today_tasks_total, 2);
  assert.deepEqual(data.today_tasks.map((t) => t.id).sort(), ['t1', 't4']);
  assert.deepEqual(data.today_habits, [{ id: 'h1', name: '早睡', done: true }]);
  assert.equal(data.today_habits_done, 1);
  assert.equal(data.month_goals[0].text, '读一本书');
  assert.deepEqual(data.month_finance, { income: 1000, expense: 25.5, net: 974.5, budget: 3000 });
  assert.deepEqual(data.latest_weight, { date: today, weight: 78.5 });
  assert.equal(data.workouts_this_week.count, 2);
  assert.equal(data.workouts_this_week.target, 3);
  assert.equal(data.points_balance, 5);
});

test('life_query overview works on a brand-new empty database', async () => {
  const { call, dataOf } = harness({});
  const data = dataOf(await call('life_query', { type: 'overview' }));
  assert.deepEqual(data.today_tasks, []);
  assert.deepEqual(data.today_habits, []);
  assert.equal(data.points_balance, 0);
});

test('life_query tasks filters, searches, sorts and limits', async () => {
  const tasks = [
    { id: 'a', title: '写周报', status: 'todo', dueDate: '2026-01-02', priority: 'none', sortOrder: 2 },
    { id: 'b', title: '买牛奶', status: 'doing', dueDate: '', priority: 'high', sortOrder: 1 },
    { id: 'c', title: '已归档', status: 'archived', dueDate: '', priority: 'none', sortOrder: 0 },
    { id: 'd', title: '周报终稿', status: 'done', dueDate: '2026-01-01', priority: 'none', sortOrder: 0, note: '周五前' }
  ];
  const { call, dataOf, errorOf } = harness({ tasks });
  const open = dataOf(await call('life_query', { type: 'tasks' }));
  assert.equal(open.total, 2);
  assert.deepEqual(open.items.map((t) => t.id), ['a', 'b']);

  const done = dataOf(await call('life_query', { type: 'tasks', status: 'done' }));
  assert.deepEqual(done.items.map((t) => t.id), ['d']);

  const searched = dataOf(await call('life_query', { type: 'tasks', status: 'all', q: '周报' }));
  assert.deepEqual(searched.items.map((t) => t.id), ['d', 'a']);

  const limited = dataOf(await call('life_query', { type: 'tasks', status: 'all', limit: 1 }));
  assert.equal(limited.total, 4);
  assert.equal(limited.items.length, 1);

  const one = dataOf(await call('life_query', { type: 'task', id: 'd' }));
  assert.equal(one.title, '周报终稿');

  const missing = await call('life_query', { type: 'task', id: 'zzz' });
  assert.equal(errorOf(missing).code, 'not_found');
});

test('life_query task_lists hides archived lists', async () => {
  const { call, dataOf } = harness({ taskLists: [{ id: 'default', name: '我的任务' }, { id: 'l2', name: '旧清单', archived: true }] });
  const data = dataOf(await call('life_query', { type: 'task_lists' }));
  assert.deepEqual(data.items.map((l) => l.id), ['default']);
});

test('life_query habits and habit_logs use the same schedule logic as the app', async () => {
  const { call, dataOf, errorOf } = harness({
    habits: [
      { id: 'h1', name: '跑步', active: true, archived: false, schedType: 'daily' },
      { id: 'h2', name: '旧习惯', active: false, archived: true }
    ],
    habitLogs: { h1: { '2026-03-01': true, '2026-03-02': 'miss', '2026-03-03': 'done' } }
  });
  const habits = dataOf(await call('life_query', { type: 'habits' }));
  assert.equal(habits.items.length, 1);
  assert.equal(habits.items[0].id, 'h1');
  assert.equal(habits.items[0].schedule, '每天');
  assert.equal(habits.items[0].done_today, false);

  const all = dataOf(await call('life_query', { type: 'habits', include_archived: true }));
  assert.equal(all.items.length, 2);

  const logs = dataOf(await call('life_query', { type: 'habit_logs', habit_id: 'h1', month: '2026-03' }));
  assert.deepEqual(logs.done, ['2026-03-01', '2026-03-03']);
  assert.deepEqual(logs.missed, ['2026-03-02']);

  const missing = await call('life_query', { type: 'habit_logs', habit_id: 'zzz' });
  assert.equal(errorOf(missing).code, 'not_found');
});

test('life_query transactions and goals summarise by month', async () => {
  const { call, dataOf } = harness({
    transactions: [
      { id: 'x1', date: '2026-05-01', type: 'out', category: '餐饮', amount: 10.1 },
      { id: 'x2', date: '2026-05-02', type: 'out', category: '交通', amount: 20.2 },
      { id: 'x3', date: '2026-05-03', type: 'in', category: '工资', amount: 100 },
      { id: 'x4', date: '2026-06-01', type: 'out', category: '其他', amount: 50 }
    ],
    budgets: { '2026-05': 500 },
    goals: { '2026-05': [{ id: 'g1', text: '月目标' }] }
  });
  const tx = dataOf(await call('life_query', { type: 'transactions', month: '2026-05' }));
  assert.deepEqual(tx.summary, { income: 100, expense: 30.3, net: 69.7, budget: 500 });
  assert.equal(tx.total, 3);
  assert.deepEqual(tx.items.map((t) => t.id), ['x3', 'x2', 'x1']);

  const out = dataOf(await call('life_query', { type: 'transactions', month: '2026-05', flow: 'out', limit: 1 }));
  assert.equal(out.total, 2);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].id, 'x2');

  const goals = dataOf(await call('life_query', { type: 'goals', month: '2026-05' }));
  assert.equal(goals.items[0].text, '月目标');
});

test('life_query body_metrics / workouts / points / anniversaries read newest first', async () => {
  const { call, dataOf } = harness({
    bodyMetrics: [{ id: 'm1', date: '2026-01-01', weight: 80 }, { id: 'm2', date: '2026-02-01', weight: 79 }],
    workouts: [{ id: 'w1', date: '2026-01-01', minutes: 30 }, { id: 'w2', date: '2026-02-01', minutes: 40 }],
    pointLogs: [{ id: 'p1', date: '2026-01-01', kind: 'earn', points: 5 }, { id: 'p2', date: '2026-02-01', kind: 'earn', points: 6 }],
    anniversaries: [{ id: 'a1', name: '纪念日' }]
  });
  assert.deepEqual(dataOf(await call('life_query', { type: 'body_metrics' })).items.map((m) => m.id), ['m2', 'm1']);
  assert.equal(dataOf(await call('life_query', { type: 'workouts', limit: 1 })).items[0].id, 'w2');
  assert.equal(dataOf(await call('life_query', { type: 'points' })).balance, 11);
  assert.equal(dataOf(await call('life_query', { type: 'anniversaries' })).items[0].name, '纪念日');
});

test('life_create_task appends a task with app-compatible fields', async () => {
  const { call, dataOf, client, errorOf } = harness({ tasks: [], taskLists: [{ id: 'default', name: '我的任务' }] });
  const task = dataOf(await call('life_create_task', { title: '  写周报  ', priority: 'high', due_date: '2026-12-20', note: ' 周五前 ' }));
  assert.equal(task.title, '写周报');
  assert.equal(task.listId, 'default');
  assert.equal(task.status, 'todo');
  assert.equal(task.dueDate, '2026-12-20');
  assert.equal(task.priority, 'high');
  assert.equal(task.note, '周五前');
  assert.equal(task.source, 'mcp');
  assert.equal(task.createdAt, today);
  assert.equal(task.completedAt, '');
  assert.equal(client.state.tasks.length, 1);
  assert.equal(client.state.tasks[0].id, task.id);

  const unknownList = errorOf(await call('life_create_task', { title: 'x', list_id: 'nope' }));
  assert.equal(unknownList.code, 'not_found');
  assert.equal(client.state.tasks.length, 1);

  const bad = errorOf(await call('life_create_task', { title: 'x', due_date: '2026-02-30' }));
  assert.equal(bad.code, 'validation_error');
});

test('life_update_task patches only provided fields and keeps completedAt consistent', async () => {
  const { call, dataOf, client, errorOf } = harness({
    tasks: [{ id: 't1', title: '旧标题', listId: 'default', status: 'todo', dueDate: '2026-01-01', priority: 'none', note: '', source: 'manual', createdAt: '2026-01-01', completedAt: '', sortOrder: 0 }],
    taskLists: [{ id: 'default', name: '我的任务' }]
  });
  const done = dataOf(await call('life_update_task', { id: 't1', patch: { status: 'done', title: '新标题' } }));
  assert.equal(done.title, '新标题');
  assert.equal(done.status, 'done');
  assert.equal(done.completedAt, today);
  assert.equal(done.dueDate, '2026-01-01');

  const reopened = dataOf(await call('life_update_task', { id: 't1', patch: { status: 'todo', due_date: '' } }));
  assert.equal(reopened.completedAt, '');
  assert.equal(reopened.dueDate, '');

  assert.equal(errorOf(await call('life_update_task', { id: 't1', patch: {} })).code, 'validation_error');
  assert.equal(errorOf(await call('life_update_task', { id: 'zzz', patch: { title: 'x' } })).code, 'not_found');
  assert.equal(errorOf(await call('life_update_task', { id: 't1', patch: { list_id: 'missing' } })).code, 'not_found');
  assert.equal(client.state.tasks.length, 1);
});

test('life_complete_task is idempotent and life_delete_task removes the row', async () => {
  const { call, dataOf, client, errorOf } = harness({
    tasks: [{ id: 't1', title: '任务', status: 'todo', dueDate: '', priority: 'none', completedAt: '', sortOrder: 0 }]
  });
  const first = dataOf(await call('life_complete_task', { id: 't1' }));
  assert.equal(first.status, 'done');
  assert.equal(first.completedAt, today);
  const savesAfterFirst = client.calls.filter((c) => c[0] === 'save').length;
  const second = dataOf(await call('life_complete_task', { id: 't1' }));
  assert.equal(second.completedAt, today);
  assert.equal(client.calls.filter((c) => c[0] === 'save').length, savesAfterFirst);

  const deleted = dataOf(await call('life_delete_task', { id: 't1' }));
  assert.deepEqual(deleted, { deleted: 't1' });
  assert.equal(client.state.tasks.length, 0);
  assert.equal(errorOf(await call('life_delete_task', { id: 't1' })).code, 'not_found');
});

test('recurring task: create normalises schedule; complete writes taskLogs instead of status=done', async () => {
  const { call, dataOf, client, errorOf } = harness({ tasks: [], taskLogs: {} });
  const created = dataOf(await call('life_create_task', { title: '剪头发', due_date: today, note: 'XX理发店 19:00', schedule_type: 'monthly' }));
  assert.equal(created.schedType, 'monthly');
  assert.equal(created.schedN, 1);
  assert.equal(created.active, true);
  assert.equal(created.status, 'todo');
  const done = dataOf(await call('life_complete_task', { id: created.id }));
  assert.equal(done.status, 'todo');
  assert.equal(done.doneToday, today);
  assert.equal(client.state.taskLogs[created.id][today], true);
  assert.equal(client.state.tasks[0].status, 'todo');
  const saves = client.calls.filter((c) => c[0] === 'save').length;
  const again = dataOf(await call('life_complete_task', { id: created.id }));
  assert.equal(again.doneToday, today);
  assert.equal(client.calls.filter((c) => c[0] === 'save').length, saves);

  const weekly = dataOf(await call('life_create_task', { title: '给家里打电话', schedule_type: 'weekly', schedule_n: 1 }));
  assert.equal(weekly.schedType, 'weekly');
  assert.equal(weekly.schedN, 1);
  assert.equal(weekly.dueDate, today, '周期任务不传日期 → 以今天为锚点');
  const patched = dataOf(await call('life_update_task', { id: created.id, patch: { schedule_type: 'everyN', schedule_n: 30 } }));
  assert.equal(patched.schedType, 'everyN');
  assert.equal(patched.schedN, 30);

  const wd = ((new Date(today + 'T00:00:00').getDay() + 6) % 7) + 1; // 1=周一…7=周日
  const weeklyOn = dataOf(await call('life_create_task', { title: '固定星期电话', due_date: today, schedule_type: 'weeklyOn', schedule_n: wd }));
  assert.equal(weeklyOn.schedType, 'weeklyOn');
  assert.equal(weeklyOn.schedN, wd);
  const otherWd = (wd % 7) + 1;
  const offDay = dataOf(await call('life_create_task', { title: '别的星期', due_date: today, schedule_type: 'weeklyOn', schedule_n: otherWd }));
  const restErr = errorOf(await call('life_complete_task', { id: offDay.id }));
  assert.equal(restErr.code, 'validation_error', '固定日任务非排程日不能记为今天完成');
  assert.equal(client.state.taskLogs[offDay.id], undefined);
});

test('recurring task: status can only be todo or archived (done / inbox / doing would hide it everywhere)', async () => {
  const { call, dataOf, client, errorOf } = harness({
    tasks: [
      { id: 'rec', title: '剪头发', status: 'todo', dueDate: today, schedType: 'monthly', schedN: 1, active: true, completedAt: '', sortOrder: 0 },
      { id: 'dirty', title: '脏数据', status: 'done', completedAt: '2026-01-01', dueDate: today, schedType: 'weeklyOn', schedN: 3, active: true, sortOrder: 1 },
      { id: 'once', title: '单次', status: 'todo', dueDate: today, completedAt: '', sortOrder: 2 }
    ],
    taskLists: [{ id: 'default', name: '我的任务' }],
    taskLogs: {}
  });

  for (const bad of ['done', 'inbox', 'doing']) {
    const err = errorOf(await call('life_update_task', { id: 'rec', patch: { status: bad } }));
    assert.equal(err.code, 'validation_error', bad);
    assert.match(err.message, /周期任务/, bad);
  }
  assert.equal(client.state.tasks[0].status, 'todo', '被拒绝的写入不能落库');
  assert.equal(client.calls.filter((c) => c[0] === 'save').length, 0, '拒绝时一次都不写库');

  const archived = dataOf(await call('life_update_task', { id: 'rec', patch: { status: 'archived' } }));
  assert.equal(archived.status, 'archived');
  const back = dataOf(await call('life_update_task', { id: 'rec', patch: { status: 'todo' } }));
  assert.equal(back.status, 'todo');

  const dirtyNote = errorOf(await call('life_update_task', { id: 'dirty', patch: { note: 'x' } }));
  assert.equal(dirtyNote.code, 'validation_error', '脏数据任务改别的字段也要先修状态');
  assert.match(dirtyNote.message, /脏数据/);
  const healed = dataOf(await call('life_update_task', { id: 'dirty', patch: { status: 'todo' } }));
  assert.equal(healed.status, 'todo');
  assert.equal(healed.completedAt, '');

  const once = dataOf(await call('life_update_task', { id: 'once', patch: { status: 'done' } }));
  assert.equal(once.status, 'done', '单次任务照旧可以完成');

  const converted = dataOf(await call('life_update_task', { id: 'once', patch: { schedule_type: 'weekly', schedule_n: 2 } }));
  assert.equal(converted.status, 'todo', '单次已完成改成周期 → 回到 todo');
  assert.equal(converted.completedAt, '');
  const conflict = errorOf(await call('life_update_task', { id: 'once', patch: { status: 'done' } }));
  assert.equal(conflict.code, 'validation_error', '改成周期后不能再打 done');
});

test('recurring task: changing effective schedule clears old taskLogs; same schedule keeps them; invalid patch never clears', async () => {
  const { call, dataOf, client, errorOf } = harness({
    tasks: [
      { id: 'd1', title: '每天喝水', status: 'todo', dueDate: today, schedType: 'daily', schedN: 1, active: true, completedAt: '', sortOrder: 0 },
      { id: 'w1', title: '每周电话', status: 'todo', dueDate: today, schedType: 'weekly', schedN: 1, active: true, completedAt: '', sortOrder: 1 },
      { id: 'n1', title: '每天跑步', status: 'todo', dueDate: today, schedType: 'daily', schedN: 1, active: true, completedAt: '', sortOrder: 2 }
    ],
    taskLogs: {
      d1: { [today]: true },
      w1: { [today]: true },
      n1: { [today]: true }
    }
  });
  const logsSaves = () => client.calls.filter((c) => c[0] === 'save' && c[1] === 'taskLogs').length;

  /* daily 今天已完成 → 改 weekly（换类型取默认 N=1）：旧日志整桶删除，任务重新 due、可再次完成 */
  assert.equal(Tasks.recurState(client.state.tasks[0], client.state.taskLogs.d1, today).state, 'done', '前置：daily 今天已完成');
  const changed = dataOf(await call('life_update_task', { id: 'd1', patch: { schedule_type: 'weekly' } }));
  assert.equal(changed.schedType, 'weekly');
  assert.equal(changed.schedN, 1);
  assert.equal(client.state.taskLogs.d1, undefined, '改排程类型后旧 taskLogs 整桶删除');
  const afterChange = Tasks.recurState(client.state.tasks[0], client.state.taskLogs.d1 || {}, today);
  assert.equal(afterChange.state, 'due', '清日志后 weekly 本周 0/1 重新 due');
  assert.equal(afterChange.weekDone, 0);
  assert.equal(afterChange.weekTarget, 1);
  const reDone = dataOf(await call('life_complete_task', { id: 'd1' }));
  assert.equal(reDone.doneToday, today, '清日志后可再次完成');
  assert.equal(client.state.taskLogs.d1[today], true);

  /* 同有效排程重复 patch（weekly 再 weekly、同 N）：不清日志、不额外写 taskLogs */
  const savesBeforeSame = logsSaves();
  const same = dataOf(await call('life_update_task', { id: 'd1', patch: { schedule_type: 'weekly', schedule_n: 1 } }));
  assert.equal(same.schedType, 'weekly');
  assert.equal(client.state.taskLogs.d1[today], true, '同值重复设置不清日志');
  assert.equal(logsSaves(), savesBeforeSame, '同值排程不写 taskLogs');

  /* weekly n=1 本周已完成 1 次（打满 done）→ 改 n=2：日志清空，本周 0/2 重新 due（不是 rest/done） */
  assert.equal(Tasks.recurState(client.state.tasks[1], client.state.taskLogs.w1, today).state, 'done', '前置：weekly 1/1 今天已完成');
  const w2 = dataOf(await call('life_update_task', { id: 'w1', patch: { schedule_n: 2 } }));
  assert.equal(w2.schedType, 'weekly');
  assert.equal(w2.schedN, 2);
  assert.equal(client.state.taskLogs.w1, undefined, 'weekly 名额参数变化 → 旧日志清空');
  const wState = Tasks.recurState(client.state.tasks[1], client.state.taskLogs.w1 || {}, today);
  assert.equal(wState.state, 'due', 'n=1 改 n=2 后本周 0/2 due，而非 2/2 rest');
  assert.equal(wState.weekDone, 0);
  assert.equal(wState.weekTarget, 2);

  /* 周期 → 单次（none）同样清空旧日志 */
  const toNone = dataOf(await call('life_update_task', { id: 'n1', patch: { schedule_type: 'none' } }));
  assert.equal(toNone.schedType, 'none');
  assert.equal(toNone.schedN, 0);
  assert.equal(client.state.taskLogs.n1, undefined, '周期改单次也清空旧 taskLogs');

  /* 非法 status 的 validation_error 在任何写库前失败：不清日志、不写库 */
  client.state.taskLogs.w1 = { [today]: true };
  const savesBeforeBad = client.calls.filter((c) => c[0] === 'save').length;
  const bad = errorOf(await call('life_update_task', { id: 'w1', patch: { status: 'done' } }));
  assert.equal(bad.code, 'validation_error');
  assert.equal(client.state.taskLogs.w1[today], true, 'validation 失败不清日志');
  assert.equal(client.calls.filter((c) => c[0] === 'save').length, savesBeforeBad, 'validation 失败不写库');
});

test('P1⑥ 三层校验统一：create/update schedule_n 按类型范围严格拒绝，合法边界与换类型默认通过', async () => {
  /* ---- create：越界整数拒绝且不写库、不新增 ---- */
  for (const [ty, n] of [['everyN', 1], ['weekly', 8], ['weeklyOn', 0], ['monthly', 13]]) {
    const h = harness({ tasks: [] });
    const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
    const err = h.errorOf(await h.call('life_create_task', { title: '越界', schedule_type: ty, schedule_n: n }));
    assert.equal(err.code, 'validation_error', `${ty}=${n} 应 validation_error`);
    assert.match(err.message, /schedule_n/, `${ty}=${n} 错误信息指向 schedule_n`);
    assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, `${ty}=${n} 不写库`);
    assert.equal(h.client.state.tasks.length, 0, `${ty}=${n} 不新增任务`);
  }
  /* 小数被 zod int 拦下，同样 validation_error 且不写库 */
  const floatH = harness({ tasks: [] });
  const floatErr = floatH.errorOf(await floatH.call('life_create_task', { title: '小数', schedule_type: 'everyN', schedule_n: 1.5 }));
  assert.equal(floatErr.code, 'validation_error');
  assert.equal(floatH.client.state.tasks.length, 0);

  /* ---- create：各类型合法边界通过 ---- */
  for (const [ty, n] of [['everyN', 2], ['everyN', 365], ['weekly', 1], ['weekly', 7], ['weeklyOn', 1], ['weeklyOn', 7], ['monthly', 1], ['monthly', 12]]) {
    const h = harness({ tasks: [] });
    const item = h.dataOf(await h.call('life_create_task', { title: '合法', schedule_type: ty, schedule_n: n }));
    assert.equal(item.schedType, ty);
    assert.equal(item.schedN, n);
  }

  /* ---- update：越界 n 拒绝，tasks / taskLogs 不变、不清旧日志 ---- */
  const seed = { tasks: [dailyTask({ id: 'w1', schedType: 'weekly', schedN: 1, dueDate: today })], taskLogs: { w1: { [today]: true } } };
  for (const n of [0, 8, 13]) {
    const h = harness(structuredClone(seed));
    const beforeTasks = structuredClone(h.client.state.tasks);
    const beforeLogs = structuredClone(h.client.state.taskLogs);
    const err = h.errorOf(await h.call('life_update_task', { id: 'w1', patch: { schedule_type: 'weekly', schedule_n: n } }));
    assert.equal(err.code, 'validation_error', `update weekly n=${n} 拒绝`);
    assert.match(err.message, /schedule_n/);
    assert.deepEqual(h.client.state.tasks, beforeTasks, `update weekly n=${n} tasks 不变`);
    assert.deepEqual(h.client.state.taskLogs, beforeLogs, `update weekly n=${n} taskLogs 不变`);
  }
  /* 同类型合法边界通过 */
  const okUp = harness(structuredClone(seed));
  const updated = okUp.dataOf(await okUp.call('life_update_task', { id: 'w1', patch: { schedule_n: 7 } }));
  assert.equal(updated.schedType, 'weekly');
  assert.equal(updated.schedN, 7);

  /* ---- update：只换类型不传 n → 新类型默认 N（weeklyOn=3 → monthly=1，与 UI 对齐） ---- */
  const h2 = harness({ tasks: [dailyTask({ id: 'w2', schedType: 'weeklyOn', schedN: 3, dueDate: today })], taskLogs: { w2: { [today]: true } } });
  const switched = h2.dataOf(await h2.call('life_update_task', { id: 'w2', patch: { schedule_type: 'monthly' } }));
  assert.equal(switched.schedType, 'monthly');
  assert.equal(switched.schedN, 1, '换类型不传 n 走新类型 def');

  /* ---- update：周期 status=dirty 仍拒（P0① 不回归），不写库、不清日志 ---- */
  const h3 = harness({ tasks: [dailyTask({ id: 'w3', schedType: 'weekly', schedN: 1 })], taskLogs: { w3: { [today]: true } } });
  const savesBefore = h3.client.calls.filter((c) => c[0] === 'save').length;
  const dirty = h3.errorOf(await h3.call('life_update_task', { id: 'w3', patch: { status: 'done' } }));
  assert.equal(dirty.code, 'validation_error');
  assert.equal(h3.client.calls.filter((c) => c[0] === 'save').length, savesBefore, 'dirty status 不写库');
  assert.equal(h3.client.state.taskLogs.w3[today], true);
});

test('recurring task: paused / archived cannot be completed; active toggles lifecycle and archived + active=true restores', async () => {
  const { call, dataOf, client, errorOf } = harness({
    tasks: [
      { id: 'rec', title: '每天喝水', status: 'todo', dueDate: today, schedType: 'daily', schedN: 1, active: true, completedAt: '', sortOrder: 0 },
      { id: 'once', title: '单次', status: 'todo', dueDate: today, completedAt: '', sortOrder: 1 }
    ],
    taskLogs: {}
  });
  const saves = () => client.calls.filter((c) => c[0] === 'save').length;

  /* 暂停：active=false，status 仍是 todo */
  const paused = dataOf(await call('life_update_task', { id: 'rec', patch: { active: false } }));
  assert.equal(paused.active, false);
  assert.equal(paused.status, 'todo');
  const savesAfterPause = saves();
  const errPaused = errorOf(await call('life_complete_task', { id: 'rec' }));
  assert.equal(errPaused.code, 'validation_error');
  assert.match(errPaused.message, /已暂停/);
  assert.match(errPaused.message, /active: true/);
  assert.equal(client.state.taskLogs.rec, undefined, '已暂停不写 taskLogs');
  assert.equal(saves(), savesAfterPause, '拒绝时一次都不写库');

  /* 重新启用后才能记完成 */
  const enabled = dataOf(await call('life_update_task', { id: 'rec', patch: { active: true } }));
  assert.equal(enabled.active, true);
  const done = dataOf(await call('life_complete_task', { id: 'rec' }));
  assert.equal(done.doneToday, today);
  assert.equal(client.state.taskLogs.rec[today], true);

  /* 归档：即使今天已有完成记录、调用也应被拒（归档后不再接受完成调用） */
  const archived = dataOf(await call('life_update_task', { id: 'rec', patch: { status: 'archived' } }));
  assert.equal(archived.status, 'archived');
  const savesAfterArchive = saves();
  const errArchived = errorOf(await call('life_complete_task', { id: 'rec' }));
  assert.equal(errArchived.code, 'validation_error');
  assert.match(errArchived.message, /已归档/);
  assert.equal(saves(), savesAfterArchive, '已归档拒绝时一次都不写库');

  /* 归档 + active=true = 恢复并启用（与界面「启用周期任务」一致） */
  const restored = dataOf(await call('life_update_task', { id: 'rec', patch: { active: true } }));
  assert.equal(restored.status, 'todo');
  assert.equal(restored.active, true);
  const savesAfterRestore = saves();
  const again = dataOf(await call('life_complete_task', { id: 'rec' }));
  assert.equal(again.doneToday, today);
  assert.equal(saves(), savesAfterRestore, '已记录过今天 → 幂等不写库');

  /* 显式 status=archived 优先于 active=true（不静默改回 todo） */
  client.state.tasks[0].status = 'archived';
  const kept = dataOf(await call('life_update_task', { id: 'rec', patch: { status: 'archived', active: true } }));
  assert.equal(kept.status, 'archived');
  assert.equal(kept.active, true);

  /* 单次任务没有 active，传了就拒、不写库 */
  const savesBeforeOnce = saves();
  const onceActive = errorOf(await call('life_update_task', { id: 'once', patch: { active: false } }));
  assert.equal(onceActive.code, 'validation_error');
  assert.match(onceActive.message, /不是周期任务/);
  assert.equal(saves(), savesBeforeOnce);
  assert.equal(client.state.tasks[1].active, undefined);
});

test('life_checkin_habit writes the log, awards the checkin point once, and uncheckin only removes the log', async () => {
  const { call, dataOf, client, errorOf } = harness({
    habits: [
      { id: 'h1', name: '跑步', active: true, archived: false },
      { id: 'h2', name: '归档了', active: false, archived: true },
      { id: 'h3', name: '停用了', active: false, archived: false }
    ],
    habitLogs: {},
    pointLogs: []
  });

  const first = dataOf(await call('life_checkin_habit', { habit_id: 'h1' }));
  assert.equal(first.done, true);
  assert.equal(first.changed, true);
  assert.equal(first.point_awarded, true);
  assert.equal(client.state.habitLogs.h1[today], true);
  assert.equal(client.state.pointLogs.length, 1);
  assert.equal(client.state.pointLogs[0].source, 'checkin');
  assert.equal(client.state.pointLogs[0].ref, `h1@${today}`);

  const again = dataOf(await call('life_checkin_habit', { habit_id: 'h1' }));
  assert.equal(again.changed, false);
  assert.equal(again.point_awarded, false);
  assert.equal(client.state.pointLogs.length, 1);

  assert.equal(errorOf(await call('life_checkin_habit', { habit_id: 'h2' })).code, 'habit_archived');
  assert.equal(errorOf(await call('life_checkin_habit', { habit_id: 'h3' })).code, 'habit_inactive');
  assert.equal(errorOf(await call('life_checkin_habit', { habit_id: 'nope' })).code, 'not_found');
  assert.equal(errorOf(await call('life_checkin_habit', { habit_id: 'h1', date: '2999-01-01' })).code, 'validation_error');

  const off = dataOf(await call('life_uncheckin_habit', { habit_id: 'h1' }));
  assert.equal(off.changed, true);
  assert.equal(off.done, false);
  assert.equal(client.state.habitLogs.h1[today], undefined);
  assert.equal(client.state.pointLogs.length, 1, '取消打卡不回收积分（与界面一致）');

  const offAgain = dataOf(await call('life_uncheckin_habit', { habit_id: 'h1' }));
  assert.equal(offAgain.changed, false);
});

test('life_log_transaction appends a transaction and life_delete_transaction removes it', async () => {
  const { call, dataOf, client, errorOf } = harness({ transactions: [] });
  const tx = dataOf(await call('life_log_transaction', { type: 'out', amount: 12.5, category: '餐饮', note: ' 午饭 ' }));
  assert.equal(tx.type, 'out');
  assert.equal(tx.amount, 12.5);
  assert.equal(tx.category, '餐饮');
  assert.equal(tx.date, today);
  assert.equal(tx.note, '午饭');
  assert.equal(tx.review_verdict, '');
  assert.equal(tx.review_score, null);
  assert.equal(client.state.transactions.length, 1);

  const defaults = dataOf(await call('life_log_transaction', { type: 'in', amount: 1 }));
  assert.equal(defaults.category, '其他');

  assert.equal(errorOf(await call('life_log_transaction', { type: 'out', amount: -1 })).code, 'validation_error');
  assert.equal(errorOf(await call('life_log_transaction', { type: 'out', amount: 1, date: '2026-02-30' })).code, 'validation_error');
  assert.equal(client.state.transactions.length, 2);

  dataOf(await call('life_delete_transaction', { id: tx.id }));
  assert.equal(client.state.transactions.length, 1);
  assert.equal(errorOf(await call('life_delete_transaction', { id: tx.id })).code, 'not_found');
});

test('life_log_body_metric upserts per date and awards the weigh point only once', async () => {
  const { call, dataOf, client } = harness({ bodyMetrics: [], pointLogs: [] });
  const first = dataOf(await call('life_log_body_metric', { weight: 78.2 }));
  assert.equal(first.replaced, false);
  assert.equal(first.point_awarded, true);
  const id = first.record.id;
  assert.equal(first.record.date, today);
  assert.equal(first.record.bodyFat, null);
  assert.equal(client.state.bodyMetrics.length, 1);

  const second = dataOf(await call('life_log_body_metric', { weight: 77.9, body_fat: 18, waist: 82 }));
  assert.equal(second.replaced, true);
  assert.equal(second.point_awarded, false);
  assert.equal(second.record.id, id);
  assert.equal(client.state.bodyMetrics.length, 1);
  assert.equal(client.state.bodyMetrics[0].weight, 77.9);
  assert.equal(client.state.bodyMetrics[0].bodyFat, 18);
  assert.equal(client.state.pointLogs.length, 1);
  assert.equal(client.state.pointLogs[0].source, 'healthWeigh');
});

test('life_log_workout appends workouts and awards weekly-target points when the week is met', async () => {
  const { call, dataOf, client } = harness({ workouts: [], pointLogs: [] });
  const results = [];
  for (let i = 0; i < 3; i++) results.push(dataOf(await call('life_log_workout', { minutes: 40, type: '推', rpe: 8 })));
  assert.equal(client.state.workouts.length, 3);
  assert.equal(results[0].week_count, 1);
  assert.equal(results[1].week_count, 2);
  assert.equal(results[2].week_count, 3);
  assert.ok(results[2].points_awarded > results[1].points_awarded, '第三练触发周达标积分');
  const sources = client.state.pointLogs.map((p) => p.source);
  assert.ok(sources.includes('healthWorkout'));
  assert.ok(sources.includes('healthWeek'));
  assert.equal(client.state.workouts[0].type, '推');
  assert.equal(client.state.workouts[0].rpe, 8);
});

test('recurring anchor: due_date cannot be cleared or moved to the past for fixed-day schedules', async () => {
  const yesterday = Engine.shiftDateDays(today, -1);
  const future = Engine.shiftDateDays(today, 5);
  const oldPast = Engine.shiftDateDays(today, -40);
  const monthly = (over = {}) => Object.assign({
    id: 'rec-monthly', title: '每月锚点', listId: 'default', status: 'todo',
    dueDate: oldPast, priority: 'none', note: '', source: 'manual',
    createdAt: Engine.shiftDateDays(oldPast, -34), completedAt: '', sortOrder: 1,
    schedType: 'monthly', schedN: 1, active: true
  }, over);
  const lists = [{ id: 'default', name: '默认清单' }];
  const saves = (h) => h.client.calls.filter((c) => c[0] === 'save').length;

  /* 1. 周期任务 due_date:'' → validation_error，无 save、原值不变 */
  {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const before = h.client.state.tasks[0].dueDate;
    const err = h.errorOf(await h.call('life_update_task', { id: 'rec-monthly', patch: { due_date: '' } }));
    assert.equal(err.code, 'validation_error');
    assert.match(err.message, /不能为空/);
    assert.equal(saves(h), 0, '拒绝时一次都不写库');
    assert.equal(h.client.state.tasks[0].dueDate, before, '原锚点不变');
  }

  /* 2. 既有 monthly（旧锚点在过去）改到昨天 → past 拒绝，不写库 */
  {
    const h = harness({ tasks: [monthly()], taskLists: lists });
    const before = h.client.state.tasks[0].dueDate;
    const err = h.errorOf(await h.call('life_update_task', { id: 'rec-monthly', patch: { due_date: yesterday } }));
    assert.equal(err.code, 'validation_error');
    assert.match(err.message, /过去/);
    assert.equal(saves(h), 0);
    assert.equal(h.client.state.tasks[0].dueDate, before);
  }

  /* 3. 改到今天（边界）与未来 → 允许并落库 */
  {
    const hToday = harness({ tasks: [monthly()], taskLists: lists });
    const dToday = hToday.dataOf(await hToday.call('life_update_task', { id: 'rec-monthly', patch: { due_date: today } }));
    assert.equal(dToday.dueDate, today);
    assert.equal(hToday.client.state.tasks[0].dueDate, today);

    const hFuture = harness({ tasks: [monthly()], taskLists: lists });
    const dFuture = hFuture.dataOf(await hFuture.call('life_update_task', { id: 'rec-monthly', patch: { due_date: future } }));
    assert.equal(dFuture.dueDate, future);
    assert.equal(hFuture.client.state.tasks[0].dueDate, future);
  }

  /* 4. 传入与当前相同的旧锚点日期（即使在过去）→ 视为无变化，不拦 */
  {
    const h = harness({ tasks: [monthly({ dueDate: oldPast })], taskLists: lists });
    const data = h.dataOf(await h.call('life_update_task', { id: 'rec-monthly', patch: { due_date: oldPast } }));
    assert.equal(data.dueDate, oldPast);
    assert.equal(h.client.state.tasks[0].dueDate, oldPast);
  }

  /* 5. daily 滚动型改到过去允许（固定日守卫不误伤 daily / weekly） */
  {
    const h = harness({ tasks: [monthly({ id: 'rec-daily', schedType: 'daily', schedN: 1, dueDate: today })], taskLists: lists });
    const data = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { due_date: oldPast } }));
    assert.equal(data.dueDate, oldPast);
  }

  /* 6. 单次任务清空日期仍允许 */
  {
    const once = { id: 'once', title: '单次', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0 };
    const h = harness({ tasks: [once], taskLists: lists });
    const data = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { due_date: '' } }));
    assert.equal(data.dueDate, '');
    assert.equal(h.client.state.tasks[0].dueDate, '');
  }
});

/* ===================== P1① 结束重复 end_date + 单次例外 exception（MCP 层） ===================== */

test('life_create_task: 周期任务可带 end_date，不传为空；单次带 end_date 拒绝且不写库', async () => {
  const h = harness({ tasks: [], taskLists: defaultLists });
  const created = h.dataOf(await h.call('life_create_task', { title: '每天运动', schedule_type: 'daily', due_date: today, end_date: off(10) }));
  assert.equal(created.endDate, off(10));
  assert.equal(h.client.state.tasks[0].endDate, off(10));

  const noEnd = h.dataOf(await h.call('life_create_task', { title: '每天阅读', schedule_type: 'daily' }));
  assert.equal(noEnd.endDate, '');

  const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
  const err = h.errorOf(await h.call('life_create_task', { title: '单次却带结束日', end_date: off(5) }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /单次任务/);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore);
  assert.equal(h.client.state.tasks.length, 2);
});

test('life_create_task: end_date 早于周期起始日拒绝且不写库', async () => {
  const h = harness({ tasks: [], taskLists: defaultLists });
  const err = h.errorOf(await h.call('life_create_task', { title: 'x', schedule_type: 'daily', due_date: today, end_date: off(-1) }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /不能早于周期起始日/);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
  assert.equal(h.client.state.tasks.length, 0);
});

test('life_update_task: 周期任务 end_date 可设置与清空', async () => {
  const h = harness({ tasks: [dailyTask()], taskLists: defaultLists });
  const set = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { end_date: off(10) } }));
  assert.equal(set.endDate, off(10));
  const clear = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { end_date: '' } }));
  assert.equal(clear.endDate, '');
});

test('life_update_task: 单次任务设非空 end_date 拒绝且不写库', async () => {
  const once = { id: 'once', title: '单次', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0 };
  const h = harness({ tasks: [once], taskLists: defaultLists });
  const err = h.errorOf(await h.call('life_update_task', { id: 'once', patch: { end_date: off(3) } }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /单次任务/);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
  assert.equal(h.client.state.tasks[0].endDate, undefined);
});

test('life_update_task: 周期 end_date 早于 dueDate 拒绝', async () => {
  const h = harness({ tasks: [dailyTask({ dueDate: today })], taskLists: defaultLists });
  const err = h.errorOf(await h.call('life_update_task', { id: 'rec-daily', patch: { end_date: off(-1) } }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /不能早于周期起始日/);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
});

test('life_update_task: due_date 改到 end_date 之后报 past_end；更早/同日可过', async () => {
  const h = harness({ tasks: [dailyTask({ endDate: off(5) })], taskLists: defaultLists });
  const err = h.errorOf(await h.call('life_update_task', { id: 'rec-daily', patch: { due_date: off(10) } }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /不能晚于结束重复日期/);
  assert.equal(h.client.state.tasks[0].dueDate, today, '被拒后锚点不变');

  const earlier = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { due_date: off(-3) } }));
  assert.equal(earlier.dueDate, off(-3));
  const same = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { due_date: off(-3) } }));
  assert.equal(same.dueDate, off(-3));
});

test('life_update_task: schedule_type 改 none 自动清空 endDate；同 patch 空串允许、非空拒绝', async () => {
  const h1 = harness({ tasks: [dailyTask({ endDate: off(10) })], taskLists: defaultLists });
  const toNone = h1.dataOf(await h1.call('life_update_task', { id: 'rec-daily', patch: { schedule_type: 'none' } }));
  assert.equal(toNone.schedType, 'none');
  assert.equal(toNone.endDate, '');

  const h2 = harness({ tasks: [dailyTask({ endDate: off(10) })], taskLists: defaultLists });
  const withEmpty = h2.dataOf(await h2.call('life_update_task', { id: 'rec-daily', patch: { schedule_type: 'none', end_date: '' } }));
  assert.equal(withEmpty.endDate, '');

  const h3 = harness({ tasks: [dailyTask({ endDate: off(10) })], taskLists: defaultLists });
  const err = h3.errorOf(await h3.call('life_update_task', { id: 'rec-daily', patch: { schedule_type: 'none', end_date: off(3) } }));
  assert.equal(err.code, 'validation_error');
  assert.equal(h3.client.calls.filter((c) => c[0] === 'save').length, 0);
});

test('life_update_task: exception skip/clear/move 写 taskLogs 并可清除', async () => {
  const h = harness({ tasks: [dailyTask()], taskLogs: {}, taskLists: defaultLists });
  const skip = h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'skip' } } }));
  assert.equal(skip.id, 'rec-daily');
  assert.equal(h.client.state.taskLogs['rec-daily'][today], 'skip');

  h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'clear' } } }));
  assert.equal(h.client.state.taskLogs['rec-daily'], undefined, '桶空时整桶删除');

  h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'move', to_date: off(1) } } }));
  assert.equal(h.client.state.taskLogs['rec-daily'][today], 'moved:' + off(1));

  h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'clear' } } }));
  assert.equal(h.client.state.taskLogs['rec-daily'], undefined);
});

test('life_update_task: exception move 缺 to_date / 目标过去 / 同日均拒绝且不写库', async () => {
  const mk = () => harness({ tasks: [dailyTask()], taskLogs: {}, taskLists: defaultLists });
  const h1 = mk();
  assert.equal(h1.errorOf(await h1.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'move' } } })).code, 'validation_error');
  const h2 = mk();
  assert.equal(h2.errorOf(await h2.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'move', to_date: off(-1) } } })).code, 'validation_error');
  const h3 = mk();
  assert.equal(h3.errorOf(await h3.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'move', to_date: today } } })).code, 'validation_error');
  for (const h of [h1, h2, h3]) assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
});

test('life_update_task: exception 守卫——单次/归档/暂停/非排程日/超end/过去/目标已完成/无例外/重复skip', async () => {
  const wd = ((new Date(today + 'T00:00:00').getDay() + 6) % 7) + 1;
  const otherWd = (wd % 7) + 1;
  const once = { id: 'once', title: '单次', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0 };
  const cases = [
    ['单次任务', { tasks: [once], taskLogs: {} }, 'once', { date: today, action: 'skip' }],
    ['已归档', { tasks: [dailyTask({ status: 'archived' })], taskLogs: {} }, 'rec-daily', { date: today, action: 'skip' }],
    ['已暂停', { tasks: [dailyTask({ active: false })], taskLogs: {} }, 'rec-daily', { date: today, action: 'skip' }],
    ['非排程日', { tasks: [dailyTask({ schedType: 'weeklyOn', schedN: otherWd, dueDate: today })], taskLogs: {} }, 'rec-daily', { date: today, action: 'skip' }],
    ['超结束日', { tasks: [dailyTask({ endDate: off(2) })], taskLogs: {} }, 'rec-daily', { date: off(5), action: 'skip' }],
    ['过去日期', { tasks: [dailyTask()], taskLogs: {} }, 'rec-daily', { date: off(-1), action: 'skip' }],
    ['目标已完成', { tasks: [dailyTask()], taskLogs: { 'rec-daily': { [off(1)]: true } } }, 'rec-daily', { date: today, action: 'move', to_date: off(1) }],
    ['无例外可清', { tasks: [dailyTask()], taskLogs: {} }, 'rec-daily', { date: today, action: 'clear' }]
  ];
  for (const [name, seed, id, ex] of cases) {
    const h = harness(Object.assign({ taskLists: defaultLists }, seed));
    const err = h.errorOf(await h.call('life_update_task', { id, patch: { exception: ex } }));
    assert.equal(err.code, 'validation_error', name);
    assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0, name + ' 拒绝时不写库');
  }

  const h = harness({ tasks: [dailyTask()], taskLogs: { 'rec-daily': { [today]: 'skip' } }, taskLists: defaultLists });
  const err = h.errorOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'skip' } } }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /已经是跳过/);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
});

test('life_update_task: 同 patch 改排程 + exception：旧日志整桶清空后再写 skip', async () => {
  const h = harness({ tasks: [dailyTask()], taskLogs: { 'rec-daily': { [today]: true } }, taskLists: defaultLists });
  const data = h.dataOf(await h.call('life_update_task', {
    id: 'rec-daily',
    patch: { schedule_type: 'weekly', schedule_n: 1, exception: { date: today, action: 'skip' } }
  }));
  assert.equal(data.schedType, 'weekly');
  assert.deepEqual(h.client.state.taskLogs['rec-daily'], { [today]: 'skip' });
});

test('life_update_task: 排程未变 + exception 保留旧完成记录并加例外', async () => {
  const oldDate = off(-2);
  const h = harness({ tasks: [dailyTask()], taskLogs: { 'rec-daily': { [oldDate]: true } }, taskLists: defaultLists });
  h.dataOf(await h.call('life_update_task', { id: 'rec-daily', patch: { exception: { date: today, action: 'skip' } } }));
  assert.deepEqual(h.client.state.taskLogs['rec-daily'], { [oldDate]: true, [today]: 'skip' });
});

test('life_query task: 周期任务附 recurrence 摘要字段；单次任务不附', async () => {
  const h = harness({
    tasks: [dailyTask({ endDate: off(10) }), { id: 'once', title: '单次', status: 'todo', dueDate: today }],
    taskLogs: {}
  });
  const rec = h.dataOf(await h.call('life_query', { type: 'task', id: 'rec-daily' }));
  for (const k of ['endDate', 'endLabel', 'ended', 'state', 'next', 'label', 'exceptions', 'missed', 'upcoming']) {
    assert.ok(k in rec.recurrence, '缺字段 ' + k);
  }
  assert.equal(rec.recurrence.endDate, off(10));
  assert.equal(rec.recurrence.ended, false);
  assert.equal(rec.recurrence.state, 'due');
  const once = h.dataOf(await h.call('life_query', { type: 'task', id: 'once' }));
  assert.equal('recurrence' in once, false);
});

test('life_query task: ended 周期 state=none；skip 今天 state=skip 且 exceptions 含记录；weeklyOn missed 含上周排程日', async () => {
  const wd = ((new Date(today + 'T00:00:00').getDay() + 6) % 7) + 1;
  const h = harness({
    tasks: [
      dailyTask({ id: 'ended', endDate: off(-1) }),
      dailyTask({ id: 'skipped' }),
      dailyTask({ id: 'missed', schedType: 'weeklyOn', schedN: wd, dueDate: off(-7) })
    ],
    taskLogs: { skipped: { [today]: 'skip' } }
  });
  const ended = h.dataOf(await h.call('life_query', { type: 'task', id: 'ended' }));
  assert.equal(ended.recurrence.ended, true);
  assert.equal(ended.recurrence.state, 'none');

  const skipped = h.dataOf(await h.call('life_query', { type: 'task', id: 'skipped' }));
  assert.equal(skipped.recurrence.state, 'skip');
  assert.deepEqual(skipped.recurrence.exceptions, [{ date: today, kind: 'skip', to: '' }]);

  const missed = h.dataOf(await h.call('life_query', { type: 'task', id: 'missed' }));
  assert.ok(missed.recurrence.missed.includes(off(-7)), JSON.stringify(missed.recurrence.missed));
});

test('life_query tasks: open 排除 ended 与 archived；all 含 ended 且 recurrence.ended；archived/todo 过滤正确', async () => {
  const h = harness({
    tasks: [
      dailyTask({ id: 'ended', status: 'todo', endDate: off(-1) }),
      dailyTask({ id: 'active', status: 'todo', endDate: off(10) }),
      { id: 'archived', title: '归档', status: 'archived', dueDate: today },
      { id: 'once', title: '单次', status: 'todo', dueDate: today }
    ],
    taskLogs: {}
  });
  const open = h.dataOf(await h.call('life_query', { type: 'tasks' }));
  assert.deepEqual(open.items.map((t) => t.id).sort(), ['active', 'once']);
  assert.equal(open.total, 2);

  const all = h.dataOf(await h.call('life_query', { type: 'tasks', status: 'all' }));
  assert.equal(all.total, 4);
  const endedRow = all.items.find((t) => t.id === 'ended');
  assert.equal(endedRow.recurrence.ended, true);

  const archived = h.dataOf(await h.call('life_query', { type: 'tasks', status: 'archived' }));
  assert.deepEqual(archived.items.map((t) => t.id), ['archived']);

  const todo = h.dataOf(await h.call('life_query', { type: 'tasks', status: 'todo' }));
  assert.deepEqual(todo.items.map((t) => t.id).sort(), ['active', 'once']);
});

test('life_complete_task: ended / 今天 skipped 拒绝；clear 后可完成；正常与归档暂停不回归', async () => {
  const h1 = harness({ tasks: [dailyTask({ id: 'ended', endDate: off(-1) })], taskLogs: {} });
  const e1 = h1.errorOf(await h1.call('life_complete_task', { id: 'ended' }));
  assert.equal(e1.code, 'validation_error');
  assert.match(e1.message, /已结束重复/);

  const h2 = harness({ tasks: [dailyTask({ id: 'skipped' })], taskLogs: { skipped: { [today]: 'skip' } } });
  const e2 = h2.errorOf(await h2.call('life_complete_task', { id: 'skipped' }));
  assert.equal(e2.code, 'validation_error');
  assert.match(e2.message, /已跳过或已改期/);

  const h3 = harness({ tasks: [dailyTask({ id: 'done-after-clear' })], taskLogs: { 'done-after-clear': { [today]: 'skip' } }, taskLists: defaultLists });
  await h3.call('life_update_task', { id: 'done-after-clear', patch: { exception: { date: today, action: 'clear' } } });
  const done = h3.dataOf(await h3.call('life_complete_task', { id: 'done-after-clear' }));
  assert.equal(done.doneToday, today);
  assert.equal(h3.client.state.taskLogs['done-after-clear'][today], true);

  const h4 = harness({ tasks: [dailyTask({ id: 'normal' })], taskLogs: {} });
  const ok = h4.dataOf(await h4.call('life_complete_task', { id: 'normal' }));
  assert.equal(ok.doneToday, today);

  const h5 = harness({ tasks: [dailyTask({ id: 'arch', status: 'archived' })], taskLogs: {} });
  assert.match(h5.errorOf(await h5.call('life_complete_task', { id: 'arch' })).message, /已归档/);
  const h6 = harness({ tasks: [dailyTask({ id: 'paused', active: false })], taskLogs: {} });
  assert.match(h6.errorOf(await h6.call('life_complete_task', { id: 'paused' })).message, /已暂停/);
});

/* ===================== P1② 任务完成积分（MCP 层：life_complete_task / life_update_task） ===================== */

test('P1② life_complete_task: 周期任务完成发 taskDone（+1，ref=task@id@day），points 查询/概览可见，重复完成不重发', async () => {
  const h = harness({ tasks: [dailyTask({ id: 'rec-done', title: '每天喝水' })], taskLogs: {}, pointLogs: [] });
  const data = h.dataOf(await h.call('life_complete_task', { id: 'rec-done' }));
  assert.equal(data.doneToday, today);
  assert.equal(h.client.state.taskLogs['rec-done'][today], true);
  const pl = h.client.state.pointLogs;
  assert.equal(pl.length, 1);
  assert.equal(pl[0].source, 'taskDone');
  assert.equal(pl[0].kind, 'earn');
  assert.equal(pl[0].points, 1);
  assert.equal(pl[0].date, today);
  assert.equal(pl[0].ref, `task@rec-done@${today}`);
  assert.match(pl[0].note, /每天喝水/);

  const q = h.dataOf(await h.call('life_query', { type: 'points' }));
  assert.equal(q.balance, 1);
  assert.ok(q.recent.some((p) => p.source === 'taskDone' && p.ref === `task@rec-done@${today}`));
  const overview = h.dataOf(await h.call('life_query', { type: 'overview' }));
  assert.equal(overview.points_balance, 1);

  const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
  const again = h.dataOf(await h.call('life_complete_task', { id: 'rec-done' }));
  assert.equal(again.doneToday, today);
  assert.equal(h.client.state.pointLogs.length, 1, '同一天重复完成不重复发分');
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, '幂等路径不写库');
});

test('P1② life_complete_task: 今天 skip / moved 被拦截，不写 taskLogs 也不写 pointLogs', async () => {
  const h1 = harness({ tasks: [dailyTask({ id: 'skip' })], taskLogs: { skip: { [today]: 'skip' } }, pointLogs: [] });
  const e1 = h1.errorOf(await h1.call('life_complete_task', { id: 'skip' }));
  assert.equal(e1.code, 'validation_error');
  assert.match(e1.message, /已跳过或已改期/);
  assert.equal(h1.client.state.pointLogs.length, 0);
  assert.equal(h1.client.calls.filter((c) => c[0] === 'save').length, 0);

  const h2 = harness({ tasks: [dailyTask({ id: 'moved' })], taskLogs: { moved: { [today]: 'moved:' + off(1) } }, pointLogs: [] });
  const e2 = h2.errorOf(await h2.call('life_complete_task', { id: 'moved' }));
  assert.equal(e2.code, 'validation_error');
  assert.equal(h2.client.state.pointLogs.length, 0);
  assert.equal(h2.client.calls.filter((c) => c[0] === 'save').length, 0);
});

test('P1② life_complete_task: weekly 每周 1 次今日完成即发 taskWeek +5，同日重复不重发', async () => {
  const h = harness({
    tasks: [dailyTask({ id: 'wk1', title: '每周复盘', schedType: 'weekly', schedN: 1, dueDate: today })],
    taskLogs: {}, pointLogs: []
  });
  const data = h.dataOf(await h.call('life_complete_task', { id: 'wk1' }));
  assert.equal(data.doneToday, today);
  const sources = h.client.state.pointLogs.map((p) => p.source);
  assert.ok(sources.includes('taskDone'));
  assert.ok(sources.includes('taskWeek'));
  const week = h.client.state.pointLogs.find((p) => p.source === 'taskWeek');
  assert.equal(week.points, 5);
  assert.equal(week.date, today);
  assert.equal(week.ref, `taskWeek@wk1@${Tasks.weekStartMon(today)}`);

  await h.call('life_complete_task', { id: 'wk1' });
  assert.equal(h.client.state.pointLogs.filter((p) => p.source === 'taskWeek').length, 1, '同一自然周只发一次周目标奖');
  assert.equal(h.client.state.pointLogs.length, 2);
});

test('P1② Points.earnTaskWeek: weekly 第 N 次完成发 +5 且同周幂等；未达标 / 非 weekly / metDate 早于生效日不发', () => {
  const ws = '2026-12-21'; // 周一，taskSince 生效日当周
  const t = { id: 'wk3', title: '每周三次', schedType: 'weekly', schedN: 3, dueDate: ws, active: true };
  const logs = { wk3: { '2026-12-21': true, '2026-12-22': true, '2026-12-23': true } };
  const r = Points.earnTaskWeek([], t, logs, '2026-12-23');
  assert.ok(r.added);
  assert.equal(r.added.points, 5);
  assert.equal(r.added.date, '2026-12-23');
  assert.equal(r.added.ref, 'taskWeek@wk3@2026-12-21');
  const r2 = Points.earnTaskWeek(r.logs, t, logs, '2026-12-23');
  assert.equal(r2.added, null, '同周重复调用不重发');

  const notMet = { wk3: { '2026-12-21': true, '2026-12-22': true } };
  assert.equal(Points.earnTaskWeek([], t, notMet, '2026-12-22').added, null, '未达 N 次不发');

  const wo = { id: 'wo', title: '固定星期', schedType: 'weeklyOn', schedN: 1, dueDate: ws, active: true };
  assert.equal(Points.earnTaskWeek([], wo, { wo: { '2026-12-21': true } }, '2026-12-21').added, null, 'weeklyOn 不发周目标奖');

  const oldWs = '2026-12-14';
  const oldT = { id: 'oldwk', title: '生效前旧周', schedType: 'weekly', schedN: 1, dueDate: oldWs, active: true };
  assert.equal(Points.earnTaskWeek([], oldT, { oldwk: { '2026-12-14': true } }, '2026-12-14').added, null, 'metDate 早于 taskSince 不回刷');
});

test('P1② life_update_task: 单次任务 status=done 发 taskDone +1；改回 todo 不撤分；同日 done→todo→done 不重发', async () => {
  const once = { id: 'once', title: '写报告', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0 };
  const h = harness({ tasks: [once], taskLists: defaultLists, pointLogs: [] });

  const done = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { status: 'done' } }));
  assert.equal(done.status, 'done');
  assert.equal(done.completedAt, today);
  assert.equal(h.client.state.pointLogs.length, 1);
  assert.equal(h.client.state.pointLogs[0].source, 'taskDone');
  assert.equal(h.client.state.pointLogs[0].points, 1);
  assert.equal(h.client.state.pointLogs[0].ref, `task@once@${today}`);
  assert.equal(h.dataOf(await h.call('life_query', { type: 'points' })).balance, 1);

  const reopen = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { status: 'todo' } }));
  assert.equal(reopen.status, 'todo');
  assert.equal(reopen.completedAt, '');
  assert.equal(h.client.state.pointLogs.length, 1, '只奖不罚：改回非 done 不撤分');

  const redone = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { status: 'done' } }));
  assert.equal(redone.status, 'done');
  assert.equal(redone.completedAt, today);
  assert.equal(h.client.state.pointLogs.length, 1, '同一天 done→todo→done 落同一 ref，不重发');
  assert.equal(h.client.state.pointLogs[0].ref, `task@once@${today}`);

  /* 已 done 的单次任务改别的字段：最终仍 done，earn 幂等不重发 */
  const patchTitle = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { title: '新标题' } }));
  assert.equal(patchTitle.status, 'done');
  assert.equal(h.client.state.pointLogs.length, 1);
});

test('P1② life_update_task: 周期任务 patch status=done 校验失败时不写 pointLogs（P1① 守卫不回归）', async () => {
  const h = harness({ tasks: [dailyTask({ id: 'rec' })], taskLists: defaultLists, pointLogs: [] });
  const err = h.errorOf(await h.call('life_update_task', { id: 'rec', patch: { status: 'done' } }));
  assert.equal(err.code, 'validation_error');
  assert.match(err.message, /周期任务/);
  assert.equal(h.client.state.pointLogs.length, 0);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, 0);
  assert.equal(h.client.state.tasks[0].status, 'todo');
});

test('P1② life_complete_task: 单次任务完成发 taskDone +1', async () => {
  const once = { id: 'once', title: '买牛奶', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0 };
  const h = harness({ tasks: [once], pointLogs: [] });
  const data = h.dataOf(await h.call('life_complete_task', { id: 'once' }));
  assert.equal(data.status, 'done');
  assert.equal(data.completedAt, today);
  assert.equal(h.client.state.pointLogs.length, 1);
  assert.equal(h.client.state.pointLogs[0].source, 'taskDone');
  assert.equal(h.client.state.pointLogs[0].ref, `task@once@${today}`);
});

test('P1② Points.earnTaskDone: 完成日期早于 taskSince / 非法日期 / 无任务不发分（MCP 工具只写今天，旧账不回刷）', () => {
  const t = { id: 'old', title: '生效前任务' };
  const before = Points.earnTaskDone([], t, '2026-12-20');
  assert.equal(before.added, null);
  assert.equal(before.logs.length, 0);
  const invalid = Points.earnTaskDone([], t, 'not-a-date');
  assert.equal(invalid.added, null);
  assert.equal(invalid.logs.length, 0);
  const noTask = Points.earnTaskDone([], null, today);
  assert.equal(noTask.added, null);
});

test('P2-A 新排程类型：create 四种类型与默认 extra，remind_time 写入', async () => {
  /* weeklyDays 显式 extra */
  const h1 = harness({ tasks: [], taskLists: defaultLists });
  const wd = h1.dataOf(await h1.call('life_create_task', { title: '每周一三五', schedule_type: 'weeklyDays', schedule_extra: '1,3,5' }));
  assert.equal(wd.schedType, 'weeklyDays');
  assert.equal(wd.schedN, 1);
  assert.equal(wd.schedExtra, '1,3,5');
  assert.equal(wd.remindTime, '');
  /* weeklyDays 不传 extra → 默认 1,3,5 */
  const h1b = harness({ tasks: [], taskLists: defaultLists });
  const wdDef = h1b.dataOf(await h1b.call('life_create_task', { title: '每周多选默认', schedule_type: 'weeklyDays' }));
  assert.equal(wdDef.schedExtra, '1,3,5');
  /* monthlyWeekday n=2 + extra=5（周五） */
  const h2 = harness({ tasks: [], taskLists: defaultLists });
  const mw = h2.dataOf(await h2.call('life_create_task', { title: '每月第2个周五', schedule_type: 'monthlyWeekday', schedule_n: 2, schedule_extra: '5' }));
  assert.equal(mw.schedType, 'monthlyWeekday');
  assert.equal(mw.schedN, 2);
  assert.equal(mw.schedExtra, '5');
  /* monthlyWeekday 不传 extra → 默认 3（周三） */
  const h2b = harness({ tasks: [], taskLists: defaultLists });
  const mwDef = h2b.dataOf(await h2b.call('life_create_task', { title: '每月周三默认', schedule_type: 'monthlyWeekday' }));
  assert.equal(mwDef.schedExtra, '3');
  /* yearly */
  const h3 = harness({ tasks: [], taskLists: defaultLists });
  const yr = h3.dataOf(await h3.call('life_create_task', { title: '每年生日', schedule_type: 'yearly', due_date: '2026-12-21' }));
  assert.equal(yr.schedType, 'yearly');
  assert.equal(yr.schedN, 1);
  assert.equal(yr.schedExtra, '');
  /* lunarYearly 显式 8-15；不传 extra 时按 due_date 农历推导 */
  const h4 = harness({ tasks: [], taskLists: defaultLists });
  const lu = h4.dataOf(await h4.call('life_create_task', { title: '每年中秋', schedule_type: 'lunarYearly', schedule_extra: '8-15', due_date: '2026-09-25' }));
  assert.equal(lu.schedType, 'lunarYearly');
  assert.equal(lu.schedExtra, '8-15');
  const h4b = harness({ tasks: [], taskLists: defaultLists });
  const luDef = h4b.dataOf(await h4b.call('life_create_task', { title: '农历默认', schedule_type: 'lunarYearly', due_date: '2026-09-25' }));
  assert.equal(luDef.schedExtra, '8-15', '缺 extra 从 due_date 农历推导');
  /* remind_time 合法写入 */
  const h5 = harness({ tasks: [], taskLists: defaultLists });
  const rm = h5.dataOf(await h5.call('life_create_task', { title: '提醒', schedule_type: 'none', remind_time: '09:30' }));
  assert.equal(rm.remindTime, '09:30');
});

test('P2-A 新排程类型：非法 extra / n / remind_time 报 validation_error 且不写库', async () => {
  const bad = [
    [{ title: 'a', schedule_type: 'weeklyDays', schedule_extra: '1,8' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'weeklyDays', schedule_extra: 'abc' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'monthlyWeekday', schedule_n: 6, schedule_extra: '3' }, /schedule_n/],
    [{ title: 'a', schedule_type: 'monthlyWeekday', schedule_n: 2, schedule_extra: '9' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'yearly', schedule_extra: 'x' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'lunarYearly', schedule_extra: '13-1' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'lunarYearly', schedule_extra: '8-31' }, /schedule_extra/],
    [{ title: 'a', schedule_type: 'none', remind_time: '25:00' }, /remind_time/],
    [{ title: 'a', schedule_type: 'none', remind_time: '9:30' }, /remind_time/]
  ];
  for (const [args, hint] of bad) {
    const h = harness({ tasks: [], taskLists: defaultLists });
    const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
    const err = h.errorOf(await h.call('life_create_task', args));
    assert.equal(err.code, 'validation_error', JSON.stringify(args));
    assert.match(err.message, hint, JSON.stringify(args));
    assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, '不写库');
    assert.equal(h.client.state.tasks.length, 0, '不新增');
  }
});

test('P2-A update：换类型不传 extra 走默认；remind_time 设置/清除/非法；extra 变化清日志、仅提醒不清', async () => {
  /* 换类型 monthlyWeekday 不传 extra → 默认 "3" */
  const h1 = harness({ tasks: [dailyTask({ id: 'sw', schedType: 'weeklyOn', schedN: 3, dueDate: today })], taskLogs: { sw: { [today]: true } }, taskLists: defaultLists });
  const switched = h1.dataOf(await h1.call('life_update_task', { id: 'sw', patch: { schedule_type: 'monthlyWeekday' } }));
  assert.equal(switched.schedType, 'monthlyWeekday');
  assert.equal(switched.schedN, 1);
  assert.equal(switched.schedExtra, '3');
  /* 换 lunarYearly 不传 extra，锚点 2026-09-25 → 8-15 */
  const h2 = harness({ tasks: [dailyTask({ id: 'sw2', schedType: 'yearly', schedN: 1, dueDate: '2026-09-25' })], taskLists: defaultLists });
  const lu = h2.dataOf(await h2.call('life_update_task', { id: 'sw2', patch: { schedule_type: 'lunarYearly' } }));
  assert.equal(lu.schedExtra, '8-15');
  /* 同类型未传 extra 保留原值 */
  const h3 = harness({ tasks: [dailyTask({ id: 'keep', schedType: 'weeklyDays', schedN: 1, schedExtra: '1,3,5' })], taskLists: defaultLists });
  const kept = h3.dataOf(await h3.call('life_update_task', { id: 'keep', patch: { title: '改名' } }));
  assert.equal(kept.schedExtra, '1,3,5');
  /* remind_time 设置 / 清除 */
  const h4 = harness({ tasks: [dailyTask({ id: 'rm', schedType: 'none' })], taskLists: defaultLists });
  const setRm = h4.dataOf(await h4.call('life_update_task', { id: 'rm', patch: { remind_time: '08:15' } }));
  assert.equal(setRm.remindTime, '08:15');
  const clearRm = h4.dataOf(await h4.call('life_update_task', { id: 'rm', patch: { remind_time: '' } }));
  assert.equal(clearRm.remindTime, '');
  /* 非法 remind_time 拒绝且不写库 */
  const h5 = harness({ tasks: [dailyTask({ id: 'rm2', schedType: 'none', remindTime: '09:00' })], taskLists: defaultLists });
  const before = structuredClone(h5.client.state.tasks);
  const err = h5.errorOf(await h5.call('life_update_task', { id: 'rm2', patch: { remind_time: '24:00' } }));
  assert.equal(err.code, 'validation_error');
  assert.deepEqual(h5.client.state.tasks, before);
  /* extra 变化 → 整桶清 taskLogs（P0⑤） */
  const h6 = harness({ tasks: [dailyTask({ id: 'wd', schedType: 'weeklyDays', schedN: 1, schedExtra: '1,3,5' })], taskLogs: { wd: { [today]: true } }, taskLists: defaultLists });
  await h6.call('life_update_task', { id: 'wd', patch: { schedule_extra: '1,2,4' } });
  assert.equal(h6.client.state.taskLogs.wd, undefined, 'extra 变化清空旧日志桶');
  /* 仅 remind_time 变化不清日志 */
  const h7 = harness({ tasks: [dailyTask({ id: 'wd2', schedType: 'weeklyDays', schedN: 1, schedExtra: '1,3,5' })], taskLogs: { wd2: { [today]: true } }, taskLists: defaultLists });
  await h7.call('life_update_task', { id: 'wd2', patch: { remind_time: '07:30' } });
  assert.deepEqual(h7.client.state.taskLogs.wd2, { [today]: true }, 'remind_time 不参与排程变化，日志保留');
});

test('P2-A life_query 返回 schedExtra / remindTime', async () => {
  const h = harness({
    tasks: [dailyTask({ id: 'q1', schedType: 'weeklyDays', schedN: 1, schedExtra: '1,3,5', remindTime: '09:30' })],
    taskLogs: {}, taskLists: defaultLists
  });
  const one = h.dataOf(await h.call('life_query', { type: 'task', id: 'q1' }));
  assert.equal(one.schedExtra, '1,3,5');
  assert.equal(one.remindTime, '09:30');
  const list = h.dataOf(await h.call('life_query', { type: 'tasks', status: 'all' }));
  const row = list.items.find((t) => t.id === 'q1');
  assert.equal(row.schedExtra, '1,3,5');
  assert.equal(row.remindTime, '09:30');
});

test('P2-E 三层一致：domain.taskFieldErrors 与 MCP create 写前校验对同一批非法载荷结论一致', async () => {
  /* MCP 入参（snake_case）与 domain 任务（camelCase）一一对应；全部为显式非法值，
     不依赖 MCP 写前默认值补全，保证 domain 与 MCP 两层都应拒绝。 */
  const battery = [
    { args: { title: 'a', schedule_type: 'weeklyDays', schedule_extra: '1,8' }, domain: { schedType: 'weeklyDays', schedExtra: '1,8' } },
    { args: { title: 'a', schedule_type: 'weeklyDays', schedule_extra: 'abc' }, domain: { schedType: 'weeklyDays', schedExtra: 'abc' } },
    { args: { title: 'a', schedule_type: 'monthlyWeekday', schedule_n: 6, schedule_extra: '3' }, domain: { schedType: 'monthlyWeekday', schedN: 6, schedExtra: '3' } },
    { args: { title: 'a', schedule_type: 'monthlyWeekday', schedule_n: 2, schedule_extra: '9' }, domain: { schedType: 'monthlyWeekday', schedN: 2, schedExtra: '9' } },
    { args: { title: 'a', schedule_type: 'yearly', schedule_extra: 'x' }, domain: { schedType: 'yearly', schedExtra: 'x' } },
    { args: { title: 'a', schedule_type: 'lunarYearly', schedule_extra: '13-1' }, domain: { schedType: 'lunarYearly', schedExtra: '13-1' } },
    { args: { title: 'a', schedule_type: 'lunarYearly', schedule_extra: '8-31' }, domain: { schedType: 'lunarYearly', schedExtra: '8-31' } },
    { args: { title: 'a', schedule_type: 'none', remind_time: '25:00' }, domain: { schedType: 'none', remindTime: '25:00' } },
    { args: { title: 'a', schedule_type: 'none', remind_time: '9:30' }, domain: { schedType: 'none', remindTime: '9:30' } }
  ];
  for (const { args, domain } of battery) {
    const domainErrs = Tasks.taskFieldErrors(Object.assign({ id: 'x', title: 'a', status: 'todo' }, domain));
    assert.ok(domainErrs.length > 0, 'domain 层应拦截 ' + JSON.stringify(args), domainErrs.map((e) => e.code));
    const h = harness({ tasks: [], taskLists: defaultLists });
    const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
    const err = h.errorOf(await h.call('life_create_task', args));
    assert.equal(err.code, 'validation_error', JSON.stringify(args));
    assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, 'MCP 拒绝时不写库');
    assert.equal(h.client.state.tasks.length, 0, 'MCP 拒绝时不新增任务');
  }
});

/* hc-backend 跨域线索 1：overview 月度收支必须与页面 Engine.financeStats 同口径——
 * 有 financeSummaries 总账时优先总账，不能只对 transactions 明细求和。 */
test('hc overview month_finance prefers financeSummaries total over transaction detail', async () => {
  const ym = Engine.today().slice(0, 7);
  const h = harness({
    transactions: [
      { id: 'x1', date: Engine.today(), type: 'out', category: '餐饮', amount: 330 },
      { id: 'x2', date: Engine.today(), type: 'in', category: '工资', amount: 1000 }
    ],
    financeSummaries: { [ym]: { totalIncome: 5000, totalExpense: 1735 } },
    budgets: { [ym]: 3000 }
  });
  const data = h.dataOf(await h.call('life_query', { type: 'overview' }));
  assert.deepEqual(data.month_finance, { income: 5000, expense: 1735, net: 3265, budget: 3000 });
});

/* hc-backend 跨域线索 2：latest_weight 必须过滤无效体重并按日期取最新有效记录，
 * 不能按日期字符串倒序取 [0]（null/非法 weight 会被误当成最新）。 */
test('hc overview latest_weight filters invalid weight and picks latest valid date', async () => {
  const today = Engine.today();
  const h = harness({
    bodyMetrics: [
      { id: 'm1', date: '2026-12-01', weight: 80 },
      { id: 'm-bad-null', date: today, weight: null },
      { id: 'm2', date: '2026-12-10', weight: 78.2 },
      { id: 'm-bad-str', date: '2026-12-11', weight: 'oops' }
    ]
  });
  const data = h.dataOf(await h.call('life_query', { type: 'overview' }));
  assert.deepEqual(data.latest_weight, { date: '2026-12-10', weight: 78.2 });
});
/* ======================= P3 子任务清单（checklist） ======================= */

test('P3 life_create_task: checklist 字符串数组 → 全部未勾选；空数组 = 无清单；非法在写库前拒绝', async () => {
  const h = harness({ tasks: [], taskLists: defaultLists, pointLogs: [] });
  const created = h.dataOf(await h.call('life_create_task', { title: '大任务', checklist: ['  写方案  ', '做实现'] }));
  assert.equal(Array.isArray(created.checklist), true, '返回 checklist 是数组');
  assert.equal(created.checklist.length, 2);
  assert.equal(created.checklist[0].text, '写方案');
  assert.equal(created.checklist[1].text, '做实现');
  assert.ok(created.checklist.every((it) => it.id && it.done === false), '新建子项全部未勾选');
  assert.equal(created.status, 'todo');
  const stored = h.client.state.tasks[0];
  assert.equal(typeof stored.checklist, 'string', '存库仍是 JSON 字符串');
  assert.deepEqual(JSON.parse(stored.checklist).items.map((x) => x.text), ['写方案', '做实现']);
  assert.deepEqual(Object.keys(JSON.parse(stored.checklist).done), [], '新建不预写 done');
  assert.equal(h.client.state.pointLogs.length, 0, '新建不触发自动完成发分');

  const empty = h.dataOf(await h.call('life_create_task', { title: '无子任务', checklist: [] }));
  assert.deepEqual(empty.checklist, []);
  assert.equal(h.client.state.tasks[1].checklist, '', '空数组存空串');

  const noArg = h.dataOf(await h.call('life_create_task', { title: '没传 checklist' }));
  assert.deepEqual(noArg.checklist, []);

  const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
  for (const bad of [[''], ['x'.repeat(121)], new Array(31).fill('项')]) {
    const err = h.errorOf(await h.call('life_create_task', { title: 'x', checklist: bad }));
    assert.equal(err.code, 'validation_error', JSON.stringify(bad).slice(0, 80));
  }
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, '非法 checklist 不写库');
  assert.equal(h.client.state.tasks.length, 3);
});

test('P3 life_query: tasks / task / overview.today_tasks 都把 checklist 变成 [{id,text,done}]', async () => {
  const onceRaw = JSON.stringify({ items: [{ id: 'a1', text: '第一步' }, { id: 'a2', text: '第二步' }], done: { once: ['a1'] } });
  const h = harness({
    tasks: [
      { id: 'once', title: '单次大任务', status: 'todo', dueDate: today, checklist: onceRaw, sortOrder: 0 },
      dailyTask({ id: 'rec', title: '每天大任务', checklist: JSON.stringify({ items: [{ id: 'b1', text: '热身' }, { id: 'b2', text: '跑 5 公里' }], done: { [today]: ['b1'] } }) }),
      { id: 'plain', title: '没有子任务', status: 'todo', dueDate: '', sortOrder: 1 }
    ],
    taskLogs: {}, pointLogs: []
  });
  const qTasks = h.dataOf(await h.call('life_query', { type: 'tasks', status: 'all' }));
  const onceQ = qTasks.items.find((t) => t.id === 'once');
  assert.deepEqual(onceQ.checklist, [
    { id: 'a1', text: '第一步', done: true },
    { id: 'a2', text: '第二步', done: false }
  ]);
  assert.equal(typeof onceQ.checklist, 'object');
  const plainQ = qTasks.items.find((t) => t.id === 'plain');
  assert.deepEqual(plainQ.checklist, [], '无子任务返回空数组');

  const one = h.dataOf(await h.call('life_query', { type: 'task', id: 'rec' }));
  assert.deepEqual(one.checklist, [
    { id: 'b1', text: '热身', done: true },
    { id: 'b2', text: '跑 5 公里', done: false }
  ], '周期任务 done 指今天');

  const overview = h.dataOf(await h.call('life_query', { type: 'overview' }));
  const recOv = overview.today_tasks.find((t) => t.id === 'rec');
  assert.deepEqual(recOv.checklist, one.checklist, 'overview.today_tasks 同步带 checklist 数组');
});

test('P3 life_update_task 单次任务: 整组替换、保留勾选、全勾自动完成发分、取消勾不回退、清空', async () => {
  const once = { id: 'once', title: '写报告', listId: 'default', status: 'todo', dueDate: today, priority: 'none', note: '', source: 'manual', createdAt: today, completedAt: '', sortOrder: 0, checklist: '' };
  const h = harness({ tasks: [once], taskLists: defaultLists, taskLogs: {}, pointLogs: [] });

  let r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: ['A', 'B'] } }));
  assert.equal(r.status, 'todo');
  assert.equal(r.checklist.length, 2);
  assert.deepEqual(r.checklist.map((x) => x.done), [false, false]);
  assert.equal(h.client.state.pointLogs.length, 0);
  const [idA, idB] = r.checklist.map((x) => x.id);

  /* 只勾一个 + 顺手给 A 改名：仍 todo、不发分；不带 done 的已有 id 沿用当前勾选 */
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [{ id: idA, text: 'A(改)', done: true }, { id: idB, text: 'B' }] } }));
  assert.deepEqual(r.checklist, [{ id: idA, text: 'A(改)', done: true }, { id: idB, text: 'B', done: false }]);
  assert.equal(r.status, 'todo');
  assert.equal(h.client.state.pointLogs.length, 0);
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [{ id: idA, text: 'A(再改)' }, { id: idB, text: 'B' }] } }));
  assert.equal(r.checklist[0].done, true, '已有 id 不带 done 沿用当前勾选');
  assert.equal(r.checklist[0].text, 'A(再改)');

  /* 全部勾完 → 自动完成父任务 +1（只奖一次）；返回对象带 checklist 数组 */
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [{ id: idA, text: 'A(再改)', done: true }, { id: idB, text: 'B', done: true }] } }));
  assert.equal(r.status, 'done');
  assert.equal(r.completedAt, today);
  assert.deepEqual(r.checklist.map((x) => x.done), [true, true]);
  assert.equal(h.client.state.tasks[0].status, 'done');
  assert.equal(h.client.state.pointLogs.length, 1);
  assert.equal(h.client.state.pointLogs[0].source, 'taskDone');
  assert.equal(h.client.state.pointLogs[0].ref, `task@once@${today}`);

  /* 取消勾选：父任务保持 done，不撤分，不重发 */
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [{ id: idA, text: 'A(再改)', done: true }, { id: idB, text: 'B', done: false }] } }));
  assert.equal(r.status, 'done', '取消勾选不回退父任务');
  assert.equal(r.checklist[1].done, false);
  assert.equal(h.client.state.pointLogs.length, 1);

  /* 再全勾：已 done 不重复发分、不覆盖 completedAt */
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [{ id: idA, text: 'A(再改)', done: true }, { id: idB, text: 'B', done: true }] } }));
  assert.equal(r.status, 'done');
  assert.equal(h.client.state.pointLogs.length, 1, '重复全勾不重发分');

  /* 传 [] 清空：raw 回空串，返回空数组 */
  r = h.dataOf(await h.call('life_update_task', { id: 'once', patch: { checklist: [] } }));
  assert.deepEqual(r.checklist, []);
  assert.equal(h.client.state.tasks[0].checklist, '');
});

test('P3 life_update_task 单次任务: 已归档 / 已完成不自动改状态；非法 checklist 不写库', async () => {
  const archived = { id: 'arch', title: '归档任务', status: 'archived', priority: 'none', note: '', createdAt: today, completedAt: '', sortOrder: 0, checklist: '' };
  const h = harness({ tasks: [archived], taskLists: defaultLists, taskLogs: {}, pointLogs: [] });
  const r = h.dataOf(await h.call('life_update_task', { id: 'arch', patch: { checklist: ['只有一项'] } }));
  assert.equal(r.checklist[0].done, false);
  const r2 = h.dataOf(await h.call('life_update_task', { id: 'arch', patch: { checklist: [{ id: r.checklist[0].id, text: '只有一项', done: true }] } }));
  assert.equal(r2.status, 'archived', '归档任务全勾不自动完成');
  assert.equal(h.client.state.pointLogs.length, 0);
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').every((c) => c[1] === 'tasks'), true);

  const already = { id: 'done-old', title: '早就完成', status: 'done', priority: 'none', note: '', createdAt: '2026-01-01', completedAt: '2026-01-02', sortOrder: 0, checklist: '' };
  const h2 = harness({ tasks: [already], taskLists: defaultLists, taskLogs: {}, pointLogs: [{ id: 'old', date: '2026-01-02', kind: 'earn', source: 'taskDone', points: 1, ref: 'task@done-old@2026-01-02' }] });
  const d = h2.dataOf(await h2.call('life_update_task', { id: 'done-old', patch: { checklist: [{ text: '一', done: true }] } }));
  assert.equal(d.status, 'done');
  assert.equal(d.completedAt, '2026-01-02', '不覆盖原有 completedAt');
  assert.equal(h2.client.state.pointLogs.length, 1, '不重复发分');

  const savesBefore = h.client.calls.filter((c) => c[0] === 'save').length;
  for (const bad of [[''], ['x'.repeat(121)], '不是数组', [{ text: '一' }, { text: '二' }].concat(new Array(29).fill('重复'))]) {
    const err = h.errorOf(await h.call('life_update_task', { id: 'arch', patch: { checklist: bad } }));
    assert.equal(err.code, 'validation_error');
  }
  assert.equal(h.client.calls.filter((c) => c[0] === 'save').length, savesBefore, '非法 checklist 不写库');
});

test('P3 life_update_task 周期任务: 全勾写 taskLogs 并发分（weekly 达标再 +5），部分勾不完成；skip/暂停/归档被拦不写库', async () => {
  const h = harness({ tasks: [dailyTask({ id: 'wk', title: '每周复盘', schedType: 'weekly', schedN: 1 })], taskLists: defaultLists, taskLogs: {}, pointLogs: [] });
  let r = h.dataOf(await h.call('life_update_task', { id: 'wk', patch: { checklist: ['整理数据', '写总结'] } }));
  const [a, b] = r.checklist.map((x) => x.id);
  assert.equal(r.status, 'todo');
  assert.equal(h.client.state.taskLogs.wk, undefined, '只建清单不写 taskLogs');

  r = h.dataOf(await h.call('life_update_task', { id: 'wk', patch: { checklist: [{ id: a, text: '整理数据', done: true }, { id: b, text: '写总结', done: false }] } }));
  assert.equal(h.client.state.taskLogs.wk, undefined, '部分勾选不完成周期任务');
  assert.equal(h.client.state.pointLogs.length, 0);

  r = h.dataOf(await h.call('life_update_task', { id: 'wk', patch: { checklist: [{ id: a, text: '整理数据', done: true }, { id: b, text: '写总结', done: true }] } }));
  assert.equal(r.status, 'todo', '周期任务完成后 status 仍 todo');
  assert.deepEqual(r.checklist.map((x) => x.done), [true, true]);
  assert.equal(h.client.state.taskLogs.wk[today], true);
  const pl = h.client.state.pointLogs;
  assert.ok(pl.some((p) => p.source === 'taskDone' && p.ref === `task@wk@${today}` && p.points === 1), JSON.stringify(pl));
  assert.ok(pl.some((p) => p.source === 'taskWeek' && p.points === 5 && p.ref === `taskWeek@wk@${Tasks.weekStartMon(today)}`), JSON.stringify(pl));
  assert.equal(pl.length, 2);
  assert.equal(r.doneToday, undefined, 'life_update_task 不附 doneToday');

  /* 重复提交同一份全勾清单：taskLogs/积分不重复 */
  h.dataOf(await h.call('life_update_task', { id: 'wk', patch: { checklist: [{ id: a, text: '整理数据', done: true }, { id: b, text: '写总结', done: true }] } }));
  assert.equal(h.client.state.pointLogs.length, 2, '重复全勾不重发积分');

  /* 今天 skip → validation_error，且 tasks / taskLogs / pointLogs 都不写 */
  const hSkip = harness({ tasks: [dailyTask({ id: 'sk', checklist: JSON.stringify({ items: [{ id: 'i1', text: '一' }, { id: 'i2', text: '二' }], done: { [today]: ['i1'] } }) })], taskLists: defaultLists, taskLogs: { sk: { [today]: 'skip', '2026-01-01': true } }, pointLogs: [] });
  const eSkip = hSkip.errorOf(await hSkip.call('life_update_task', { id: 'sk', patch: { checklist: [{ id: 'i1', text: '一', done: true }, { id: 'i2', text: '二', done: true }] } }));
  assert.equal(eSkip.code, 'validation_error');
  assert.match(eSkip.message, /已跳过或已改期/);
  assert.equal(hSkip.client.calls.filter((c) => c[0] === 'save').length, 0, '被拦不写任何集合');
  assert.equal(hSkip.client.state.pointLogs.length, 0);
  assert.equal(JSON.parse(hSkip.client.state.tasks[0].checklist).done[today].length, 1, '清单未落库');

  /* archived / paused 同样拦 */
  for (const patch of [{ status: 'archived' }, { active: false }]) {
    const base = dailyTask({ id: 'x', checklist: JSON.stringify({ items: [{ id: 'i1', text: '一' }], done: {} }) });
    const hp = harness({ tasks: [Object.assign({}, base, patch)], taskLists: defaultLists, taskLogs: {}, pointLogs: [] });
    const e = hp.errorOf(await hp.call('life_update_task', { id: 'x', patch: { checklist: [{ id: 'i1', text: '一', done: true }] } }));
    assert.equal(e.code, 'validation_error', JSON.stringify(patch));
    assert.equal(hp.client.calls.filter((c) => c[0] === 'save').length, 0);
    assert.equal(hp.client.state.pointLogs.length, 0);
  }
});

test('P3 life_update_task 周期任务: 部分勾选保留既有 taskLogs 不丢历史', async () => {
  const h = harness({
    tasks: [dailyTask({ id: 'rec', checklist: JSON.stringify({ items: [{ id: 'i1', text: '一' }, { id: 'i2', text: '二' }], done: {} }) })],
    taskLists: defaultLists, taskLogs: { rec: { '2026-01-01': true, [today]: 'skip' } }, pointLogs: []
  });
  h.dataOf(await h.call('life_update_task', { id: 'rec', patch: { checklist: [{ id: 'i1', text: '一', done: true }, { id: 'i2', text: '二', done: false }] } }));
  assert.deepEqual(h.client.state.taskLogs.rec, { '2026-01-01': true, [today]: 'skip' }, '历史日志和今天的 skip 都保留');
  assert.equal(h.client.calls.filter((c) => c[0] === 'save' && c[1] === 'taskLogs').length, 0);
});

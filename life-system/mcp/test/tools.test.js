import test from 'node:test';
import assert from 'node:assert/strict';
import { stableToolNames } from './tool-contract.js';
import { toolDefinitions, executeTool } from '../src/tools.js';
import { Engine, Tasks } from '../src/domain.js';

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
/* tools.js — MCP 工具定义。
 * 读只有一个 life_query（type 选读什么）；写拆成独立工具，每个都带 annotations。
 * 写操作沿用主应用的整表保存语义：先 GET 整表 → 本地只改目标那一条 → POST 整表写回
 * （db.replace 会把「少了的那行」软删）。规则数字与积分一律复用 js/domain 的纯函数，不在 MCP 里另抄一份。 */
import { z } from 'zod';
import { LifeSystemError } from './client.js';
import { Engine, Tasks, Points, Health } from './domain.js';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.').refine((v) => Engine.isValidDate(v), 'Use a real date (YYYY-MM-DD).');
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.');
const idSchema = z.string().min(1).max(128);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const round2 = (n) => Math.round(n * 100) / 100;
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2, none: 3 };

function arrayOf(value, key) {
  if (!Array.isArray(value)) throw new LifeSystemError('malformed_response', `集合 ${key} 的返回格式不对（不是数组）。`);
  return value;
}

const TASK_PATCH_FIELDS = ['title', 'due_date', 'priority', 'note', 'list_id', 'status', 'schedule_type', 'schedule_n', 'active'];

export function toolDefinitions(client) {
  const today = () => Engine.today();
  const definitions = [];
  const add = (name, description, schema, execute, annotations = {}) => {
    definitions.push({
      name, description, schema, execute,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, ...annotations }
    });
  };

  /* ======================= 只读：life_query ======================= */

  const queries = {
    async overview() {
      const all = await client.getAll();
      const day = today();
      const ym = day.slice(0, 7);
      const tasks = Array.isArray(all.tasks) ? all.tasks.filter(Boolean) : [];
      const habits = Array.isArray(all.habits) ? all.habits.filter(Boolean) : [];
      const habitLogs = all.habitLogs && typeof all.habitLogs === 'object' ? all.habitLogs : {};

      const todayHabits = Engine.dueHabitsOn({ habits, habitLogs }, day).map((h) => ({
        id: h.id, name: h.name, done: Engine.isDoneVal((habitLogs[h.id] || {})[day])
      }));
      const openTasks = Tasks.todayTasks(tasks, day, all.taskLogs).map((t) => ({
        id: t.id, title: t.title, status: t.status, dueDate: t.dueDate || '', priority: t.priority || 'none',
        schedType: t.schedType || 'none', schedN: t.schedN || 0
      }));
      const goals = (all.goals && all.goals[ym]) || [];

      const txs = (Array.isArray(all.transactions) ? all.transactions : []).filter((t) => t && String(t.date || '').slice(0, 7) === ym);
      let income = 0;
      let expense = 0;
      for (const t of txs) {
        const value = Number(t.amount) || 0;
        if (t.type === 'in') income += value;
        else if (t.type === 'out') expense += value;
      }

      const metrics = (Array.isArray(all.bodyMetrics) ? all.bodyMetrics : []).filter(Boolean)
        .slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const latest = metrics[0] || null;

      const week = Engine.weekKeyOf(day);
      const workoutStats = Health.weekStats(Array.isArray(all.workouts) ? all.workouts : [], week);
      const pointTotals = Points.totals(Array.isArray(all.pointLogs) ? all.pointLogs : [], day);

      return {
        today: day,
        month: ym,
        today_tasks: openTasks.slice(0, 20),
        today_tasks_total: openTasks.length,
        today_habits: todayHabits,
        today_habits_done: todayHabits.filter((h) => h.done).length,
        month_goals: goals.map((g) => ({ id: g.id, text: g.text, prio: g.prio || '', status: g.status || '', rating: g.rating || '', dueDate: g.dueDate || '' })),
        month_finance: {
          income: round2(income), expense: round2(expense), net: round2(income - expense),
          budget: all.budgets && all.budgets[ym] !== undefined ? all.budgets[ym] : null
        },
        latest_weight: latest ? { date: latest.date, weight: latest.weight } : null,
        workouts_this_week: { week, count: workoutStats.count, target: Health.WEEKLY_TARGET, minutes: workoutStats.minutes },
        points_balance: pointTotals.balance
      };
    },

    async tasks(a) {
      const all = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
      let list = all;
      const status = a.status || 'open';
      if (status === 'open') list = list.filter((t) => t.status === 'todo' || t.status === 'doing');
      else if (status !== 'all') list = list.filter((t) => t.status === status);
      if (a.list_id !== undefined) list = list.filter((t) => t.listId === a.list_id);
      if (a.q) {
        const needle = a.q.toLowerCase();
        list = list.filter((t) => `${t.title || ''}\n${t.note || ''}`.toLowerCase().includes(needle));
      }
      list = list.slice().sort((x, y) =>
        String(x.dueDate || '9999-99-99').localeCompare(String(y.dueDate || '9999-99-99'))
        || ((PRIORITY_ORDER[x.priority] ?? 3) - (PRIORITY_ORDER[y.priority] ?? 3))
        || ((Number(x.sortOrder) || 0) - (Number(y.sortOrder) || 0)));
      return { total: list.length, items: list.slice(0, a.limit ?? 50) };
    },

    async task(a) {
      const all = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
      const hit = all.find((t) => t.id === a.id);
      if (!hit) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的任务。`);
      return hit;
    },

    async task_lists() {
      const lists = arrayOf(await client.getCollection('taskLists'), 'taskLists').filter(Boolean);
      return { items: lists.filter((l) => !l.archived).map((l) => ({ id: l.id, name: l.name, sortOrder: l.sortOrder ?? 0 })) };
    },

    async habits(a) {
      const [habitsRaw, habitLogsRaw] = await Promise.all([client.getCollection('habits'), client.getCollection('habitLogs')]);
      const habits = arrayOf(habitsRaw, 'habits').filter(Boolean);
      const habitLogs = habitLogsRaw && typeof habitLogsRaw === 'object' ? habitLogsRaw : {};
      const day = today();
      const due = new Set(Engine.dueHabitsOn({ habits, habitLogs }, day).map((h) => h.id));
      const rows = a.include_archived ? habits : habits.filter((h) => h.active && !h.archived);
      return {
        today: day,
        items: rows.map((h) => ({
          id: h.id, name: h.name, group: h.group || '', active: !!h.active, archived: !!h.archived,
          schedule: Engine.scheduleLabel(h), due_today: due.has(h.id),
          done_today: Engine.isDoneVal((habitLogs[h.id] || {})[day])
        }))
      };
    },

    async habit_logs(a) {
      const [habitsRaw, habitLogsRaw] = await Promise.all([client.getCollection('habits'), client.getCollection('habitLogs')]);
      const habits = arrayOf(habitsRaw, 'habits').filter(Boolean);
      const habit = habits.find((h) => h.id === a.habit_id);
      if (!habit) throw new LifeSystemError('not_found', `找不到习惯 ${a.habit_id}。`);
      const month = a.month || today().slice(0, 7);
      const logs = (habitLogsRaw && habitLogsRaw[a.habit_id]) || {};
      const done = [];
      const missed = [];
      Object.keys(logs).filter((d) => d.startsWith(month)).sort().forEach((d) => {
        if (Engine.isDoneVal(logs[d])) done.push(d);
        else if (Engine.isMissVal(logs[d])) missed.push(d);
      });
      return { habit_id: habit.id, name: habit.name, month, done, missed };
    },

    async goals(a) {
      const raw = await client.getCollection('goals');
      const month = a.month || today().slice(0, 7);
      return { month, items: (raw && raw[month]) || [] };
    },

    async transactions(a) {
      const [txRaw, budgetRaw] = await Promise.all([client.getCollection('transactions'), client.getCollection('budgets')]);
      const all = arrayOf(txRaw, 'transactions').filter(Boolean);
      const month = a.month || today().slice(0, 7);
      const monthRows = all.filter((t) => String(t.date || '').slice(0, 7) === month);
      let income = 0;
      let expense = 0;
      for (const t of monthRows) {
        const value = Number(t.amount) || 0;
        if (t.type === 'in') income += value;
        else if (t.type === 'out') expense += value;
      }
      let items = monthRows.slice().sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
      if (a.flow) items = items.filter((t) => t.type === a.flow);
      const budget = budgetRaw && typeof budgetRaw === 'object' && budgetRaw[month] !== undefined ? budgetRaw[month] : null;
      return {
        month,
        summary: { income: round2(income), expense: round2(expense), net: round2(income - expense), budget },
        total: items.length,
        items: items.slice(0, a.limit ?? 50)
      };
    },

    async body_metrics(a) {
      const rows = arrayOf(await client.getCollection('bodyMetrics'), 'bodyMetrics').filter(Boolean)
        .slice().sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
      return { items: rows.slice(0, a.limit ?? 10) };
    },

    async workouts(a) {
      const all = arrayOf(await client.getCollection('workouts'), 'workouts').filter(Boolean);
      const day = today();
      const week = Engine.weekKeyOf(day);
      const stat = Health.weekStats(all, week);
      const items = all.slice().sort((x, y) => String(y.date || '').localeCompare(String(x.date || ''))).slice(0, a.limit ?? 10);
      return { week: { key: week, count: stat.count, target: Health.WEEKLY_TARGET, minutes: stat.minutes, met: stat.met }, items };
    },

    async points(a) {
      const logs = arrayOf(await client.getCollection('pointLogs'), 'pointLogs').filter(Boolean);
      const totals = Points.totals(logs, today());
      const recent = logs.slice()
        .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')) || String(y.at || '').localeCompare(String(x.at || '')))
        .slice(0, a.limit ?? 10);
      return { balance: totals.balance, earned: totals.earned, spent: totals.spent, today_earned: totals.todayEarned, recent };
    },

    async anniversaries() {
      return { items: arrayOf(await client.getCollection('anniversaries'), 'anniversaries').filter(Boolean) };
    }
  };

  const querySpec = {
    overview: { params: [] },
    tasks: { params: ['status', 'list_id', 'q', 'limit'] },
    task: { needsId: true, params: [] },
    task_lists: { params: [] },
    habits: { params: ['include_archived'] },
    habit_logs: { needsHabit: true, params: ['month'] },
    goals: { params: ['month'] },
    transactions: { params: ['month', 'flow', 'limit'] },
    body_metrics: { params: ['limit'] },
    workouts: { params: ['limit'] },
    points: { params: ['limit'] },
    anniversaries: { params: [] }
  };

  const querySchema = z.object({
    type: z.enum(Object.keys(querySpec)).describe('要读什么，见工具说明。'),
    id: idSchema.optional().describe('任务 id（仅 type=task 用）。'),
    status: z.enum(['open', 'todo', 'doing', 'done', 'inbox', 'archived', 'all']).optional().describe('任务状态筛选，默认 open（todo+doing）。'),
    list_id: idSchema.optional().describe('任务清单 id（仅 type=tasks 用）。'),
    q: z.string().max(200).optional().describe('按标题/备注搜索任务（仅 type=tasks 用）。'),
    include_archived: z.boolean().optional().describe('habits 是否包含已归档习惯。'),
    habit_id: idSchema.optional().describe('习惯 id（仅 type=habit_logs 用）。'),
    month: monthSchema.optional().describe('YYYY-MM；goals/transactions/habit_logs 默认本月。'),
    flow: z.enum(['in', 'out']).optional().describe('收支方向筛选（仅 type=transactions 用）。'),
    limit: z.number().int().min(1).max(200).optional().describe('最多返回多少条（默认：tasks/transactions 50，其余 10）。')
  }).strict().superRefine((a, ctx) => {
    const spec = querySpec[a.type];
    if (spec.needsId && a.id === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['id'], message: `type "${a.type}" 需要 id。` });
    }
    if (spec.needsHabit && a.habit_id === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['habit_id'], message: `type "${a.type}" 需要 habit_id。` });
    }
    const extra = Object.keys(a).filter((key) => {
      if (key === 'type' || a[key] === undefined) return false;
      if (key === 'id' && spec.needsId) return false;
      if (key === 'habit_id' && spec.needsHabit) return false;
      return !spec.params.includes(key);
    });
    if (extra.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `type "${a.type}" 不接受这些参数：${extra.join(', ')}。` });
    }
  });

  add('life_query',
    '只读查询生活系统（Life System）的数据。用 type 选读什么：\n'
    + '- overview：今日概览（今日待办、今日应打卡习惯及完成状态、本月目标、本月收支/预算、最新体重、本周训练、积分余额）\n'
    + '- tasks：任务列表；status 可选 open(默认) / todo / doing / done / inbox / archived / all，可配 list_id、q、limit\n'
    + '- task：单条任务，需要 id\n'
    + '- task_lists：未归档的任务清单（id/name）\n'
    + '- habits：习惯列表 + 今日是否应做/已打卡；include_archived 可含归档\n'
    + '- habit_logs：某习惯某月已打卡/漏打卡日期，需要 habit_id，可选 month\n'
    + '- goals：某月目标（默认本月），可选 month\n'
    + '- transactions：某月收支汇总 + 明细，可选 month / flow(in|out) / limit\n'
    + '- body_metrics：最近身体数据（体重/体脂/围度），可选 limit\n'
    + '- workouts：最近训练 + 本周达标进度，可选 limit\n'
    + '- points：积分汇总 + 最近流水，可选 limit\n'
    + '- anniversaries：倒数日列表\n'
    + '与 type 不匹配的参数会被拒绝，不需要的别传。返回 data 字段。',
    querySchema,
    (a) => queries[a.type](a),
    { readOnlyHint: true, idempotentHint: true });

  /* ======================= 写：任务 ======================= */

  const createTaskSchema = z.object({
    title: z.string().trim().min(1).max(200).describe('任务标题。'),
    due_date: dateSchema.optional().describe('截止日期 YYYY-MM-DD；周期任务 = 排程起始日 / 固定日号（不传默认今天）。'),
    priority: z.enum(['none', 'low', 'medium', 'high']).optional().describe('优先级，默认 none。'),
    note: z.string().max(2000).optional().describe('备注（周期任务可写固定地点 / 时间）。'),
    list_id: idSchema.optional().describe('所属清单 id，默认 default；其他清单 id 用 life_query type=task_lists 查。'),
    status: z.enum(['inbox', 'todo', 'doing']).optional().describe('初始状态，默认 todo；周期任务固定为 todo。'),
    schedule_type: z.enum(['none', 'daily', 'everyN', 'weekly', 'weeklyOn', 'monthly']).optional().describe('周期排程：none 单次（默认）/ daily 每天 / everyN 每 N 天（只在排程日出现）/ weekly 每周 N 次 / weeklyOn 每周几（按 schedule_n 1=周一…7=周日，只在当天出现）/ monthly 每月几号（按 due_date 的日号，只在当天出现）。'),
    schedule_n: z.number().int().min(1).max(365).optional().describe('排程参数：everyN=间隔天数(2–365)，weekly=每周次数(1–7)，weeklyOn=星期几(1=周一…7=周日)，monthly=每隔几个月(1–12)。')
  }).strict();

  add('life_create_task', '新建一条任务（写入 tasks；source 记为 mcp）。可带 schedule_type/schedule_n 做成周期任务（与界面同一套排程）。', createTaskSchema, async (a) => {
    const list = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
    let listId = 'default';
    if (a.list_id !== undefined) {
      const lists = arrayOf(await client.getCollection('taskLists'), 'taskLists').filter(Boolean);
      if (!lists.some((l) => l.id === a.list_id && !l.archived)) {
        throw new LifeSystemError('not_found', `找不到清单 ${a.list_id}（用 life_query type=task_lists 看可用清单）。`);
      }
      listId = a.list_id;
    }
    const sc = Tasks.taskSchedule({ schedType: a.schedule_type || 'none', schedN: a.schedule_n });
    const item = {
      id: uid(), title: a.title, listId, status: sc.type !== 'none' ? 'todo' : (a.status || 'todo'),
      dueDate: a.due_date || (sc.type !== 'none' ? today() : ''),
      priority: a.priority || 'none', note: (a.note || '').trim(), source: 'mcp', sourceId: '',
      createdAt: today(), completedAt: '', sortOrder: list.length,
      schedType: sc.type, schedN: sc.n, active: true
    };
    await client.saveCollection('tasks', [...list, item]);
    return item;
  });

  const updateTaskSchema = z.object({
    id: idSchema.describe('要改的任务 id。'),
    patch: z.object({
      title: z.string().trim().min(1).max(200).optional(),
      due_date: z.union([dateSchema, z.literal('')]).optional().describe('YYYY-MM-DD；单次任务传空串可清空日期。周期任务的起始日是排程锚点：不能传空串（会 validation_error，要停用整条周期请用 status=archived 或 active=false）；固定日排程（everyN/weeklyOn/monthly）也不能改到今天之前（会按新锚点改写历史排程，需选今天或之后），daily/weekly 允许任意合法日期。'),
      priority: z.enum(['none', 'low', 'medium', 'high']).optional(),
      note: z.string().max(2000).optional(),
      list_id: idSchema.optional(),
      status: z.enum(['inbox', 'todo', 'doing', 'done', 'archived']).optional().describe('inbox/todo/doing/done/archived；周期任务只允许 todo 或 archived（设成 done/inbox/doing 会被拒绝：完成用 life_complete_task）。'),
      schedule_type: z.enum(['none', 'daily', 'everyN', 'weekly', 'weeklyOn', 'monthly']).optional().describe('周期排程：none 单次（默认）/ daily 每天 / everyN 每 N 天（只在排程日出现）/ weekly 每周 N 次 / weeklyOn 每周几（按 schedule_n 1=周一…7=周日，只在当天出现）/ monthly 每月几号（按 due_date 的日号，只在当天出现）。改成与当前不同的有效排程（type 或归一后的 n 变化）会清空该任务旧的周期完成记录（taskLogs 整桶删除）；重复设置相同排程不清。'),
      schedule_n: z.number().int().min(1).max(365).optional().describe('排程参数：everyN=间隔天数(2–365)，weekly=每周次数(1–7)，weeklyOn=星期几(1=周一…7=周日)，monthly=每隔几个月(1–12)。仅当有效排程实际改变时才清空旧完成记录（如 weekly 1 次改 2 次）；同值重复提交不清。'),
      active: z.boolean().optional().describe('仅周期任务：true 启用 / false 暂停（暂停后不进今日任务，记录保留）。对已归档任务传 true 等于「恢复并启用」（status 改回 todo）；单次任务传这个字段会被拒绝。')
    }).strict().describe(`只填要改的字段（${TASK_PATCH_FIELDS.join(', ')}）。`)
  }).strict();

  add('life_update_task', '修改任务的部分字段（只改 patch 里传入的；没传的保持原样）。status 改成 done 会补 completedAt=今天，改成非 done 会清空 completedAt。周期任务的 status 只能是 todo 或 archived：设成 done / inbox / doing 会被拒绝（否则它会从所有列表里消失且无法恢复），完成请用 life_complete_task；周期任务可用 active=true/false 启用 / 暂停（对已归档任务传 active=true 等于恢复并启用）。修改 schedule_type/schedule_n 导致有效排程（type+n，经 taskSchedule 归一）实际变化时，会清空该任务旧的周期完成记录 taskLogs（避免改完当天仍显示已完成、weekly 本周名额被旧日志占用）；重复设置相同有效排程不清。',
    updateTaskSchema, async (a) => {
      const list = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
      const idx = list.findIndex((t) => t.id === a.id);
      if (idx < 0) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的任务。`);
      const p = a.patch;
      if (Object.keys(p).length === 0) throw new LifeSystemError('validation_error', 'patch 至少要有一个字段。');
      if (p.list_id !== undefined) {
        const lists = arrayOf(await client.getCollection('taskLists'), 'taskLists').filter(Boolean);
        if (!lists.some((l) => l.id === p.list_id && !l.archived)) {
          throw new LifeSystemError('not_found', `找不到清单 ${p.list_id}（用 life_query type=task_lists 看可用清单）。`);
        }
      }
      const cur = list[idx];
      /* 改前的有效排程（经 taskSchedule 归一），用于判断本次 patch 是否真的换了一套排程 */
      const oldSc = Tasks.taskSchedule(cur);
      const next = { ...cur };
      if (p.title !== undefined) next.title = p.title;
      if (p.due_date !== undefined) next.dueDate = p.due_date || '';
      if (p.priority !== undefined) next.priority = p.priority;
      if (p.note !== undefined) next.note = String(p.note || '').trim();
      if (p.list_id !== undefined) next.listId = p.list_id;
      if (p.schedule_type !== undefined || p.schedule_n !== undefined) {
        const sc = Tasks.taskSchedule({
          schedType: p.schedule_type !== undefined ? p.schedule_type : cur.schedType,
          schedN: p.schedule_n !== undefined ? p.schedule_n : cur.schedN
        });
        next.schedType = sc.type;
        next.schedN = sc.n;
        if (sc.type !== 'none') {
          if (next.active === undefined) next.active = true;
          if (!Engine.isValidDate(next.dueDate || '')) next.dueDate = today();
          if (next.status === 'done') { next.status = 'todo'; next.completedAt = ''; }
        }
      }
      if (p.status !== undefined) {
        next.status = p.status;
        next.completedAt = p.status === 'done' ? (cur.completedAt || today()) : '';
      }
      /* active：周期任务的启用 / 暂停（与界面 toggleRecurringActive 同语义——启用一个已归档任务 = 恢复并启用）。
       * 单次任务没有这个字段，传了直接拒绝，不做静默忽略。 */
      if (p.active !== undefined) {
        if (!Tasks.isRecurring(next)) {
          throw new LifeSystemError('validation_error', `「${next.title}」不是周期任务，没有 active（启用 / 暂停）字段；先用 schedule_type 设为周期排程再传 active。`);
        }
        next.active = !!p.active;
        if (p.active === true && next.status === 'archived' && p.status === undefined) next.status = 'todo';
      }
      /* 状态不变量：周期任务的 status 只能是 todo（启用 / 暂停看 active）或 archived。
       * 写成 done / inbox / doing 会让它从今日任务、无需、已完成、暂停池、归档池、看板、日历里同时消失，
       * 界面上没有任何入口能再找到它——这里直接拒绝，不写库。 */
      if (Tasks.isRecurring(next) && !Tasks.isRecurringStatusValid(next)) {
        const hint = p.status === undefined
          ? `当前的 status=${next.status} 是脏数据（周期任务会因此从所有列表里消失），请先 patch status=todo 修复。`
          : `status 只能是 todo（启用 / 暂停看 active）或 archived，不能设为 ${next.status}；完成请用 life_complete_task（写 taskLogs，不改 status），要停掉整条周期请设 status=archived。`;
        throw new LifeSystemError('validation_error', `「${next.title}」是周期任务：${hint}`);
      }
      /* 周期起始日锚点守卫（P0④，与 UI setTaskAnchor 共用 Tasks.anchorChangeBlock）：
       * 1) 最终仍是周期任务时显式传空串一律拒绝（清空会让锚点静默回退 createdAt，每月 19 日变每月 5 日）；
       * 2) 既有周期任务（cur 是周期）改了 due_date：固定日类型改到过去 / 非法 → 拒绝（会按新锚点重写历史排程）；
       *    传入值与当前 dueDate 相同视为无变化，不拦（即使旧锚点本身已在过去）。
       * 所有校验都在下面的 saveCollection 之前。单次任务 due_date:'' 仍允许（不进这个分支）。 */
      if (Tasks.isRecurring(next)) {
        if (p.due_date === '') {
          throw new LifeSystemError('validation_error', `周期任务「${next.title}」的周期起始日不能为空（清空后排程锚点会静默回退到创建日，例如每月 19 日变成每月 5 日）；要停掉整条周期请用 status=archived 或 active=false。`);
        }
        if (Tasks.isRecurring(cur) && p.due_date !== undefined && p.due_date !== cur.dueDate) {
          const anchorBlock = Tasks.anchorChangeBlock(cur, p.due_date, today());
          if (anchorBlock && anchorBlock.code === 'empty') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」的周期起始日必须是合法 YYYY-MM-DD 日期；要停掉整条周期请用 status=archived 或 active=false。`);
          }
          if (anchorBlock && anchorBlock.code === 'past') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」是固定日排程（每 N 天 / 每周几 / 每月几号），起始日不能改到过去——改到过去会按新锚点重算历史排程日期；请选今天或之后的日期（daily / weekly 类型允许任意合法日期）。`);
          }
        }
      }
      list[idx] = next;
      await client.saveCollection('tasks', list);
      /* 有效排程（type+n）实际变化：旧 taskLogs 属于上一套排程，整桶清除（与 UI setTaskSchedule 同语义）。
       * 走到这里说明所有校验都已通过、tasks 已落库；任何 validation_error 都在上面抛出，不会清日志或写库。
       * 本就没有该任务日志（或为空对象）时不额外写 taskLogs；同值重复设置（含 daily 下 n 被归一为 1）不清。 */
      const newSc = Tasks.taskSchedule(next);
      if (oldSc.type !== newSc.type || oldSc.n !== newSc.n) {
        const logsRaw = await client.getCollection('taskLogs');
        const logs = logsRaw && typeof logsRaw === 'object' && !Array.isArray(logsRaw) ? logsRaw : {};
        if (logs[a.id] && typeof logs[a.id] === 'object' && !Array.isArray(logs[a.id])) {
          delete logs[a.id];
          await client.saveCollection('taskLogs', logs);
        }
      }
      return next;
    }, { idempotentHint: true });

  add('life_complete_task', '把任务标记为已完成（status=done，completedAt=今天）；周期任务则记为「今天完成」（写 taskLogs，不改 status，下个周期自动回来）。周期任务只有启用中且今天应做才能记：已归档 / 已暂停 / 固定日非排程日 / weekly 打满都返回 validation_error（要记完成先 life_update_task patch active=true 启用）；已完成的任务重复调用无副作用。',
    z.object({ id: idSchema.describe('要完成的任务 id。') }).strict(),
    async (a) => {
      const list = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
      const idx = list.findIndex((t) => t.id === a.id);
      if (idx < 0) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的任务。`);
      if (Tasks.isRecurring(list[idx])) {
        const rec = list[idx];
        const raw = await client.getCollection('taskLogs');
        const logs = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const day = today();
        const block = Tasks.recurringCompleteBlock(rec, logs[a.id] || {}, day);
        if (block) {
          if (block.code === 'archived') throw new LifeSystemError('validation_error', `周期任务「${rec.title}」已归档，不能记完成；请先恢复并启用（life_update_task patch { active: true } 会把它改回 todo 并启用）。`);
          if (block.code === 'paused') throw new LifeSystemError('validation_error', `周期任务「${rec.title}」已暂停，不能记完成；请先启用（life_update_task patch { active: true }）。`);
          throw new LifeSystemError('validation_error', `「${rec.title}」今天无需（${Tasks.scheduleLabel(rec, day)}${block.next ? '，下次 ' + block.next : ''}）；固定日任务只在当天记完成，每周 N 次打满后本周不再记。`);
        }
        if (logs[a.id] && logs[a.id][day]) return Object.assign({}, list[idx], { doneToday: day });
        logs[a.id] = Object.assign({}, logs[a.id] || {}, { [day]: true });
        await client.saveCollection('taskLogs', logs);
        return Object.assign({}, list[idx], { doneToday: day });
      }
      if (list[idx].status === 'done') return list[idx];
      const next = { ...list[idx], status: 'done', completedAt: list[idx].completedAt || today() };
      list[idx] = next;
      await client.saveCollection('tasks', list);
      return next;
    }, { idempotentHint: true });

  add('life_delete_task', '永久删除一条任务（整表移除 → 数据库软删，与界面删除同语义）。删之前请确认 id。',
    z.object({ id: idSchema.describe('要删除的任务 id。') }).strict(),
    async (a) => {
      const list = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
      if (!list.some((t) => t.id === a.id)) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的任务。`);
      await client.saveCollection('tasks', list.filter((t) => t.id !== a.id));
      return { deleted: a.id };
    }, { destructiveHint: true, idempotentHint: true });

  /* ======================= 写：习惯打卡 ======================= */

  const habitDateSchema = z.object({
    habit_id: idSchema.describe('习惯 id（用 life_query type=habits 查）。'),
    date: dateSchema.optional().describe('打卡日期 YYYY-MM-DD，默认今天。')
  }).strict();

  add('life_checkin_habit', '给某个习惯在某天打卡（done）。默认今天，不能打未来日期；幂等（已完成再调不重复发积分）。按应用内同一套 Points 规则补「每日打卡」积分。',
    habitDateSchema, async (a) => {
      const day = a.date || today();
      if (day > today()) throw new LifeSystemError('validation_error', '不能给未来的日期打卡。');
      const [habitsRaw, habitLogsRaw, pointLogsRaw] = await Promise.all([
        client.getCollection('habits'), client.getCollection('habitLogs'), client.getCollection('pointLogs')
      ]);
      const habits = arrayOf(habitsRaw, 'habits').filter(Boolean);
      const habit = habits.find((h) => h.id === a.habit_id);
      if (!habit) throw new LifeSystemError('not_found', `找不到习惯 ${a.habit_id}（用 life_query type=habits 看可用习惯）。`);
      if (habit.archived) throw new LifeSystemError('habit_archived', `习惯「${habit.name}」已归档，不能打卡。`);
      if (!habit.active) throw new LifeSystemError('habit_inactive', `习惯「${habit.name}」未启用，不能打卡。`);

      const logs = habitLogsRaw && typeof habitLogsRaw === 'object' ? habitLogsRaw : {};
      const bucket = logs[habit.id] && typeof logs[habit.id] === 'object' ? logs[habit.id] : {};
      const pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
      if (Engine.isDoneVal(bucket[day])) {
        return { habit_id: habit.id, name: habit.name, date: day, done: true, changed: false, point_awarded: false };
      }

      logs[habit.id] = { ...bucket, [day]: true };
      await client.saveCollection('habitLogs', logs);
      const result = Points.earnCheckin(pointLogs, habit.id, day);
      if (result.added) await client.saveCollection('pointLogs', result.logs);
      return { habit_id: habit.id, name: habit.name, date: day, done: true, changed: true, point_awarded: !!result.added };
    }, { idempotentHint: true });

  add('life_uncheckin_habit', '取消某个习惯某天的打卡（只删打卡记录；与界面一致，不回收已发积分，重新打卡也不会重复发）。幂等。',
    habitDateSchema, async (a) => {
      const day = a.date || today();
      const logsRaw = await client.getCollection('habitLogs');
      const logs = logsRaw && typeof logsRaw === 'object' ? logsRaw : {};
      const bucket = logs[a.habit_id];
      if (!bucket || !Engine.isDoneVal(bucket[day])) {
        return { habit_id: a.habit_id, date: day, done: false, changed: false };
      }
      delete bucket[day];
      await client.saveCollection('habitLogs', logs);
      return { habit_id: a.habit_id, date: day, done: false, changed: true };
    }, { idempotentHint: true });

  /* ======================= 写：记账 ======================= */

  const transactionSchema = z.object({
    type: z.enum(['in', 'out']).describe('in=收入，out=支出。'),
    amount: z.number().finite().positive().max(1e9).describe('金额（元），必须大于 0。'),
    category: z.string().trim().min(1).max(30).optional().describe('分类；不传默认「其他」。'),
    date: dateSchema.optional().describe('日期 YYYY-MM-DD，默认今天。'),
    note: z.string().max(500).optional().describe('备注。')
  }).strict();

  add('life_log_transaction', '记一笔收入或支出（写入 transactions）。记错可用 life_delete_transaction 删。',
    transactionSchema, async (a) => {
      const list = arrayOf(await client.getCollection('transactions'), 'transactions').filter(Boolean);
      const item = {
        id: uid(), date: a.date || today(), type: a.type, category: a.category || '其他', amount: a.amount,
        note: (a.note || '').trim(), review_verdict: '', review_score: null, review_note: '', reviewed_at: ''
      };
      await client.saveCollection('transactions', [...list, item]);
      return item;
    });

  add('life_delete_transaction', '删除一笔记错的收支记录（软删）。删之前请确认 id。',
    z.object({ id: idSchema.describe('要删除的收支记录 id。') }).strict(),
    async (a) => {
      const list = arrayOf(await client.getCollection('transactions'), 'transactions').filter(Boolean);
      if (!list.some((t) => t.id === a.id)) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的收支记录。`);
      await client.saveCollection('transactions', list.filter((t) => t.id !== a.id));
      return { deleted: a.id };
    }, { destructiveHint: true, idempotentHint: true });

  /* ======================= 写：健康 ======================= */

  const bodyMetricSchema = z.object({
    weight: z.number().finite().min(1).max(400).describe('体重 kg（1–400）。'),
    date: dateSchema.optional().describe('日期 YYYY-MM-DD，默认今天；同一天重复记会覆盖原记录。'),
    body_fat: z.number().finite().min(1).max(100).optional().describe('体脂率 %。'),
    chest: z.number().finite().min(1).max(500).optional().describe('胸围 cm。'),
    waist: z.number().finite().min(1).max(500).optional().describe('腰围 cm。'),
    hip: z.number().finite().min(1).max(500).optional().describe('臀围 cm。'),
    note: z.string().max(500).optional()
  }).strict();

  add('life_log_body_metric', '记录一次身体数据（体重必填，体脂/胸围/腰围/臀围可选）；同一天只留一条（覆盖更新）。按应用内规则补称重积分（同一天只发一次）。',
    bodyMetricSchema, async (a) => {
      const day = a.date || today();
      const [metricsRaw, pointLogsRaw] = await Promise.all([client.getCollection('bodyMetrics'), client.getCollection('pointLogs')]);
      const list = arrayOf(metricsRaw, 'bodyMetrics').filter(Boolean);
      const prev = list.find((m) => m.date === day);
      const record = {
        id: prev ? prev.id : uid(), date: day, weight: a.weight, bodyFat: a.body_fat ?? null,
        chest: a.chest ?? null, waist: a.waist ?? null, hip: a.hip ?? null, note: (a.note || '').trim()
      };
      const next = [record, ...list.filter((m) => m.date !== day)];
      await client.saveCollection('bodyMetrics', next);
      const pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
      const result = Points.earnHealthWeigh(pointLogs, day);
      if (result.added) await client.saveCollection('pointLogs', result.logs);
      return { record, replaced: !!prev, point_awarded: !!result.added };
    }, { idempotentHint: true });

  const workoutSchema = z.object({
    minutes: z.number().finite().min(1).max(600).describe('训练时长（分钟，1–600）。'),
    date: dateSchema.optional().describe('日期 YYYY-MM-DD，默认今天。'),
    type: z.string().trim().min(1).max(20).optional().describe('训练类型，如 推 / 拉 / 蹲 / 有氧 / 球类 / 其他；默认「训练」。'),
    rpe: z.number().int().min(0).max(10).optional().describe('主观强度 RPE 0–10（0=不填）。'),
    note: z.string().max(500).optional().describe('一句话备注。')
  }).strict();

  add('life_log_workout', '记录一次训练（一句话摘要）；按应用内规则补训练积分，本周次数达标时还会补周达标积分。',
    workoutSchema, async (a) => {
      const day = a.date || today();
      const [workoutsRaw, pointLogsRaw] = await Promise.all([client.getCollection('workouts'), client.getCollection('pointLogs')]);
      const list = arrayOf(workoutsRaw, 'workouts').filter(Boolean);
      const record = { id: uid(), date: day, type: a.type || '训练', minutes: a.minutes, rpe: a.rpe ?? 0, note: (a.note || '').trim() };
      const next = [record, ...list];
      await client.saveCollection('workouts', next);
      let logs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
      let awarded = 0;
      const first = Points.earnHealthWorkout(logs, record);
      logs = first.logs;
      if (first.added) awarded += first.added.points;
      const week = Engine.weekKeyOf(day);
      const stats = Health.weekStats(next, week);
      const second = Points.earnHealthWeek(logs, week, stats.count, day);
      logs = second.logs;
      if (second.added) awarded += second.added.points;
      if (awarded > 0) await client.saveCollection('pointLogs', logs);
      return { record, points_awarded: awarded, week_count: stats.count };
    });

  return definitions;
}

export async function executeTool(definition, args) {
  const parsed = definition.schema.safeParse(args);
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'arguments'}: ${issue.message}`).join('; ');
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code: 'validation_error', message } }) }] };
  }
  try {
    const data = await definition.execute(parsed.data);
    return { content: [{ type: 'text', text: JSON.stringify({ data }) }], structuredContent: { data } };
  } catch (error) {
    const safe = error instanceof LifeSystemError
      ? { code: error.code, message: error.message, ...(error.status ? { status: error.status } : {}) }
      : { code: 'internal_error', message: '执行生活系统工具时出错。' };
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: safe }) }] };
  }
}
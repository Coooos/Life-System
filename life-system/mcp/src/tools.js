/* tools.js — MCP 工具定义。
 * 读只有一个 life_query（type 选读什么）；写拆成独立工具，每个都带 annotations。
 * 写操作沿用主应用的整表保存语义：先 GET 整表 → 本地只改目标那一条 → POST 整表写回
 * （db.replace 会把「少了的那行」软删）。规则数字与积分一律复用 js/domain 的纯函数，不在 MCP 里另抄一份。 */
import { z } from 'zod';
import { LifeSystemError } from './client.js';
import { Engine, Tasks, Points, Health } from './domain.js';

/* 任务子项清单上限：唯一来源 rules-config（domain.js 已在前面加载并挂到 globalThis.RULES） */
const CHECKLIST_LIMITS = (globalThis.RULES && globalThis.RULES.TASK_CHECKLIST) || { MAX_ITEMS: 30, MAX_TEXT: 120 };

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

/* 输出给 AI 的任务对象：把 tasks.checklist（存库 JSON 串）换成带勾选态的数组 [{id,text,done}]；
 * 周期任务的 done 指「今天」这一次（每次出现重新勾）。 */
function withChecklist(t, day) {
  const out = Object.assign({}, t);
  delete out.checklist;
  out.checklist = Tasks.checklistItems(t, day);
  return out;
}

/* 子任务清单（MCP 写入口）：
 * - 新建：只接字符串数组（全部未勾选）
 * - 更新：整组替换，元素可以是文字字符串（新子项）或 {id?, text, done?}（带已有 id 保留子项与勾选态，done 不传沿用原值） */
const checklistItemSchema = z.union([
  z.string().trim().min(1).max(CHECKLIST_LIMITS.MAX_TEXT),
  z.object({
    id: z.string().min(1).max(64).optional(),
    text: z.string().trim().min(1).max(CHECKLIST_LIMITS.MAX_TEXT),
    done: z.boolean().optional()
  }).strict()
]);
const taskChecklistSchema = z.array(checklistItemSchema).max(CHECKLIST_LIMITS.MAX_ITEMS);
const createChecklistSchema = z.array(z.string().trim().min(1).max(CHECKLIST_LIMITS.MAX_TEXT)).max(CHECKLIST_LIMITS.MAX_ITEMS);

const TASK_PATCH_FIELDS = ['title', 'due_date', 'priority', 'note', 'list_id', 'status', 'schedule_type', 'schedule_n', 'schedule_extra', 'remind_time', 'active', 'end_date', 'exception', 'checklist'];

/* 单次例外（skip/move/clear）守卫返回码 → 中文文案；null=放行，不在这里处理 */
const EXCEPTION_BLOCK_MESSAGES = {
  not_recurring: '只有周期任务支持单次例外（skip/move/clear）。',
  archived: '已归档的周期任务不能设置例外，请先恢复（life_update_task patch status=todo 或 active=true）。',
  paused: '已暂停的周期任务不能设置例外，请先启用（active=true）。',
  invalid_date: '日期格式必须为 YYYY-MM-DD。',
  past: '不能跳过 / 改期今天之前的排程。',
  invalid_target: '改期目标不能早于今天。',
  same_date: '改期目标不能与原日期相同。',
  after_end: '超出结束重复日期（end_date）。',
  done: '这一次已完成，不能跳过 / 改期。',
  already: '这一次已经是跳过状态，无需重复 skip。',
  moved_in: '这一天是改期移入的目标日，不能跳过 / 改期（请先清除源日期的例外）。',
  not_scheduled: '该日期不是这条周期的排程日。',
  target_done: '目标日期已完成，不能再改期进去。',
  none: '该日期没有例外可清除。'
};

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
        schedType: t.schedType || 'none', schedN: t.schedN || 0, schedExtra: t.schedExtra || '',
        remindTime: t.remindTime || '', endDate: t.endDate || '',
        scheduleLabel: Tasks.scheduleLabel(t, day),
        checklist: Tasks.checklistItems(t, day)
      }));
      const goals = (all.goals && all.goals[ym]) || [];

      /* 月度收支统一走 domain 口径：有 financeSummaries 总账时优先总账，否则回退明细求和，
       * 与页面 Engine.financeStats 完全一致，避免 MCP overview 与月度收支页对不上。 */
      const fin = Engine.financeStats(all, ym);

      /* 最新体重复用 Health 口径：过滤无效体重、按日期升序取最后一条（同日稳定取末条），
       * 不能只按日期字符串倒序取 [0]（会把 weight 缺失/非法的记录当成最新）。 */
      const latestWeight = Health.latestWeight(Array.isArray(all.bodyMetrics) ? all.bodyMetrics : []);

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
          income: round2(fin.inc), expense: round2(fin.out), net: round2(fin.bal),
          budget: all.budgets && all.budgets[ym] !== undefined ? all.budgets[ym] : null
        },
        latest_weight: latestWeight ? { date: latestWeight.date, weight: latestWeight.weight } : null,
        workouts_this_week: { week, count: workoutStats.count, target: Health.WEEKLY_TARGET, minutes: workoutStats.minutes },
        points_balance: pointTotals.balance
      };
    },

    async tasks(a) {
      const [tasksRaw, logsRaw] = await Promise.all([client.getCollection('tasks'), client.getCollection('taskLogs')]);
      const all = arrayOf(tasksRaw, 'tasks').filter(Boolean);
      const logs = logsRaw && typeof logsRaw === 'object' && !Array.isArray(logsRaw) ? logsRaw : {};
      const day = today();
      let list = all;
      const status = a.status || 'open';
      /* 已结束重复（endDate < 今天）默认从 open / 各状态过滤里排除；archived 优先于 ended 展示；all 全含 */
      const notEnded = (t) => !(Tasks.isRecurring(t) && Tasks.isRecurringEnded(t, day));
      if (status === 'open') list = list.filter((t) => (t.status === 'todo' || t.status === 'doing') && notEnded(t));
      else if (status === 'archived') list = list.filter((t) => t.status === 'archived');
      else if (status !== 'all') list = list.filter((t) => t.status === status && notEnded(t));
      if (a.list_id !== undefined) list = list.filter((t) => t.listId === a.list_id);
      if (a.q) {
        const needle = a.q.toLowerCase();
        list = list.filter((t) => `${t.title || ''}\n${t.note || ''}`.toLowerCase().includes(needle));
      }
      list = list.slice().sort((x, y) =>
        String(x.dueDate || '9999-99-99').localeCompare(String(y.dueDate || '9999-99-99'))
        || ((PRIORITY_ORDER[x.priority] ?? 3) - (PRIORITY_ORDER[y.priority] ?? 3))
        || ((Number(x.sortOrder) || 0) - (Number(y.sortOrder) || 0)));
      const sliced = list.slice(0, a.limit ?? 50);
      return {
        total: list.length,
        items: sliced.map((t) => withChecklist(Tasks.isRecurring(t)
          ? Object.assign({}, t, { recurrence: Tasks.recurrenceSummary(t, (logs[t.id] && typeof logs[t.id] === 'object') ? logs[t.id] : {}, day) })
          : t, day))
      };
    },

    async task(a) {
      const [tasksRaw, logsRaw] = await Promise.all([client.getCollection('tasks'), client.getCollection('taskLogs')]);
      const all = arrayOf(tasksRaw, 'tasks').filter(Boolean);
      const hit = all.find((t) => t.id === a.id);
      if (!hit) throw new LifeSystemError('not_found', `找不到 id 为 ${a.id} 的任务。`);
      if (Tasks.isRecurring(hit)) {
        const logs = logsRaw && typeof logsRaw === 'object' && !Array.isArray(logsRaw) ? logsRaw : {};
        const bucket = logs[hit.id] && typeof logs[hit.id] === 'object' ? logs[hit.id] : {};
        return withChecklist(Object.assign({}, hit, { recurrence: Tasks.recurrenceSummary(hit, bucket, today()) }), today());
      }
      return withChecklist(hit, today());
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
    + '- tasks：任务列表；status 可选 open(默认，todo+doing，不含已结束重复 end_date 已过) / todo / doing / done / inbox / archived / all（all 含已结束重复，看 recurrence.ended），可配 list_id、q、limit；每条附 checklist 子任务数组 [{id,text,done}]（周期任务的 done 指今天）；周期任务条目附 recurrence 摘要（endDate / endLabel / ended / state: due|done|rest|skip|none / next / label / exceptions / missed / upcoming）\n'
    + '- task：单条任务，需要 id；附 checklist 子任务数组；周期任务同样附 recurrence 摘要（单次任务原样返回）\n'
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
    checklist: createChecklistSchema.optional().describe('子任务清单（轻量勾选项，不是独立任务）：字符串数组，如 ["写开题","找导师"]；新建时全部未勾选。勾选 / 改文字 / 增删用 life_update_task 的 checklist。'),
    list_id: idSchema.optional().describe('所属清单 id，默认 default；其他清单 id 用 life_query type=task_lists 查。'),
    status: z.enum(['inbox', 'todo', 'doing']).optional().describe('初始状态，默认 todo；周期任务固定为 todo。'),
    schedule_type: z.enum(['none', 'daily', 'everyN', 'weekly', 'weeklyOn', 'monthly', 'weeklyDays', 'monthlyWeekday', 'yearly', 'lunarYearly']).optional().describe('周期排程：none 单次（默认）/ daily 每天 / everyN 每 N 天（只在排程日出现）/ weekly 每周 N 次 / weeklyOn 每周几（按 schedule_n 1=周一…7=周日，只在当天出现）/ monthly 每月几号（按 due_date 的日号，只在当天出现）/ weeklyDays 每周多选（星期集合放 schedule_extra，如 "1,3,5"）/ monthlyWeekday 每月第 N 个周几（schedule_n 1..4=第1..4个、5=最后一个，星期放 schedule_extra 1..7）/ yearly 每年（按 due_date 月-日，2/29 非闰年落 2/28）/ lunarYearly 每年农历（农历月-日放 schedule_extra，如 "8-15"）。'),
    schedule_n: z.number().int().optional().describe('排程参数（实际允许范围按 schedule_type，越界/小数会被 validation_error 拒绝，不做静默 clamp）：everyN=间隔天数(2–365)，weekly=每周次数(1–7)，weeklyOn=星期几(1=周一…7=周日)，monthly=每隔几个月(1–12)，monthlyWeekday=序数(1..4 第几个、5=最后一个)；none/daily/weeklyDays/yearly/lunarYearly 忽略此值。不传时用该类型默认值。'),
    schedule_extra: z.string().max(64).optional().describe('排程附加参数（按 schedule_type）：weeklyDays=逗号分隔星期 1-7（如 "1,3,5"，至少 1 个）；monthlyWeekday=单个星期 1-7（与 schedule_n 1..4/5 组合）；lunarYearly=农历月-日 "M-D"（如 "8-15"，M 1-12、D 1-30）；其余类型必须为空。不传时按类型给默认值（weeklyDays "1,3,5"、monthlyWeekday "3"、lunarYearly 按 due_date 农历推导）。'),
    remind_time: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/).optional().describe('提醒时间 HH:MM（24 小时制，如 "09:30"）；空串清除；不传默认空。'),
    end_date: dateSchema.optional().describe('仅周期任务：结束重复日期 YYYY-MM-DD（含当天，次日起不再出现、不参与今日任务/无需/看板/日历/统计，不自动归档）；不传 = 永不结束。单次任务传了报 validation_error；不能早于周期起始日 due_date。')
  }).strict();

  add('life_create_task', '新建一条任务（写入 tasks；source 记为 mcp）。可带 schedule_type/schedule_n 做成周期任务（与界面同一套排程）；周期任务可带 end_date 设「结束重复」（含当天，次日起结束，不自动归档）；可带 checklist 字符串数组顺带建子任务（轻量勾选项）。', createTaskSchema, async (a) => {
    const list = arrayOf(await client.getCollection('tasks'), 'tasks').filter(Boolean);
    let listId = 'default';
    if (a.list_id !== undefined) {
      const lists = arrayOf(await client.getCollection('taskLists'), 'taskLists').filter(Boolean);
      if (!lists.some((l) => l.id === a.list_id && !l.archived)) {
        throw new LifeSystemError('not_found', `找不到清单 ${a.list_id}（用 life_query type=task_lists 看可用清单）。`);
      }
      listId = a.list_id;
    }
    const createType = a.schedule_type || 'none';
    /* schedule_n 写入口严格校验（三层共用 Tasks.scheduleParamBlock）：越界 / 小数直接 validation_error，不静默 clamp、不写库 */
    if (a.schedule_n !== undefined) {
      const nBlock = Tasks.scheduleParamBlock(createType, a.schedule_n);
      if (nBlock) throw new LifeSystemError('validation_error', `schedule_n：${nBlock.message}`);
    }
    const sc = Tasks.taskSchedule({ schedType: createType, schedN: a.schedule_n });
    const dueDate = a.due_date || (sc.type !== 'none' ? today() : '');
    /* schedule_extra：显式传入先过 scheduleExtraBlock（含空串，按类型严格）；未传按类型给默认（lunarYearly 从 dueDate 农历推导） */
    let schedExtra;
    if (a.schedule_extra !== undefined) {
      const eBlock = Tasks.scheduleExtraBlock(sc.type, a.schedule_extra);
      if (eBlock) throw new LifeSystemError('validation_error', `schedule_extra：${eBlock.message}`);
      schedExtra = String(a.schedule_extra).trim();
    } else {
      schedExtra = Tasks.scheduleDefaultExtra(sc.type, dueDate || today());
    }
    const item = {
      id: uid(), title: a.title, listId, status: sc.type !== 'none' ? 'todo' : (a.status || 'todo'),
      dueDate,
      priority: a.priority || 'none', note: (a.note || '').trim(), source: 'mcp', sourceId: '',
      createdAt: today(), completedAt: '', sortOrder: list.length,
      schedType: sc.type, schedN: sc.n, schedExtra, remindTime: a.remind_time || '', active: true, endDate: '', checklist: ''
    };
    /* 新建时附带的子任务：全部未勾选（不触发自动完成）；校验在 saveCollection 之前 */
    if (a.checklist !== undefined) {
      const built = Tasks.checklistReplace({ checklist: '' }, a.checklist, today(), uid);
      if (!built.ok) throw new LifeSystemError('validation_error', `checklist：${built.error}`);
      item.checklist = built.raw;
    }
    /* end_date 校验全部在 saveCollection 之前：任何错误都不写库 */
    if (a.end_date !== undefined && a.end_date !== '') {
      if (sc.type === 'none') {
        throw new LifeSystemError('validation_error', '单次任务没有「结束重复」；要设 end_date 请同时传 schedule_type 设为周期排程。');
      }
      const probe = { schedType: sc.type, schedN: sc.n, dueDate: item.dueDate, createdAt: item.createdAt, endDate: '' };
      const block = Tasks.endDateChangeBlock(probe, a.end_date, today());
      if (block) {
        if (block.code === 'before_anchor') {
          throw new LifeSystemError('validation_error', `结束重复日期不能早于周期起始日 ${item.dueDate}；请改 end_date 或先调整 due_date。`);
        }
        if (block.code === 'invalid') throw new LifeSystemError('validation_error', '结束重复日期必须是合法 YYYY-MM-DD。');
        throw new LifeSystemError('validation_error', '结束重复日期不合法。');
      }
      item.endDate = a.end_date;
    }
    /* 最终对象统一兜底（与 store.validateDump、UI 表单同源 Tasks.taskFieldErrors）：
     * 覆盖周期 status、schedN 范围、active、dueDate、endDate；任何错误都在 saveCollection 之前抛出。 */
    const createFieldErrors = Tasks.taskFieldErrors(item);
    if (createFieldErrors.length) {
      throw new LifeSystemError('validation_error', createFieldErrors.map((e) => e.message).join('；'));
    }
    await client.saveCollection('tasks', [...list, item]);
    return withChecklist(item, today());
  });

  const updateTaskSchema = z.object({
    id: idSchema.describe('要改的任务 id。'),
    patch: z.object({
      title: z.string().trim().min(1).max(200).optional(),
      due_date: z.union([dateSchema, z.literal('')]).optional().describe('YYYY-MM-DD；单次任务传空串可清空日期。周期任务的起始日是排程锚点：不能传空串（会 validation_error，要停用整条周期请用 status=archived 或 active=false）；固定日排程（everyN/weeklyOn/monthly）也不能改到今天之前（会按新锚点改写历史排程，需选今天或之后），daily/weekly 允许任意合法日期。'),
      priority: z.enum(['none', 'low', 'medium', 'high']).optional(),
      note: z.string().max(2000).optional(),
      checklist: taskChecklistSchema.optional().describe('子任务清单（整组替换）：数组元素 = 文字字符串（新子项）或 {id?, text, done?}。带已有 id 回传 = 保留该子项与勾选状态（可改 text / 改 done）；新子项可不带 id（自动生成，done 默认 false）；旧子项没出现在数组里 = 删除；传 [] 清空。单次任务 done 直接生效；周期任务的 done 指「今天」这一次（每次出现重新勾）。全部勾完会自动完成父任务（单次 status→done 并发任务积分；周期写 taskLogs 今天并发分）；周期任务今天不能完成（已归档/暂停/非排程日等）时会 validation_error 且不写库。'),
      list_id: idSchema.optional(),
      status: z.enum(['inbox', 'todo', 'doing', 'done', 'archived']).optional().describe('inbox/todo/doing/done/archived；周期任务只允许 todo 或 archived（设成 done/inbox/doing 会被拒绝：完成用 life_complete_task）。'),
      schedule_type: z.enum(['none', 'daily', 'everyN', 'weekly', 'weeklyOn', 'monthly', 'weeklyDays', 'monthlyWeekday', 'yearly', 'lunarYearly']).optional().describe('周期排程：none 单次（默认）/ daily 每天 / everyN 每 N 天（只在排程日出现）/ weekly 每周 N 次 / weeklyOn 每周几（按 schedule_n 1=周一…7=周日，只在当天出现）/ monthly 每月几号（按 due_date 的日号，只在当天出现）/ weeklyDays 每周多选（星期集合放 schedule_extra）/ monthlyWeekday 每月第 N 个周几（n 1..4/5，星期放 schedule_extra）/ yearly 每年（按 due_date 月-日）/ lunarYearly 每年农历（schedule_extra 为 "M-D"）。改成与当前不同的有效排程（type / 归一后的 n / extra 变化）会清空该任务旧的周期完成记录（taskLogs 整桶删除）；重复设置相同排程不清。'),
      schedule_n: z.number().int().optional().describe('排程参数（实际允许范围按最终 schedule_type，越界/小数会被 validation_error 拒绝，不做静默 clamp）：everyN=间隔天数(2–365)，weekly=每周次数(1–7)，weeklyOn=星期几(1=周一…7=周日)，monthly=每隔几个月(1–12)，monthlyWeekday=序数(1..4 第几个、5=最后一个)；none/daily/weeklyDays/yearly/lunarYearly 忽略此值。只改 schedule_type 且不传 schedule_n 时，自动用新类型默认 N（与界面一致）。仅当有效排程实际改变时才清空旧完成记录（如 weekly 1 次改 2 次）；同值重复提交不清。'),
      schedule_extra: z.string().max(64).optional().describe('排程附加参数：weeklyDays=逗号分隔 1-7（如 "1,3,5"）；monthlyWeekday=单个星期 1-7；lunarYearly=农历 "M-D"（如 "8-15"）；其余类型必须为空。同类型未传则保留原值；换类型未传则按新类型默认（lunarYearly 按最终 due_date 农历推导）。'),
      remind_time: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/).optional().describe('提醒时间 HH:MM（24 小时制）；空串清除；不传保持原值。'),
      active: z.boolean().optional().describe('仅周期任务：true 启用 / false 暂停（暂停后不进今日任务，记录保留）。对已归档任务传 true 等于「恢复并启用」（status 改回 todo）；单次任务传这个字段会被拒绝。'),
      end_date: z.union([dateSchema, z.literal('')]).optional().describe('周期任务的「结束重复」日期 YYYY-MM-DD（含当天，次日起视为已结束：不再进今日任务/无需/已完成/看板/日历/统计，归入派生池「已结束重复」，不自动改 status）；空串 = 永不结束（恢复重复）。单次任务传非空报 validation_error；不能早于周期起始日 due_date（报 validation_error）。把 schedule_type 改为 none 时自动清空 endDate。'),
      exception: z.object({
        date: dateSchema.describe('要操作的那一次排程日期 YYYY-MM-DD。'),
        action: z.enum(['skip', 'move', 'clear']).describe('skip=跳过 date 这一次；move=把 date 这一次改期到 to_date；clear=清除 date 上已设的例外（历史例外也可清）。'),
        to_date: dateSchema.optional().describe('仅 action=move：改期目标日期 YYYY-MM-DD（必填；不能早于今天、不能等于 date、不能晚于 end_date、目标日未完成）。')
      }).strict().optional().describe('单次排程例外（只影响这一次排程，不改整体排程与历史完成记录；写 taskLogs[taskId][date]：skip → "skip"，move → "moved:to_date"，clear → 删除该键）。skip = 跳过 date 这一次（date >= 今天、<= end_date、是排程日且未完成/未改期移入）；move = 把 date 这一次改期到 to_date；clear = 清除 date 上已设的例外。archived / active=false 的周期任务不能设 skip/move（先启用）；单次任务报 validation_error。若同一次 patch 同时改变了有效排程（schedule_type/schedule_n 使 type 或归一 n 变化），先按既有规则整桶清空旧 taskLogs，再在新日志上应用 exception。')
    }).strict().describe(`只填要改的字段（${TASK_PATCH_FIELDS.join(', ')}）。`)
  }).strict();

  add('life_update_task', '修改任务的部分字段（只改 patch 里传入的；没传的保持原样）。status 改成 done 会补 completedAt=今天，改成非 done 会清空 completedAt。周期任务的 status 只能是 todo 或 archived：设成 done / inbox / doing 会被拒绝（否则它会从所有列表里消失且无法恢复），完成请用 life_complete_task；周期任务可用 active=true/false 启用 / 暂停（对已归档任务传 active=true 等于恢复并启用）。修改 schedule_type/schedule_n 导致有效排程（type+n，经 taskSchedule 归一）实际变化时，会清空该任务旧的周期完成记录 taskLogs（避免改完当天仍显示已完成、weekly 本周名额被旧日志占用）；重复设置相同有效排程不清。周期任务可用 end_date 设「结束重复」（YYYY-MM-DD 含当天，次日起 ended：不进今日任务/无需/已完成/看板/日历/统计，不自动改 status；传空串恢复永不结束；单次任务传非空会被拒；schedule_type 改成 none 自动清空）。可用 exception 做单次例外（{date, action: skip|move|clear, to_date?}）：skip/move 只写 taskLogs 里这一次的标记，不改整体排程与历史完成记录；clear 清除已有例外；与排程变更同传时先整桶清空旧 taskLogs 再应用例外。所有校验通过后才写库，validation_error 不写 tasks/taskLogs。单次任务最终 status=done 写入成功后同样发任务完成积分（幂等；改回非 done 不撤分）；周期任务完成请用 life_complete_task。传 checklist 可整组替换子任务清单（见参数说明）；子项全部勾完会自动完成父任务（单次/周期同界面口径，积分幂等；周期任务今天不能完成会 validation_error 不写库）。',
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
      const day = today();
      /* 改前的有效排程（经 taskSchedule 归一），用于判断本次 patch 是否真的换了一套排程 */
      const oldSc = Tasks.taskSchedule(cur);
      const next = { ...cur };
      if (p.title !== undefined) next.title = p.title;
      if (p.due_date !== undefined) next.dueDate = p.due_date || '';
      if (p.priority !== undefined) next.priority = p.priority;
      if (p.note !== undefined) next.note = String(p.note || '').trim();
      /* 子任务清单整组替换：不合法直接 validation_error（不写库）；全部勾完的自动完成在下面统一处理 */
      let checklistRes = null;
      if (p.checklist !== undefined) {
        checklistRes = Tasks.checklistReplace(cur, p.checklist, day, uid);
        if (!checklistRes.ok) throw new LifeSystemError('validation_error', `checklist：${checklistRes.error}`);
        next.checklist = checklistRes.raw;
      }
      if (p.list_id !== undefined) next.listId = p.list_id;
      if (p.schedule_type !== undefined || p.schedule_n !== undefined || p.schedule_extra !== undefined) {
        /* 最终排程类型：本次传了 type 用新值，否则保留旧值（旧数据缺省按 none） */
        const finalType = p.schedule_type !== undefined ? p.schedule_type : (cur.schedType || 'none');
        /* 显式传 schedule_n：先按最终类型严格校验，越界 / 小数直接拒（不静默 clamp、不写库） */
        if (p.schedule_n !== undefined) {
          const nBlock = Tasks.scheduleParamBlock(finalType, p.schedule_n);
          if (nBlock) throw new LifeSystemError('validation_error', `schedule_n：${nBlock.message}`);
        }
        /* 未传 n 时：换了类型 → 用新类型 limits.def（与 UI setTaskSchedule 换类型回默认 N 对齐）；
         * 同类型只改 title 等不动 n → 保留旧 n，交给 taskSchedule 归一。 */
        let rawN;
        if (p.schedule_n !== undefined) rawN = p.schedule_n;
        else if (p.schedule_type !== undefined && finalType !== oldSc.type) rawN = Tasks.scheduleDefaultN(finalType);
        else rawN = cur.schedN;
        const sc = Tasks.taskSchedule({ schedType: finalType, schedN: rawN });
        next.schedType = sc.type;
        next.schedN = sc.n;
        /* extra：显式传入先过 scheduleExtraBlock（含空串）；换类型未传 → 新类型默认（lunarYearly 按最终锚点推导）；
         * 同类型未传 → 保留 cur.schedExtra（旧数据缺省 ''）。 */
        if (p.schedule_extra !== undefined) {
          const eBlock = Tasks.scheduleExtraBlock(sc.type, p.schedule_extra);
          if (eBlock) throw new LifeSystemError('validation_error', `schedule_extra：${eBlock.message}`);
          next.schedExtra = String(p.schedule_extra).trim();
        } else if (p.schedule_type !== undefined && finalType !== oldSc.type) {
          next.schedExtra = Tasks.scheduleDefaultExtra(sc.type, next.dueDate || cur.dueDate || day);
        } else {
          next.schedExtra = cur.schedExtra || '';
        }
        if (sc.type !== 'none') {
          if (next.active === undefined) next.active = true;
          if (!Engine.isValidDate(next.dueDate || '')) next.dueDate = today();
          if (next.status === 'done') { next.status = 'todo'; next.completedAt = ''; }
        }
      }
      /* remind_time：独立字段，传入即校验写入（空串 = 清除）；未传保持原值。不参与排程变化清日志。 */
      if (p.remind_time !== undefined) {
        if (p.remind_time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.remind_time)) {
          throw new LifeSystemError('validation_error', 'remind_time：应为 HH:MM（24 小时制，如 09:30）或空串');
        }
        next.remindTime = p.remind_time;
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
      /* 结束重复 end_date（步骤 3）：
       * 最终非周期（原本单次，或本次把 schedule_type 改成 none）→ 单次恒空，传非空拒绝；
       * 最终周期 → 显式传值走 endDateChangeBlock（before_anchor/invalid），不传则保留原值。 */
      if (!Tasks.isRecurring(next)) {
        if (p.end_date !== undefined && p.end_date !== '') {
          throw new LifeSystemError('validation_error', '单次任务不能设置结束重复；要设 end_date 请同时用 schedule_type 设为周期排程。');
        }
        next.endDate = '';
      } else if (p.end_date !== undefined) {
        const endBlock = Tasks.endDateChangeBlock(next, p.end_date, today());
        if (endBlock) {
          if (endBlock.code === 'before_anchor') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」的结束重复日期不能早于周期起始日 ${next.dueDate}，请改 due_date 或把 end_date 设为更晚的日期。`);
          }
          if (endBlock.code === 'invalid') throw new LifeSystemError('validation_error', '结束重复日期必须是合法 YYYY-MM-DD。');
          throw new LifeSystemError('validation_error', '结束重复日期不合法。');
        }
        next.endDate = p.end_date || '';
      } else {
        next.endDate = cur.endDate || '';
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
          /* 用「最终 endDate」校验：新锚点晚于结束日 → past_end（先改 end_date 或清空） */
          const anchorProbe = Object.assign({}, cur, { endDate: next.endDate });
          const anchorBlock = Tasks.anchorChangeBlock(anchorProbe, p.due_date, today());
          if (anchorBlock && anchorBlock.code === 'empty') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」的周期起始日必须是合法 YYYY-MM-DD 日期；要停掉整条周期请用 status=archived 或 active=false。`);
          }
          if (anchorBlock && anchorBlock.code === 'past') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」是固定日排程（每 N 天 / 每周几 / 每月几号），起始日不能改到过去——改到过去会按新锚点重算历史排程日期；请选今天或之后的日期（daily / weekly 类型允许任意合法日期）。`);
          }
          if (anchorBlock && anchorBlock.code === 'past_end') {
            throw new LifeSystemError('validation_error', `周期任务「${next.title}」的周期起始日不能晚于结束重复日期（${next.endDate}），请先改结束日期（end_date）或设为永不结束（end_date:""）。`);
          }
        }
      }
      /* 子任务全部勾完 → 自动完成父任务（与界面 toggleSubtask 同口径）：
       * - 单次任务：未完成且未归档 → status=done、completedAt=今天（下面的发分逻辑照常处理）
       * - 周期任务：今天能完成（recurringCompleteBlock 为 null）→ 写 taskLogs[今天]=true；今天不能完成 → validation_error 不写库
       * 先算好新的 taskLogs（schedChanged 会整桶清掉旧日志，按清完后的空桶判断），与 exception 合并后再统一落库。 */
      const newSc = Tasks.taskSchedule(next);
      /* type / n / extra 任一归一值变化才算换了一套排程（P0⑤）；remindTime 只是提醒，不清 taskLogs */
      const schedChanged = oldSc.type !== newSc.type || oldSc.n !== newSc.n || oldSc.extra !== newSc.extra;
      let autoRecurDay = false;
      let autoLogs = null;
      if (checklistRes && checklistRes.allDone) {
        if (Tasks.isRecurring(next)) {
          const logsRaw = await client.getCollection('taskLogs');
          const allLogs = logsRaw && typeof logsRaw === 'object' && !Array.isArray(logsRaw) ? logsRaw : {};
          const baseBucket = (!schedChanged && allLogs[a.id] && typeof allLogs[a.id] === 'object' && !Array.isArray(allLogs[a.id]))
            ? allLogs[a.id] : {};
          const block = Tasks.recurringCompleteBlock(next, baseBucket, day);
          if (block) {
            const msg = block.code === 'archived' ? `周期任务「${next.title}」已归档，不能勾选子任务；请先恢复`
              : block.code === 'ended' ? `周期任务「${next.title}」已结束重复，不能勾选子任务`
              : block.code === 'paused' ? `周期任务「${next.title}」已暂停，不能勾选子任务；请先启用`
              : block.code === 'skipped' ? `「${next.title}」今天这一次已跳过或已改期，不能勾选子任务；请先清掉当天例外`
              : `「${next.title}」今天无需（${Tasks.scheduleLabel(next, day)}${block.next ? '，下次 ' + block.next : ''}），不能勾选子任务`;
            throw new LifeSystemError('validation_error', msg + '。');
          }
          if (!baseBucket[day]) {
            autoLogs = Object.assign({}, allLogs);
            autoLogs[a.id] = Object.assign({}, baseBucket, { [day]: true });
            autoRecurDay = true;
          }
        } else if (next.status !== 'done' && next.status !== 'archived') {
          next.status = 'done';
          next.completedAt = next.completedAt || day;
        }
      }
      /* 最终对象统一兜底（与 store.validateDump、UI 表单同源 Tasks.taskFieldErrors）：
       * 覆盖周期 status、schedN 范围、active、dueDate、endDate、checklist；走到这里前面的细分校验都已通过，
       * 这里再拦一遍遗漏，错误均 validation_error，且在 saveCollection / taskLogs 之前抛出、不写任何集合。 */
      const updateFieldErrors = Tasks.taskFieldErrors(next);
      if (updateFieldErrors.length) {
        throw new LifeSystemError('validation_error', updateFieldErrors.map((e) => e.message).join('；'));
      }
      /* 步骤 6：taskLogs 变更（排程变化整桶清空 + 单次例外 + 子项全勾自动记今天）先在内存算好；
       * 所有校验通过后才统一 save tasks / taskLogs，validation_error 不写任何库。 */
      let logsDirty = false;
      let logs = null;
      if (schedChanged || p.exception !== undefined || autoLogs) {
        if (autoLogs) {
          logs = autoLogs;
        } else {
          const logsRaw = await client.getCollection('taskLogs');
          logs = logsRaw && typeof logsRaw === 'object' && !Array.isArray(logsRaw) ? logsRaw : {};
        }
        /* 有效排程变化：旧日志属于上一套排程，整桶清除（与 UI setTaskSchedule 同语义）；
         * 子项全勾已按新排程写好今天的记录（autoLogs）时不再删 */
        if (schedChanged && !autoLogs && logs[a.id] && typeof logs[a.id] === 'object' && !Array.isArray(logs[a.id])) {
          delete logs[a.id];
          logsDirty = true;
        }
        if (p.exception !== undefined) {
          const ex = p.exception;
          /* 排程刚变过 / 原桶缺失或不是对象 → 从空桶开始；否则浅拷贝原桶，避免原地改引用 */
          const bucket = ((schedChanged && !autoLogs) || !logs[a.id] || typeof logs[a.id] !== 'object' || Array.isArray(logs[a.id]))
            ? {} : Object.assign({}, logs[a.id]);
          if (ex.action === 'skip') {
            const block = Tasks.skipOccurrenceBlock(next, bucket, ex.date, day);
            if (block) throw new LifeSystemError('validation_error', EXCEPTION_BLOCK_MESSAGES[block.code] || '该日期不能设置跳过例外。');
            bucket[ex.date] = 'skip';
          } else if (ex.action === 'move') {
            if (!ex.to_date) throw new LifeSystemError('validation_error', 'action=move 需要 to_date（改期目标日期 YYYY-MM-DD）。');
            const block = Tasks.moveOccurrenceBlock(next, bucket, ex.date, ex.to_date, day);
            if (block) throw new LifeSystemError('validation_error', EXCEPTION_BLOCK_MESSAGES[block.code] || '该日期不能改期。');
            bucket[ex.date] = 'moved:' + ex.to_date;
          } else {
            const block = Tasks.clearExceptionBlock(next, bucket, ex.date);
            if (block) throw new LifeSystemError('validation_error', EXCEPTION_BLOCK_MESSAGES[block.code] || '该日期没有可清除的例外。');
            delete bucket[ex.date];
          }
          if (Object.keys(bucket).length === 0) delete logs[a.id];
          else logs[a.id] = bucket;
          logsDirty = true;
        }
        if (autoLogs) logsDirty = true;
      }
      list[idx] = next;
      await client.saveCollection('tasks', list);
      /* 本就没有该任务日志桶且无 exception 时不额外写 taskLogs；同值重复设置（含 daily 下 n 被归一为 1）不清。 */
      if (logsDirty) await client.saveCollection('taskLogs', logs);
      /* P1②：最终为单次任务且 status=done、写入成功后发任务完成积分。
       * earnTaskDone 按 source+ref(task@id@completedAt) 幂等：同日 done→todo→done 落同一 ref 不重发；
       * 只奖不罚——改回非 done 不撤分。周期任务 status 只能 todo/archived（上面已拦），周期完成走 life_complete_task。
       * 所有校验都在 saveCollection 之前抛出，校验失败不会读到/写入 pointLogs。 */
      if (!Tasks.isRecurring(next) && next.status === 'done') {
        const pointLogsRaw = await client.getCollection('pointLogs');
        const pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
        const doneDate = String(next.completedAt || '').slice(0, 10);
        const award = Points.earnTaskDone(pointLogs, next, doneDate);
        if (award.added) await client.saveCollection('pointLogs', award.logs);
      }
      /* P3：子项全勾把周期任务今天记完成 → 与 life_complete_task 同一套积分口径（每次 +1，每周 N 次达标再 +5，均幂等） */
      if (autoRecurDay) {
        const pointLogsRaw = await client.getCollection('pointLogs');
        let pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
        const doneAward = Points.earnTaskDone(pointLogs, next, day);
        pointLogs = doneAward.logs;
        const weekAward = Points.earnTaskWeek(pointLogs, next, logs, day);
        pointLogs = weekAward.logs;
        if (doneAward.added || weekAward.added) await client.saveCollection('pointLogs', pointLogs);
      }
      return withChecklist(next, day);
    }, { idempotentHint: true });

  add('life_complete_task', '把任务标记为已完成（status=done，completedAt=今天）；周期任务则记为「今天完成」（写 taskLogs，不改 status，下个周期自动回来）。周期任务只有启用中且今天应做才能记：已归档 / 已结束重复（end_date 已过）/ 已暂停 / 今天已跳过或已改期 / 固定日非排程日 / weekly 打满都返回 validation_error（归档先恢复启用；结束重复要恢复请把 end_date 改空串或未来日期；跳过/改期要恢复请 clear 当天例外）；已完成的任务重复调用无副作用。完成后按同一套 Points 规则发任务积分（单次/周期每次 +1，每周 N 次自然周达标再 +5，source+ref 幂等；跳过/改期不发）。',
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
          if (block.code === 'ended') throw new LifeSystemError('validation_error', `周期任务「${rec.title}」已结束重复（结束于 ${Tasks.endDateOf(rec)}），不能记完成；要恢复请 life_update_task patch end_date 改为空串或未来日期，要封存请 patch status=archived。`);
          if (block.code === 'paused') throw new LifeSystemError('validation_error', `周期任务「${rec.title}」已暂停，不能记完成；请先启用（life_update_task patch { active: true }）。`);
          if (block.code === 'skipped') throw new LifeSystemError('validation_error', `「${rec.title}」今天的这一次已跳过或已改期，不能记完成；要恢复请 life_update_task patch exception { date: "${day}", action: "clear" }（若是别处改期移入今天的，清源日期的例外）。`);
          throw new LifeSystemError('validation_error', `「${rec.title}」今天无需（${Tasks.scheduleLabel(rec, day)}${block.next ? '，下次 ' + block.next : ''}）；固定日任务只在当天记完成，每周 N 次打满后本周不再记。`);
        }
        if (logs[a.id] && logs[a.id][day]) return Object.assign(withChecklist(list[idx], day), { doneToday: day });
        logs[a.id] = Object.assign({}, logs[a.id] || {}, { [day]: true });
        await client.saveCollection('taskLogs', logs);
        /* P1②：taskLogs 写入成功后发任务积分。taskDone 每次完成 +1（ref=task@id@day，幂等）；
         * weekly「每周 N 次」自然周达标再 +5（earnTaskWeek 内部按 taskWeek@id@weekStart 每周幂等）。
         * 第三参传更新后的整个 taskLogs 集合（Points.earnTaskWeek 兼容整集合 / 单桶）。
         * 上面的 block 守卫全部先于写入抛出，校验失败不会走到这里，也不会写 pointLogs。 */
        const pointLogsRaw = await client.getCollection('pointLogs');
        let pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
        const doneAward = Points.earnTaskDone(pointLogs, rec, day);
        pointLogs = doneAward.logs;
        const weekAward = Points.earnTaskWeek(pointLogs, rec, logs, day);
        pointLogs = weekAward.logs;
        if (doneAward.added || weekAward.added) await client.saveCollection('pointLogs', pointLogs);
        return Object.assign(withChecklist(list[idx], day), { doneToday: day });
      }
      if (list[idx].status === 'done') return withChecklist(list[idx], today());
      const next = { ...list[idx], status: 'done', completedAt: list[idx].completedAt || today() };
      list[idx] = next;
      await client.saveCollection('tasks', list);
      /* P1②：单次任务完成发 +1（完成日取 completedAt；重复调用在上面的 status=done 提前返回，不重发）。 */
      const pointLogsRaw = await client.getCollection('pointLogs');
      const pointLogs = Array.isArray(pointLogsRaw) ? pointLogsRaw.filter(Boolean) : [];
      const doneDate = String(next.completedAt || '').slice(0, 10);
      const award = Points.earnTaskDone(pointLogs, next, doneDate);
      if (award.added) await client.saveCollection('pointLogs', award.logs);
      return withChecklist(next, today());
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
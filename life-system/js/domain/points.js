/* points.js — 积分系统纯函数层（余额 / 加分 / 里程碑 / 月度结算 / 兑换 / 默认商品）
 * 依赖：engine.js / rules-config.js；不碰 DOM / Vue，可 node 单测
 * 口径：只奖不罚；1 分 ≈ ¥1。加分全部幂等（source+ref 去重），重复加载/重复操作不重复发
 */
(function (global) {
  "use strict";
  const E = global.Engine, R = global.RULES;
  const P = R.POINTS;
  /* 任务积分依赖 Tasks（浏览器里 tasks.js 先于 points.js 加载；node 测试/工具里 require 兜底） */
  const T = global.Tasks || (typeof require === "function" ? require("./tasks.js") : null);

  /* 合法 YYYY-MM-DD（Tasks 可用时复用其校验，否则本地正则兜底） */
  function validTaskDate(d) {
    if (T && typeof T.isValidDate === "function") return T.isValidDate(d);
    return /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
  }
  /* earnTaskWeek 第三参兼容两种形状：整个 taskLogs 集合 {taskId:{date:val}}（UI/MCP/rebuild 常用），
   * 或直接传该任务的日志桶 {date:val}（单测/调用方已取桶）。 */
  function taskLogBucket(taskLogs, taskId) {
    if (!taskLogs || typeof taskLogs !== "object") return {};
    if (taskId && taskLogs[taskId] && typeof taskLogs[taskId] === "object") return taskLogs[taskId];
    return taskLogs;
  }

  /* 默认商城商品（1 分 ≈ ¥1；cat：放松 / 娱乐 / 餐饮 / 体验 / 实物 / 自定义） */
  const DEFAULT_ITEMS = [
    { id: "d-milktea", emoji: "🧋", name: "一杯奶茶/咖啡", cost: 10, cat: "放松", desc: "小确幸，随手奖励" },
    { id: "d-game", emoji: "🎮", name: "游戏 / 娱乐 2 小时", cost: 20, cat: "放松", desc: "挣来的娱乐时间" },
    { id: "d-movie", emoji: "🎬", name: "看一场电影", cost: 40, cat: "娱乐", desc: "周末休闲" },
    { id: "d-drama", emoji: "🛋️", name: "追剧 / 放空一整天", cost: 40, cat: "放松", desc: "不安排任务" },
    { id: "d-lie", emoji: "😴", name: "完全躺平一天", cost: 50, cat: "放松", desc: "彻底休息" },
    { id: "d-thing", emoji: "🛍️", name: "一件想买的小东西（≤¥100）", cost: 100, cat: "实物", desc: "本月限一次" },
    { id: "d-meal", emoji: "🍲", name: "一顿大餐（火锅/日料）", cost: 120, cat: "餐饮", desc: "好好吃一顿" },
    { id: "d-trip", emoji: "🚗", name: "周末短途 / 一日游", cost: 300, cat: "体验", desc: "出门走走" },
    { id: "d-spa", emoji: "💆", name: "一次按摩 / SPA", cost: 300, cat: "体验", desc: "放松身体" },
    { id: "d-wish", emoji: "🏆", name: "心愿大奖（自定义大额）", cost: 500, cat: "自定义", desc: "卓越月的大奖" }
  ];

  /* 已下架的默认商品：只从默认清单删掉还不够——老用户商城里已经补齐过的那几件会
   * 变成「自定义商品」赖着不走。这里保留下架前的定义快照，mergeDefaultItems 会把它清掉。
   * 判定：只有当商品的 name/cost/emoji/cat/desc 与快照完全一致（即用户没改过）才移除，
   * 改过的一律保留，尊重用户编辑。 */
  const RETIRED_ITEMS = [
    { id: "d-escape", emoji: "🎳", name: "密室逃脱 / 桌游一局", cost: 160, cat: "娱乐", desc: "约上朋友，玩到尽兴" },
    { id: "d-shoes", emoji: "👟", name: "一双心动的鞋 / 一件好衣服", cost: 200, cat: "实物", desc: "攒够了就去拿下" }
  ];

  function uid() { return global.Store ? global.Store.uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* 商品是否与下架快照逐字段一致（即用户从未编辑过） */
  function sameAsRetired(it, d) {
    return ["emoji", "name", "cost", "cat", "desc"].every((f) => it[f] === d[f]);
  }

  const Points = {
    DEFAULT_ITEMS,
    RETIRED_ITEMS,

    /* 统计：余额 / 累计获得 / 已花费 / 今日获得 */
    totals(logs, today) {
      let earned = 0, spent = 0, todayEarned = 0;
      (logs || []).forEach((l) => {
        const v = +l.points || 0;
        if (l.kind === "spend") spent += v;
        else { earned += v; if (l.date === today) todayEarned += v; }
      });
      return { balance: earned - spent, earned, spent, todayEarned };
    },

    /* 商城奖励总数上限（唯一来源 RULES.MAX_SHOP_ITEMS） */
    maxShopItems() { return (R && R.MAX_SHOP_ITEMS) || 15; },

    /* 还能不能再加一个（总数未达上限） */
    canAddShopItem(items) { return (items || []).length < Points.maxShopItems(); },

    /* 新增商品（纯函数）：校验名称 / 积分 / 上限。
     * 返回 { ok, items, item, msg }；失败时 items 原样返回。 */
    addShopItem(items, draft) {
      const list = (items || []).slice();
      const d = draft || {};
      const name = String(d.name || "").trim();
      const cost = +d.cost;
      if (!name) return { ok: false, items: list, item: null, msg: "奖励名称不能为空" };
      if (!cost || cost <= 0) return { ok: false, items: list, item: null, msg: "积分必须大于 0" };
      if (!Points.canAddShopItem(list)) {
        return { ok: false, items: list, item: null, msg: "最多 " + Points.maxShopItems() + " 个奖励，先删掉一个再添加" };
      }
      const item = {
        id: String(d.id || "").trim() || "my-" + uid(),
        emoji: String(d.emoji || "").trim(),
        name, cost,
        cat: d.cat || "自定义",
        desc: String(d.desc || "").trim()
      };
      list.push(item);
      return { ok: true, items: list, item, msg: "已添加：" + name };
    },

    /* 删除商品（纯函数）。
     * 删的是默认商品时，把 id 记进 retired —— 否则 mergeDefaultItems 下次刷新就把它补回来了。
     * 返回 { items, retired, item }；id 不存在时原样返回。 */
    removeShopItem(items, id, retired) {
      const list = (items || []).slice();
      const ret = (retired || []).slice();
      const idx = list.findIndex((x) => x.id === id);
      if (idx < 0) return { items: list, retired: ret, item: null };
      const item = list.splice(idx, 1)[0];
      if (DEFAULT_ITEMS.some((d) => d.id === id) && ret.indexOf(id) < 0) ret.push(id);
      return { items: list, retired: ret, item };
    },

    /* 按默认清单对齐商品列表，做三件事：
     * 1) 已存在的默认商品补齐缺失字段（emoji / cat），不覆盖用户编辑过的值；
     * 2) 默认清单里有、列表里没有的新商品追加进去（上架新奖励，老用户刷新即可看到），
     *    但跳过 retired（用户主动删掉的）与超上限的部分；
     * 3) 已下架的默认商品，若用户没改过则移除（改过的一律保留）。
     * 纯函数，不改动入参。返回 { items, added, removed, skipped }
     *   added   —— 本次新增的商品 id
     *   removed —— 本次下架清理掉的商品 id
     *   skipped —— 因上限未补入的默认商品 id */
    mergeDefaultItems(items, retired) {
      const retList = (retired || []).slice();
      /* 1) 下架清理 + 补字段 */
      const out = [];
      const removed = [];
      (items || []).forEach((it) => {
        const retired = RETIRED_ITEMS.find((x) => x.id === it.id);
        if (retired) {
          if (sameAsRetired(it, retired)) { removed.push(it.id); return; }
          out.push(it);           // 用户改过 → 当自定义商品保留
          return;
        }
        const d = DEFAULT_ITEMS.find((x) => x.id === it.id);
        if (!d) { out.push(it); return; }
        const ni = Object.assign({}, it);
        if (!ni.emoji && d.emoji) ni.emoji = d.emoji;
        if (!ni.cat && d.cat) ni.cat = d.cat;
        out.push(ni);
      });

      /* 2) 追加缺失的默认商品（跳过用户删过的、超上限的） */
      const has = new Set(out.map((x) => x.id));
      const added = [];
      const skipped = [];
      DEFAULT_ITEMS.forEach((d) => {
        if (has.has(d.id)) return;
        if (retList.indexOf(d.id) >= 0) return;       // 用户主动删过 → 不再补
        if (out.length >= Points.maxShopItems()) { skipped.push(d.id); return; }  // 已达上限
        out.push(JSON.parse(JSON.stringify(d)));
        added.push(d.id);
      });
      return { items: out, added, removed, skipped };
    },

    /* 是否已发过某奖励（source + ref 幂等） */
    hasRef(logs, source, ref) {
      return (logs || []).some((l) => l.source === source && l.ref === ref);
    },

    /* 加分（幂等）：已存在同 source+ref 则不重复发。返回 { logs, added } */
    award(logs, entry) {
      const list = (logs || []).slice();
      if (entry.ref && Points.hasRef(list, entry.source, entry.ref)) return { logs: list, added: null };
      const rec = {
        id: entry.id || uid(),
        date: entry.date || E.today(),
        kind: "earn",
        source: entry.source,
        points: +entry.points || 0,
        ref: entry.ref || "",
        note: entry.note || "",
        at: entry.at || new Date().toISOString()
      };
      list.push(rec);
      return { logs: list, added: rec };
    },

    /* 打卡 +1（每习惯·每天幂等；取消重打不重复发） */
    earnCheckin(logs, habitId, date) {
      return Points.award(logs, { source: "checkin", points: P.checkin, ref: habitId + "@" + date, date, note: "每日打卡" });
    },

    /* 任务完成 +1（单次/周期同价；同一任务同一完成日期幂等）。
     * task 无效 / date 非法 / date < taskSince 直接原样返回；skip/moved 源日不应调用本函数。
     * ref = task@<taskId>@<date>；只奖不罚，撤销完成不撤回已发积分。 */
    earnTaskDone(logs, task, date) {
      const base = logs || [];
      if (!task || !task.id || !validTaskDate(date)) return { logs: base, added: null };
      const since = P.taskSince || "";
      if (since && date < since) return { logs: base, added: null };
      return Points.award(base, {
        source: "taskDone", points: P.taskDone, ref: "task@" + task.id + "@" + date,
        date: date, note: "完成任务：" + (task.title || "")
      });
    },

    /* 「每周 N 次」周期任务自然周达标 +5（仅 weekly 排程；weeklyOn/daily/everyN/monthly 不发）。
     * 内部用 Tasks.weeklyGoalProgress；ref = taskWeek@<taskId>@<weekStart>，每周最多一次；
     * 未达成或 metDate < taskSince 不发。date 为本次完成日（用于定位自然周）。 */
    earnTaskWeek(logs, task, taskLogs, date) {
      const base = logs || [];
      if (!task || !task.id || !T || typeof T.weeklyGoalProgress !== "function") return { logs: base, added: null };
      const bucket = taskLogBucket(taskLogs, task.id);
      const prog = T.weeklyGoalProgress(task, bucket, date);
      if (!prog || !prog.met) return { logs: base, added: null };
      const since = P.taskSince || "";
      if (since && prog.metDate < since) return { logs: base, added: null };
      return Points.award(base, {
        source: "taskWeek", points: P.taskWeek, ref: "taskWeek@" + task.id + "@" + prog.weekStart,
        date: prog.metDate, note: "本周目标达成：" + (task.title || "") + "（" + prog.target + " 次）"
      });
    },

    /* 健康：记一次训练 +2（ref 用训练 id，改几次都只发一次） */
    earnHealthWorkout(logs, wo) {
      if (!wo || !wo.id) return { logs: logs || [], added: null };
      return Points.award(logs, {
        source: "healthWorkout", points: P.healthWorkout, ref: "wo@" + wo.id,
        date: wo.date || E.today(), note: "训练：" + (wo.type || "训练")
      });
    },

    /* 健康：周训练次数达标（ref 用周键，一周只发一次；未达标不发也不扣） */
    earnHealthWeek(logs, weekKey, count, date) {
      const target = (R.HEALTH && R.HEALTH.WEEKLY_WORKOUTS) || 3;
      if (!weekKey || !(count >= target)) return { logs: logs || [], added: null };
      return Points.award(logs, {
        source: "healthWeek", points: P.healthWeek, ref: "woWeek@" + weekKey,
        date: date || E.today(), note: "本周训练 " + count + " 次，达标"
      });
    },

    /* 健康：记一次体重 +2（同一日期只发一次，补录不重复给） */
    earnHealthWeigh(logs, date) {
      if (!date) return { logs: logs || [], added: null };
      return Points.award(logs, { source: "healthWeigh", points: P.healthWeigh, ref: "weigh@" + date, date, note: "记录体重" });
    },

    /* 体检积分计划：按自然年只认最早的一次体检（同一天多条指标算一次），
     * 并标出是否「按时复检」（距上一次体检 ≤ cycleDays；第一次体检没有参照，不算按时）。
     * 入参是 bodyChecks 全量（一条指标一行）。返回 [{ date, onTime }]，按日期升序 */
    healthCheckupPlan(checks) {
      const cycle = (R.HEALTH && R.HEALTH.CHECKUP && R.HEALTH.CHECKUP.cycleDays) || 365;
      const dates = Array.from(new Set((checks || []).filter((c) => c && c.date).map((c) => c.date))).sort();
      const seenYear = {};
      const out = [];
      dates.forEach((d, i) => {
        const y = String(d).slice(0, 4);
        if (seenYear[y]) return;
        seenYear[y] = true;
        const prev = i > 0 ? dates[i - 1] : null;
        const gap = prev ? E.daysBetween(prev, d) : null;
        out.push({ date: d, onTime: gap !== null && gap >= 0 && gap <= cycle });
      });
      return out;
    },

    /* 体检积分对账（纯函数）：按当前体检记录算应得的「记录体检 +20」与「按时复检 +10」。
     * 补发缺的、移除多出来的（删掉某天体检或删掉上一年记录后复检不再按时时都会用到）。
     * 返回 { logs, added, removed } */
    reconcileHealthCheckup(logs, checks) {
      const plan = Points.healthCheckupPlan(checks);
      const want = {};
      plan.forEach((p) => {
        want["checkup@" + p.date] = { source: "healthCheckup", points: P.healthCheckup, date: p.date, note: "记录体检" };
        if (p.onTime) want["checkupOnTime@" + p.date] = { source: "healthCheckupOnTime", points: P.healthCheckupOnTime, date: p.date, note: "按时复检" };
      });
      const srcs = ["healthCheckup", "healthCheckupOnTime"];
      const removed = [];
      let list = (logs || []).slice();
      list = list.filter((l) => {
        if (srcs.indexOf(l.source) < 0) return true;
        const w = want[l.ref];
        if (w && w.source === l.source) return true;
        removed.push(l);
        return false;
      });
      const added = [];
      Object.keys(want).forEach((ref) => {
        const w = want[ref];
        const r = Points.award(list, { source: w.source, points: w.points, ref, date: w.date, note: w.note });
        list = r.logs;
        if (r.added) added.push(r.added);
      });
      return { logs: list, added, removed };
    },

    /* 撤回健康奖励（删训练 / 删体重时用）：按 source + ref 精确移除，返回回退掉的分值 */
    revokeHealth(logs, source, ref) {
      const list = logs || [];
      const hit = list.filter((l) => l.source === source && l.ref === ref);
      return {
        logs: list.filter((l) => !(l.source === source && l.ref === ref)),
        reversed: hit.reduce((a, l) => a + (+l.points || 0), 0)
      };
    },

    /* 撤回月度目标奖励：移除对应幂等奖励流水，使余额回退且之后可重新完成再发。 */
    revokeGoalAward(logs, ym, goalId) {
      const ref = "goal@" + ym + "@" + goalId;
      const list = logs || [];
      const hit = list.find((l) => l.source === "goal" && l.ref === ref);
      return {
        logs: list.filter((l) => !(l.source === "goal" && l.ref === ref)),
        reversed: hit ? (+hit.points || 0) : 0
      };
    },

    /* 撤回年度目标奖励（评价改为不合格 / 取消评价时）：移除幂等流水，余额与统计回退。 */
    revokeYearGoalAward(logs, goalId) {
      const ref = "yg@" + goalId;
      const list = logs || [];
      const hit = list.find((l) => l.source === "yearGoal" && l.ref === ref);
      return {
        logs: list.filter((l) => !(l.source === "yearGoal" && l.ref === ref)),
        reversed: hit ? (+hit.points || 0) : 0
      };
    },

    /* 连续里程碑（live 入口）：传入当前连续天数，跨过 7/30/100 阈值即发（可多个）。
     * 每个「连续段」每档只发一次（live 用 E.calcStreak 的当前 streak；rebuild 用 streakPlan
     * 全局连续计划，两者产出的 ref 同构；rules-config「里程碑一次性」）：
     *  - 该档从未发过（首次达成 / 跳档补算）→ 发；
     *  - 已发过且本次 streak 恰好等于 k（断档后新连续段重新到达该档）→ 用新日期 ref 再发；
     *  - 已发过且 streak > k（同一连续段越过该档后的日常打卡）→ 不重发。
     * 旧实现 ref 带当天日期且每次打卡都调用，streak≥k 后每天都以新 ref 重发，
     * 真实库曾出现连续 9 天每天 +10、连续 4 天每天 +50 的重复流水。
     * 同一天重复调用由 award 的 source+ref 幂等兜底。返回 { logs, added } */
    streakAwards(logs, streak, date) {
      let list = (logs || []).slice();
      const added = [];
      /* 非法连续天数（NaN/Infinity/负数）直接不发：NaN 与任何阈值比较都为 false，
       * 旧写法会穿透 `streak < k` 守卫把 7/30/100 三档一次性误发（体检第二轮线索7 边界）。
       * 正常调用方 E.calcStreak 恒返回非负整数，这里只兜底直接调用/脏数据。 */
      if (!Number.isFinite(streak) || streak < 0) return { logs: list, added };
      Object.keys(P.streak).forEach((n) => {
        const k = +n;
        if (streak < k) return;
        const already = list.some((l) => l.source === "streak"
          && new RegExp("^streak" + k + "@").test(String(l.ref || "")));
        if (already && streak !== k) return;
        const r = Points.award(list, {
          source: "streak", points: P.streak[n],
          ref: "streak" + k + "@" + date, date, note: "连续打卡 " + k + " 天"
        });
        list = r.logs;
        if (r.added) added.push(r.added);
      });
      return { logs: list, added };
    },

    /* 连续里程碑计划（决策4：全局连续口径，rebuild 补算与 live 对照共用）。
     * 连续打卡 = 任一在场习惯当天完成即算该天连续（与 E.calcStreak 一致），不再按单个习惯
     * 分段——重叠的两个习惯同一天打卡只算一个连续日，避免对重叠习惯重复发奖。
     * 取 store.habitLogs 中所有「有完成记录且 <= today」的日期，再用 E.habitsOn + E.isDoneVal
     * 过滤出当天确实有人打卡的日期，按日期升序跑 run：与上一个有人打卡日相差恰好 1 天则
     * run+1，否则重置为 1；run===k（7/30/100）时产出一条计划。同一连续段 run 单调递增，
     * 每档只在恰好等于 k 的那天命中一次；断档后新段再达 k 会用新日期产出新 ref。
     * 返回 [{ k, date, ref, points }]，按日期升序；today 缺省取 E.today()。
     * 本函数只产出「应发计划」，幂等去重由 Points.award 的 source+ref 完成。 */
    streakPlan(store, today) {
      today = today || E.today();
      const logs = (store && store.habitLogs) || {};
      const ctx = E.habitCtx(store);
      const dateSet = new Set();
      Object.keys(logs).forEach((hid) => {
        const bucket = logs[hid] || {};
        Object.keys(bucket).forEach((d) => {
          if (d <= today && E.isDoneVal(bucket[d])) dateSet.add(d);
        });
      });
      const out = [];
      let run = 0, prev = null;
      Array.from(dateSet).sort().forEach((d) => {
        /* 完成记录落在存在期外等异常情况：当天没有在场习惯完成，不算打卡日 */
        const anyDone = E.habitsOn(store, d, ctx)
          .some((h) => E.isDoneVal(logs[h.id] && logs[h.id][d]));
        if (!anyDone) return;
        run = prev && E.daysBetween(prev, d) === 1 ? run + 1 : 1;
        prev = d;
        Object.keys(P.streak).forEach((n) => {
          const k = +n;
          if (run === k) {
            out.push({ k, date: d, ref: "streak" + k + "@" + d, points: P.streak[n] });
          }
        });
      });
      return out;
    },

    /* 月度结算（月份数据定型后调用，幂等）：全勤奖 + 月评分达标。返回 { logs, added }
     * 全勤口径（决策1）：整月（不按今天截断）每个「在场且应做」的习惯×日格子全部完成，
     *   且至少 1 个应做格（due>0）；非每日排程只看排程日，月中新建/首次打卡前、已归档
     *   存在期外的日子不计。判定复用 E.monthDueParts。
     * 月评分口径（决策2）：8 档与 9 档是同一奖项的不同等级，只保留单个 ref score@ym，
     *   历史最高档、只升不降：无流水按当前档新增（≥9=100，≥8=60）；已有且分值≥当前档不动；
     *   已有但分值<当前档则原地升级同一条流水（保留 id/date/ref/at 等其余字段，只改 points/note）；
     *   当前评分不足 8 不降级、不收回。Points.award 本身不改。
     * 注意：原地升级也计入 added（UI settleDue 仅在 added 非空时持久化 logs 并提示）。 */
    settleMonth(store, ym) {
      let list = (store.pointLogs || []).slice();
      const added = [];
      const run = (e) => {
        const r = Points.award(list, e);
        list = r.logs;
        if (r.added) added.push(r.added);
      };

      /* 全勤：整月应做格全部完成且 due>0（E.monthDueParts 为整月口径，不截断今天） */
      const parts = E.monthDueParts(store, ym);
      if (parts.full) {
        run({ source: "fullMonth", points: P.fullMonth, ref: "full@" + ym, date: ym + "-01", note: ym + " 月度全勤" });
      }

      /* 月评分：单 ref score@ym，只升不降（8/9 档同一奖项，不拆成两个 ref） */
      const score = E.monthScore(store, ym);
      const tier = score >= 9 ? 9 : (score >= 8 ? 8 : 0);
      if (tier) {
        const wantPoints = P.monthScore[tier];
        const wantNote = ym + " 月评分 ≥" + tier;
        const existing = list.find((l) => l.source === "monthScore" && l.ref === "score@" + ym);
        if (!existing) {
          run({ source: "monthScore", points: wantPoints, ref: "score@" + ym, date: ym + "-01", note: wantNote });
        } else if ((+existing.points || 0) < wantPoints) {
          /* 原地升级：保留 id/date/ref/at 等其余字段，只改 points/note。
           * 用新对象替换数组元素，避免改到 store.pointLogs 原对象（纯函数约定）。 */
          const upgraded = Object.assign({}, existing, { points: wantPoints, note: wantNote });
          list = list.map((l) => (l === existing ? upgraded : l));
          added.push(upgraded);
        }
        /* 已有分值 >= 当前档：不动（含 9 档后降到 8 档：不降级、不收回） */
      }

      return { logs: list, added };
    },

    /* 兑换：校验商品与余额，写 spend 流水 + 兑换记录。
     * 返回 { ok, msg, logs, redemption, redemptions } */
    redeem(logs, redemptions, item, today) {
      const base = { logs: logs || [], redemptions: redemptions || [] };
      if (!item) return Object.assign({ ok: false, msg: "商品不存在" }, base);
      const t = Points.totals(logs, today);
      if (t.balance < item.cost)
        return Object.assign({ ok: false, msg: "积分不足，还差 " + (item.cost - t.balance) + " 分" }, base);
      const list = (logs || []).slice();
      const id = uid();
      list.push({ id, date: today, kind: "spend", source: "redeem", points: item.cost, ref: item.id + "@" + today, note: "兑换：" + item.name, at: new Date().toISOString() });
      const redemption = { id: "r" + id, logId: id, date: today, itemId: item.id, name: item.name, cost: item.cost };
      const rds = (redemptions || []).slice();
      rds.unshift(redemption);
      return { ok: true, msg: "已兑换：" + item.name, logs: list, redemption, redemptions: rds };
    },

    /* 撤销兑换（回撤）：按 spend 流水 id 删除该笔兑换支出流水与对应兑换记录，余额自动退回。
     * 幂等：记录不存在/已撤销时原样返回、refunded=0。返回 { logs, redemptions, refunded } */
    revokeByLogId(logs, redemptions, logId) {
      const src = logs || [];
      const hit = src.find((l) => l.id === logId && l.kind === "spend" && l.source === "redeem");
      /* 只有命中兑换支出流水才删流水；传入 earn 等无关 id 时原样返回，避免误删积分流水 */
      const list = hit ? src.filter((l) => l.id !== logId) : src.slice();
      const rds = (redemptions || []).filter(
        (r) => !(r.logId === logId || r.id === "r" + logId)
      );
      return { logs: list, redemptions: rds, refunded: hit ? hit.points : 0 };
    },

    /* 历史积分补算（幂等）：扫描已有数据，补发所有应得的 earn 流水。
     * 用于积分功能上线后，把本月 / 历史已完成行为一次性补上；重复执行不重发。
     * store: {habits,habitLogs,goals,yearGoals,weekScores,monthSummaries,pointLogs,settings,tasks,taskLogs}
     * 返回 { logs, added, points } */
    rebuild(store, today) {
      let list = (store.pointLogs || []).slice();
      const added = [];
      const run = (e) => { const r = Points.award(list, e); list = r.logs; if (r.added) added.push(r.added); };
      today = today || E.today();

      /* 1) 打卡 +1（每个完成的 习惯×日期），并收集每习惯完成日期 */
      const hl = store.habitLogs || {};
      const doneDates = {};
      Object.keys(hl).forEach((hid) => {
        const arr = [];
        Object.keys(hl[hid] || {}).forEach((d) => {
          if (E.isDoneVal(hl[hid][d])) {
            arr.push(d);
            run({ source: "checkin", points: P.checkin, ref: hid + "@" + d, date: d, note: "每日打卡（补算）" });
          }
        });
        doneDates[hid] = arr.sort();
      });

      /* 2) 连续里程碑（决策4 全局连续口径）：streakPlan 按「任一在场习惯当天完成」的打卡日
       * 跑全局 run，逐条 award（source+ref 幂等）；与 live streakAwards 产出同一组 ref，
       * 重叠习惯不再按习惯分段重复发奖。 */
      Points.streakPlan(store, today).forEach((p) => {
        run({ source: "streak", points: p.points, ref: p.ref, date: p.date, note: "连续打卡 " + p.k + " 天（补算）" });
      });

      /* 3) 月度目标完成 */
      const goals = store.goals || {};
      Object.keys(goals).forEach((ym) => {
        (goals[ym] || []).forEach((g) => {
          if (E.goalProgress(g) >= 1) run({ source: "goal", points: P.goal, ref: "goal@" + ym + "@" + g.id, date: today, note: "完成目标：" + g.text });
        });
      });

      /* 4) 周复盘（有该周评分即算完成） */
      const ws = store.weekScores || {};
      Object.keys(ws).forEach((wk) => {
        run({ source: "weekReview", points: P.weekReview, ref: "week@" + wk, date: today, note: "完成 " + wk + " 周复盘（补算）" });
      });

      /* 5) 月总结（亮点/不足/计划任一非空才算） */
      const ms = store.monthSummaries || {};
      Object.keys(ms).forEach((ym) => {
        const v = ms[ym] || {};
        if (String(v.highlights || v.shortcomings || v.nextPlan || "").trim())
          run({ source: "monthSummary", points: P.monthSummary, ref: "ms@" + ym, date: today, note: "写 " + ym + " 月总结（补算）" });
      });

      /* 6) 财务：已评价的大额支出与已完成的财务月度复盘 */
      (store.transactions || []).forEach((t) => {
        if (t.type === "out" && t.review_verdict && t.id) {
          run({ source: "financeExpenseReview", points: P.financeExpenseReview, ref: "tx@" + t.id, date: t.reviewed_at ? String(t.reviewed_at).slice(0, 10) : today, note: "评价大额支出：" + (t.category || "未分类") + "（补算）" });
        }
      });
      Object.keys(store.financeReviews || {}).forEach((ym) => {
        const v = store.financeReviews[ym] || {};
        if (String(v.highlights || v.shortcomings || v.nextPlan || "").trim())
          run({ source: "financeMonthReview", points: P.financeMonthReview, ref: "finance-review@" + ym, date: today, note: "完成 " + ym + " 财务月度复盘（补算）" });
      });

      /* 7) 年度目标完成 */
      (store.yearGoals || []).forEach((g) => {
        if (g.done) run({ source: "yearGoal", points: P.yearGoal, ref: "yg@" + g.id, date: today, note: "完成年度目标：" + g.text });
      });

      /* 8) 历史完整月份结算（全勤 + 评分档）；本月数据未定型不结 */
      const cur = E.currentMonthKey();
      const ymSet = new Set();
      Object.keys(doneDates).forEach((hid) => doneDates[hid].forEach((d) => { const ym = d.slice(0, 7); if (ym < cur) ymSet.add(ym); }));
      Object.keys(goals).forEach((ym) => { if (ym < cur) ymSet.add(ym); });
      Object.keys(ws).forEach((wk) => {
        const m = /^(\d{4})-W(\d{2})$/.exec(wk);
        if (m) { const mon = E.mondayOfWeek(+m[1], +m[2]); const ym = mon.slice(0, 7); if (ym < cur) ymSet.add(ym); }
      });
      [...ymSet].sort().forEach((ym) => {
        const sub = {
          habits: store.habits, habitLogs: store.habitLogs, goals: store.goals,
          weekScores: store.weekScores, settings: store.settings, pointLogs: list
        };
        const r = Points.settleMonth(sub, ym);
        list = r.logs;
        r.added.forEach((x) => added.push(x));
      });

      /* 9) 健康：每次训练 / 每周训练达标 / 每次称重 / 每年体检（都靠 source+ref 幂等，重复执行不重发） */
      const healthWorkouts = store.workouts || [];
      healthWorkouts.forEach((w) => {
        if (!w || !w.date) return;
        const rw = Points.earnHealthWorkout(list, w);
        list = rw.logs;
        if (rw.added) added.push(rw.added);
        const wk = E.weekKeyOf(w.date);
        const st = global.Health ? global.Health.weekStats(healthWorkouts, wk) : null;
        const rwk = Points.earnHealthWeek(list, wk, st ? st.count : 0, w.date);
        list = rwk.logs;
        if (rwk.added) added.push(rwk.added);
      });
      (store.bodyMetrics || []).forEach((m) => {
        if (!m || !m.date) return;
        const rw = Points.earnHealthWeigh(list, m.date);
        list = rw.logs;
        if (rw.added) added.push(rw.added);
      });
      const rck = Points.reconcileHealthCheckup(list, store.bodyChecks || []);
      list = rck.logs;
      rck.added.forEach((x) => added.push(x));

      /* 10) 任务（P1②）：单次按 status==="done" + completedAt 日期；周期按 taskLogs 的 done 日志日期。
       * 全部只处理 >= taskSince && <= today；weekly 任务对每个 done 日期尝试 earnTaskWeek（内部按周幂等）。
       * 只读 taskLogs、不改历史日志、不删任何已有流水；skip/moved 源日不是 done，自然不发分。 */
      const taskSince = P.taskSince || "";
      const taskToday = today;
      (store.tasks || []).forEach((t) => {
        if (!t || !t.id) return;
        if (!T || !T.isRecurring(t)) {
          if (t.status === "done" && t.completedAt) {
            const d = String(t.completedAt).slice(0, 10);
            if (validTaskDate(d) && (!taskSince || d >= taskSince) && d <= taskToday) {
              const rd = Points.earnTaskDone(list, t, d);
              list = rd.logs;
              if (rd.added) added.push(rd.added);
            }
          }
          return;
        }
        const lg = (store.taskLogs && store.taskLogs[t.id]) || {};
        Object.keys(lg).forEach((d) => {
          if (!validTaskDate(d) || (!taskSince || d < taskSince) || d > taskToday) return;
          if (!T.isDoneVal(lg[d])) return; // skip / moved: 源日不算完成
          const rd = Points.earnTaskDone(list, t, d);
          list = rd.logs;
          if (rd.added) added.push(rd.added);
          const rw = Points.earnTaskWeek(list, t, store.taskLogs || {}, d);
          list = rw.logs;
          if (rw.added) added.push(rw.added);
        });
      });

      return { logs: list, added, points: added.reduce((a, b) => a + b.points, 0) };
    }
  };

  global.Points = Points;
  // node 端（单测）复用
  if (typeof module !== "undefined" && module.exports) module.exports = Points;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.points", ["domain.engine", "core.rules", "domain.tasks"], Points);
})(typeof window !== "undefined" ? window : global);

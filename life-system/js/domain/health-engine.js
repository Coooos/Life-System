/* health-engine.js — 健康页纯函数层（体重 / 训练 / 体检 / 伤病）
 * 依赖：engine.js（日期与周键）、rules-config.js（HEALTH 规则块）
 * 约定：不碰 DOM、不写存储，入参是 store 里的数组，出参直接喂模板。
 *
 * 为什么不做热量与动作组数：这个系统是「事后一分钟补记」，逐组录入与食物库都会
 * 在两周内被放弃。健康页只追求两件事——数值有连续曲线、事件有结构化一条。
 */
(function (global) {
  "use strict";
  const E = global.Engine, R = global.RULES;
  const H = (R && R.HEALTH) || {};

  const WEEKLY_TARGET = H.WEEKLY_WORKOUTS || 3;
  const RPE_MIN = H.RPE_MIN || 1;
  const RPE_MAX = H.RPE_MAX || 10;
  const BAND_PCT = H.WEIGHT_BAND_PCT || 1;

  /* 数值清洗：空串 / null / "abc" 一律回 null，不能变 0（0 会被当成真实体重画进曲线） */
  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function r1(v) { return Math.round(v * 10) / 10; }

  function dayDiff(from, to) {
    if (!from || !to) return null;
    const a = new Date(from + "T00:00:00");
    const b = new Date(to + "T00:00:00");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  function addDays(date, n) {
    const d = new Date(date + "T00:00:00");
    if (isNaN(d)) return "";
    d.setDate(d.getDate() + n);
    return E.ymd(d);
  }

  const Health = {
    WEEKLY_TARGET,
    RPE_MIN,
    RPE_MAX,

    /* ---------- 身体数据 ---------- */

    /* BMI（中国成人标准分档）：缺身高就返回 null，不猜 */
    bmi(weightKg, heightCm) {
      const w = num(weightKg), h = num(heightCm);
      if (!w || !h || w <= 0 || h <= 0) return null;
      const m = h / 100;
      return r1(w / (m * m));
    },

    /* 18.5 / 24 / 28 三条线是中国成人标准，不是 WHO 的 25/30 */
    bmiLabel(v) {
      const b = num(v);
      if (b === null) return "";
      if (b < 18.5) return "偏瘦";
      if (b < 24) return "正常";
      if (b < 28) return "超重";
      return "肥胖";
    },

    /* 按日期升序、只保留有体重的那几条；同日多条去重保留「当日最后一条」。
     * 产品口径与健康页保存一致（app-health 保存时按 date upsert，正常存活数据每日一条）；
     * 导入 / MCP / 旧数据可能出现同日多条，若全保留，折线会在同一 x 上出现相邻两点、
     * 按索引布点的图表被扭曲，latestWeight 也只靠数组顺序兜底。
     * 同日取舍：优先 created_at/updated_at 时间戳更晚者；时间戳缺失或相同则取输入序靠后者。 */
    weightSeries(metrics) {
      /* 有效体重：有日期、数值有限且为正（UI 保存已拦 <=0，这里给导入/MCP/旧数据根因兜底） */
      const valid = (metrics || []).filter((m) => {
        if (!m || !m.date) return false;
        const w = num(m.weight);
        return w !== null && w > 0;
      });
      const byDate = new Map();
      valid.forEach((m, i) => {
        const key = String(m.date);
        const cur = byDate.get(key);
        if (!cur) { byDate.set(key, { m, i }); return; }
        const ts = (x) => String(x.created_at || x.updated_at || "");
        const ct = ts(m), pt = ts(cur.m);
        if (ct > pt || (ct === pt && i > cur.i)) byDate.set(key, { m, i });
      });
      return Array.from(byDate.values())
        .sort((a, b) => String(a.m.date).localeCompare(String(b.m.date)))
        .map(({ m }) => ({ id: m.id, date: m.date, weight: num(m.weight) }));
    },

    latestWeight(metrics) {
      const s = Health.weightSeries(metrics);
      return s.length ? s[s.length - 1] : null;
    },

    /* 最近一条 vs N 天前最近一条的差值（拿不到基准就 null，不按 0 算） */
    weightDelta(metrics, days) {
      const s = Health.weightSeries(metrics);
      if (s.length < 2) return null;
      const last = s[s.length - 1];
      const baseDate = addDays(last.date, -(days || 30));
      let base = null;
      for (const row of s) { if (row.date <= baseDate) base = row; }
      if (!base) base = s[0];
      if (!base || base.date === last.date) return null;
      return r1(last.weight - base.weight);
    },

    /* 单周掉/涨太快提示：超过体重的 1% 就不是「正常波动」了 */
    weightBand(latestWeight, weeklyDelta) {
      const w = num(latestWeight), d = num(weeklyDelta);
      if (!w || d === null) return null;
      const limit = r1((w * BAND_PCT) / 100);
      if (Math.abs(d) <= limit) return { fast: false, limit };
      return { fast: true, limit, dir: d > 0 ? "up" : "down" };
    },

    /* 三围：胸 / 腰 / 臀各自取「最近一次有值」与「最早一次有值」算变化。
     * 三列都可空 —— 有人只量腰，不能因为缺胸围就把整段时间轴丢掉。 */
    girthStats(metrics, keys) {
      const list = (keys || ["chest", "waist", "hip"]);
      const rows = (metrics || [])
        .filter((m) => m && m.date)
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const out = {};
      list.forEach((k) => {
        const pts = rows.filter((m) => num(m[k]) !== null).map((m) => ({ date: m.date, v: num(m[k]) }));
        if (!pts.length) { out[k] = null; return; }
        const first = pts[0], now = pts[pts.length - 1];
        out[k] = {
          now: now.v, date: now.date, first: first.v,
          delta: r1(now.v - first.v), count: pts.length
        };
      });
      return out;
    },

    /* 本月有没有记过任何一条健康数据（提醒用，四类都算） */
    monthLogged(collections, ym) {
      const c = collections || {};
      const inMonth = (d) => !!d && String(d).slice(0, 7) === ym;
      return (c.bodyMetrics || []).some((x) => x && inMonth(x.date))
        || (c.workouts || []).some((x) => x && inMonth(x.date))
        || (c.bodyChecks || []).some((x) => x && inMonth(x.date))
        || (c.injuries || []).some((x) => x && inMonth(x.startedDate));
    },

    /* ---------- 训练 ---------- */

    /* 某一周的训练统计；met = 达到周目标次数 */
    weekStats(workouts, weekKey) {
      const rows = (workouts || []).filter((w) => w && w.date && E.weekKeyOf(w.date) === weekKey);
      const minutes = rows.reduce((a, w) => a + (num(w.minutes) || 0), 0);
      const rpes = rows.map((w) => num(w.rpe)).filter((v) => v !== null && v > 0);
      const rpeAvg = rpes.length ? r1(rpes.reduce((a, b) => a + b, 0) / rpes.length) : null;
      return { count: rows.length, minutes, rpeAvg, met: rows.length >= WEEKLY_TARGET };
    },

    /* 近 n 周的柱状数据（含本周），week 号越大越靠右 */
    weekSeries(workouts, endWeek, n) {
      const list = [];
      for (let i = (n || 8) - 1; i >= 0; i--) {
        const wk = E.shiftWeek(endWeek, -i);
        const st = Health.weekStats(workouts, wk);
        list.push({
          key: wk,
          label: "W" + String(wk).split("-W")[1],
          count: st.count,
          minutes: st.minutes,
          met: st.met
        });
      }
      return list;
    },

    /* 训练年度热力图：按周分列（周一在顶、周日在底），默认 53 列 ≈ 一年，最后一列是本周。
     * 每格 { date, count, minutes, level(0–3), future }；level 按当天训练次数分档：0 / 1 / 2 / ≥3。
     * months 是月份标签（标在含当月 1 号的那一列；首列不是 1 号时补标首列月份）。 */
    heatmap(workouts, today, weeks) {
      const n = weeks || 53;
      const byDay = {};
      (workouts || []).forEach((w) => {
        if (!w || !w.date) return;
        const k = String(w.date);
        if (!byDay[k]) byDay[k] = { count: 0, minutes: 0 };
        byDay[k].count++;
        byDay[k].minutes += num(w.minutes) || 0;
      });
      const t = today || E.today();
      const td = new Date(t + "T00:00:00");
      if (isNaN(td)) return { cols: [], months: [], total: 0, activeDays: 0 };
      const monday = new Date(td);
      monday.setDate(td.getDate() - ((td.getDay() + 6) % 7) - (n - 1) * 7);
      const cols = [], months = [];
      let total = 0, activeDays = 0;
      for (let c = 0; c < n; c++) {
        const days = [];
        for (let r = 0; r < 7; r++) {
          const d = new Date(monday);
          d.setDate(monday.getDate() + c * 7 + r);
          const date = E.ymd(d);
          const hit = byDay[date];
          const future = date > t;
          const count = future || !hit ? 0 : hit.count;
          if (count) { total += count; activeDays++; }
          days.push({
            date, count,
            minutes: hit ? hit.minutes : 0,
            level: Math.min(3, count),
            future
          });
          if (!future && d.getDate() === 1) months.push({ col: c, label: (d.getMonth() + 1) + "月" });
        }
        cols.push(days);
      }
      /* 首列若离下一个月标签太近（<4 列），不补标首列月份，避免两个标签叠在一起 */
      if (cols.length && months.length && !months.some((m) => m.col === 0) && months[0].col >= 4) {
        months.unshift({ col: 0, label: (monday.getMonth() + 1) + "月" });
      }
      return { cols, months, total, activeDays };
    },

    /* 某月训练汇总（月度报告与复盘用） */
    monthStats(workouts, ym) {
      const rows = (workouts || []).filter((w) => w && w.date && String(w.date).slice(0, 7) === ym);
      const minutes = rows.reduce((a, w) => a + (num(w.minutes) || 0), 0);
      const days = new Set(rows.map((w) => w.date));
      return { count: rows.length, minutes, days: days.size };
    },

    /* 连续有训练的周数（从本周往回数；本周还没练不算断，继续看上周） */
    weekStreak(workouts, today) {
      let wk = E.weekKeyOf(today || E.today());
      let streak = 0;
      const cur = Health.weekStats(workouts, wk);
      if (!cur.count) wk = E.shiftWeek(wk, -1);
      for (let i = 0; i < 520; i++) {
        const st = Health.weekStats(workouts, wk);
        if (!st.count) break;
        streak++;
        wk = E.shiftWeek(wk, -1);
      }
      return streak;
    },

    /* ---------- 体检 ---------- */

    /* 最近一次体检：以日期为单位聚合（同一天的多条指标算一次） */
    checkup(checks, today, cycleDays, leadDays) {
      const cycle = num(cycleDays) || (H.CHECKUP && H.CHECKUP.cycleDays) || 365;
      const lead = num(leadDays) || (H.CHECKUP && H.CHECKUP.leadDays) || 30;
      const rows = (checks || []).filter((c) => c && c.date);
      if (!rows.length) return { last: null, next: "", daysLeft: null, status: "none", items: [] };
      const last = rows.map((c) => c.date).sort().slice(-1)[0];
      const items = rows.filter((c) => c.date === last);
      const next = addDays(last, cycle);
      const daysLeft = dayDiff(today || E.today(), next);
      let status = "ok";
      if (daysLeft !== null && daysLeft < 0) status = "overdue";
      else if (daysLeft !== null && daysLeft <= lead) status = "due";
      return { last, next, daysLeft, status, items };
    },

    /* ---------- 伤病 ---------- */

    /* 进行中（endedDate 空）/ 已恢复；天数按各自口径算
     * 复发次数 = 同一部位的记录条数（含本次） */
    injuryStats(injuries, today) {
      const t = today || E.today();
      const rows = (injuries || []).filter((x) => x && x.part && x.startedDate);
      const partCount = {};
      rows.forEach((x) => { partCount[x.part] = (partCount[x.part] || 0) + 1; });
      const active = [];
      const recovered = [];
      rows.forEach((x) => {
        const days = x.endedDate ? dayDiff(x.startedDate, x.endedDate) : dayDiff(x.startedDate, t);
        const row = {
          id: x.id, part: x.part, startedDate: x.startedDate, endedDate: x.endedDate || "",
          cause: x.cause || "", severity: num(x.severity) || 0, note: x.note || "",
          days, dayNo: days + 1, recurrences: partCount[x.part] || 1
        };
        (x.endedDate ? recovered : active).push(row);
      });
      active.sort((a, b) => String(b.startedDate).localeCompare(String(a.startedDate)));
      recovered.sort((a, b) => String(b.startedDate).localeCompare(String(a.startedDate)));
      return { active, recovered, partCount, total: rows.length };
    },

    /* 最近一条记录（用来回填表单的日期，省一次点日历） */
    latestWorkout(workouts) {
      const rows = (workouts || []).filter((w) => w && w.date).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return rows[0] || null;
    },

    /* ---------- AI 体型提示词（方案 A：本地拼提示词，不调模型、不联网） ---------- */

    /* 围度档案字段（cm）：顺序即表单/提示词里的顺序；height/weight/bodyFat 来自现有记录，不在这里重复录 */
    DIM_FIELDS: [
      { key: "head", label: "头围" },
      { key: "neck", label: "颈围" },
      { key: "shoulder", label: "肩宽" },
      { key: "chest", label: "胸围" },
      { key: "waist", label: "腰围" },
      { key: "hip", label: "臀围" },
      { key: "arm", label: "上臂围" },
      { key: "forearm", label: "前臂围" },
      { key: "wrist", label: "手腕围" },
      { key: "thigh", label: "大腿围" },
      { key: "calf", label: "小腿围" },
      { key: "ankle", label: "脚踝围" },
      { key: "armLength", label: "臂长" },
      { key: "upperLength", label: "上身长" },
      { key: "lowerLength", label: "下身长" }
    ],
    DIM_MAX: 300,   // 单项围度/长度的合法上限（cm），拦手滑输入

    /* 把围度档案清洗成固定形状：非法/空值一律 null（不进提示词），性别只认 male / female */
    normDims(raw) {
      const src = raw && typeof raw === "object" ? raw : {};
      const out = { gender: src.gender === "female" ? "female" : "male" };
      Health.DIM_FIELDS.forEach((f) => {
        const n = num(src[f.key]);
        out[f.key] = n !== null && n > 0 && n <= Health.DIM_MAX ? Math.round(n * 100) / 100 : null;
      });
      if (src.updatedAt) out.updatedAt = String(src.updatedAt);
      return out;
    },

    dimFilledCount(dims) {
      const d = Health.normDims(dims);
      return Health.DIM_FIELDS.filter((f) => d[f.key] !== null).length;
    },

    /* 某字段最近一次有值的记录（体脂 / 三围回填用）；没有就返回 null */
    latestMetricField(metrics, field) {
      const rows = (metrics || [])
        .filter((m) => m && m.date && num(m[field]) !== null)
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return rows.length ? num(rows[0][field]) : null;
    },

    /* 体型提示词输入 → 数据行 + 四段提示词（对应抖音那条「18 项身体数据发 AI」的写法）。
     * ctx = { dims, heightCm, weightKg, bodyFat }。
     * 至少填 1 项围度才 ready（只给身高体重拼不出体型评价）；
     * 每段提示词都自带数据行，单段复制出去就能独立对话。 */
    buildBodyPrompts(ctx) {
      const c = ctx || {};
      const d = Health.normDims(c.dims);
      const items = [];
      const fmt = (v) => String(Math.round(v * 100) / 100);
      const h = num(c.heightCm), wt = num(c.weightKg), bf = num(c.bodyFat);
      if (h && h > 0) items.push({ key: "height", label: "身高", value: fmt(h), unit: "cm" });
      if (wt && wt > 0) items.push({ key: "weight", label: "体重", value: fmt(wt), unit: "kg" });
      if (bf && bf > 0) items.push({ key: "bodyFat", label: "体脂率", value: fmt(bf), unit: "%" });
      Health.DIM_FIELDS.forEach((f) => {
        if (d[f.key] !== null) items.push({ key: f.key, label: f.label, value: fmt(d[f.key]), unit: "cm" });
      });
      const filledDims = Health.DIM_FIELDS.filter((f) => d[f.key] !== null).length;
      if (!filledDims) {
        return { ready: false, count: items.length, filledDims: 0, items, dataLine: "", prompts: [], fullText: "" };
      }
      const dataLine = items.map((x) => x.label + " " + x.value + (x.unit === "%" ? "%" : " " + x.unit)).join("，");
      const head = "我的身体数据：" + dataLine + "。";
      const gender = d.gender === "female" ? "女性" : "男性";
      const prompts = [
        { key: "model", title: "石膏立体模特图",
          text: head + "\n根据以上数据生成一张" + gender + "石膏立体模特图，数据要精确。" },
        { key: "shape", title: "体型评价（六点）",
          text: head + "\n请根据我的身体数据评价体型，分六点：整体基础、比例结构、躯干围度、四肢维度、优势与短板、训练和饮食方向。" },
        { key: "outfit", title: "穿搭尺码方案",
          text: head + "\n结合我提供的身高、体重和各部位维度数据，帮我做一份穿搭尺码方案，分短袖、长裤、秋季长袖上衣三类，给出合适的码数范围。" },
        { key: "home", title: "居家尺寸建议",
          text: head + "\n结合我提供的身高、上下身长度、颈围等身体尺寸，帮我给出对应的生活用品和居家尺寸建议，包括桌椅高度、枕头高度、背包肩带、护具、常用台面高度。" }
      ];
      return {
        ready: true, count: items.length, filledDims, items, dataLine, prompts,
        fullText: prompts.map((p) => p.text).join("\n\n")
      };
    }
  };

  global.Health = Health;
  if (typeof module !== "undefined" && module.exports) module.exports = Health;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.health", ["core.rules", "domain.engine"], Health);
})(typeof window !== "undefined" ? window : global);
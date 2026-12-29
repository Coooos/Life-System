/* app-health.mixin.js — 健康页 mixin（体重 / 训练 / 体检 / 伤病）
 * 归属：健康页的录入、删除、积分联动与图表几何；业务计算都在 domain/health-engine.js
 * 依赖：engine / health-engine / points / store；挂到 window.HealthMixin，由 app.js 以 mixins 引用
 *
 * 记录成本是本页的第一约束：四张卡每张只有一个「记录」按钮，表单收起时全是折叠的，
 * 默认值取自最近一次记录，最低两次点击就能存下一条。
 */
(function () {
  "use strict";
  const S = window.Store, E = window.Engine, R = window.RULES, HD = window.Health, P = window.Points;
  const H = R.HEALTH;

  const today = () => E.today();
  /* 围度档案草稿：字段清单在 Health.DIM_FIELDS（health-engine 单一来源），空串 = 没量 */
  function emptyDimsDraft() {
    const d = { gender: "male" };
    ((HD && HD.DIM_FIELDS) || []).forEach((f) => { d[f.key] = ""; });
    return d;
  }

  window.HealthMixin = {
    data() {
      return {
        bodyMetrics: S.load("bodyMetrics"),
        workouts: S.load("workouts"),
        bodyChecks: S.load("bodyChecks"),
        injuries: S.load("injuries"),
bodyReports: S.load("bodyReports"),
        nutritionLogs: S.load("nutritionLogs"),
        /* 当前展开的表单：'' | bm | wo | bc | inj | dims */
        hForm: "",
        /* 营养弹层：'' | intake（记一笔）| target（改目标） */
        hNutModal: "",
        hNutDraft: { date: "", protein: "", carbs: "", fat: "", water: "" },
        hNutQuick: { protein: "", carbs: "", fat: "" },
        hNutTarget: { phase: "cut", kcal: "", p: "", c: "", f: "", water: "", manual: {}, hasAuto: false, bmr: 0, tdee: 0, age: 23, sex: "male", activity: 1.55 },
        hHeight: 0,
        hGoal: 0,
        bmDraft: { date: "", weight: "", bodyFat: "", chest: "", waist: "", hip: "", note: "" },
        woDraft: { date: "", type: H.WORKOUT_TYPES[0], minutes: 60, rpe: 7, note: "" },
        bcDraft: { date: "", label: "", value: "", unit: "", ref: "" },
        injDraft: { part: "", startedDate: "", cause: "", severity: 1, note: "" },
        hTypes: H.WORKOUT_TYPES.slice(),
        /* AI 体型提示词（方案 A）：围度档案草稿 + 回存的 AI 回复草稿 */
        dimsDraft: emptyDimsDraft(),
        reportDraft: { kind: H.BODY_AI_KINDS[0], content: "" },
        hReportOpenId: ""
      };
    },

    created() {
      /* settings 在 data() 里读不到（此时 this 还没有数据），放 created 里回填一次 */
      const hs = (S.load("settings") || {}).health || {};
      this.hHeight = +hs.heightCm || 0;
      this.hGoal = +hs.weightGoal || 0;
    },

    computed: {
      /* 用户参数：身高 / 目标体重存在 settings.health 里，不另开集合 */
      hHeightCm() { return +this.hHeight || 0; },
      hGoalKg() { return +this.hGoal || 0; },
      hTarget() { return HD.WEEKLY_TARGET; },
      hWeekPts() { return R.POINTS.healthWeek; },
      hWorkoutPts() { return R.POINTS.healthWorkout; },
      hCheckupPts() { return R.POINTS.healthCheckup; },
      hCheckupOnTimePts() { return R.POINTS.healthCheckupOnTime; },

      hLatest() { return HD.latestWeight(this.bodyMetrics); },
      hBmi() { return HD.bmi(this.hLatest && this.hLatest.weight, this.hHeightCm); },
      hBmiLabel() { return HD.bmiLabel(this.hBmi); },
      hDelta30() { return HD.weightDelta(this.bodyMetrics, 30); },
      hGoalGap() {
        if (!this.hLatest || !this.hGoalKg) return null;
        return Math.round((this.hLatest.weight - this.hGoalKg) * 10) / 10;
      },
      /* 最近一周的变化量（用 7 天口径估，用来提示「掉太快」） */
      hWeekDelta() { return HD.weightDelta(this.bodyMetrics, 7); },
      hBand() { return HD.weightBand(this.hLatest && this.hLatest.weight, this.hWeekDelta); },

      /* 三围：三列各自「最近一次 vs 最早一次」，缺哪一列就留空，不拿别的列顶 */
      hGirth() { return HD.girthStats(this.bodyMetrics); },
      /* 本月有没有记过任何健康数据（顶部月提醒用） */
      hMonthLogged() {
        return HD.monthLogged({
          bodyMetrics: this.bodyMetrics, workouts: this.workouts,
          bodyChecks: this.bodyChecks, injuries: this.injuries
        }, E.currentMonthKey());
      },

      /* 体重折线：less than 2 条时不出图，交给模板显示空态 */
      hChart() {
        const s = HD.weightSeries(this.bodyMetrics).slice(-(H.WEIGHT_TREND_N || 10));
        if (s.length < 2) return null;
        const W = 320, Hh = 112, pad = 14;
        const ws = s.map((x) => x.weight);
        let min = Math.min(...ws), max = Math.max(...ws);
        if (max - min < 1) { const mid = (max + min) / 2; min = mid - 0.5; max = mid + 0.5; }
        const x = (i) => pad + (i * (W - pad * 2)) / (s.length - 1);
        const y = (v) => pad + (1 - (v - min) / (max - min)) * (Hh - pad * 2);
        const bottom = (Hh - pad).toFixed(1);
        const line = s.map((r, i) => x(i).toFixed(1) + "," + y(r.weight).toFixed(1)).join(" ");
        return {
          W, H: Hh,
          pts: line,
          area: pad.toFixed(1) + "," + bottom + " " + line + " " + (W - pad).toFixed(1) + "," + bottom,
          dots: s.map((r, i) => ({ cx: +x(i).toFixed(1), cy: +y(r.weight).toFixed(1), v: r.weight, d: r.date })),
          first: s[0], last: s[s.length - 1]
        };
      },

      hWeekKey() { return E.weekKeyOf(today()); },
      hWeek() { return HD.weekStats(this.workouts, this.hWeekKey); },
      hStreak() { return HD.weekStreak(this.workouts, today()); },
      hMonth() { return HD.monthStats(this.workouts, E.currentMonthKey()); },
      hWeekPct() {
        const target = HD.WEEKLY_TARGET || 1;
        return Math.min(100, Math.round((this.hWeek.count / target) * 100));
      },
      /* 近一年训练热力图：53 周，列 = 周（周一→周日） */
      hHeat() { return HD.heatmap(this.workouts, today(), 53); },
      hToday() { return today(); },
      hWorkouts() {
        return (this.workouts || []).slice()
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
          .slice(0, 12);
      },
      hMetrics() {
        return HD.weightSeries(this.bodyMetrics).slice().reverse().slice(0, 8);
      },

      hCheck() {
        return HD.checkup(this.bodyChecks, today(), (this.settings.health || {}).checkupCycleDays, H.CHECKUP.leadDays);
      },
      hCheckStatus() {
        const c = this.hCheck;
        if (c.status === "none") return { cls: "badge-undone", txt: "还没记录" };
        if (c.status === "overdue") return { cls: "badge-undone", txt: "已过期 " + Math.abs(c.daysLeft) + " 天" };
        if (c.status === "due") return { cls: "badge-active", txt: c.daysLeft + " 天后复检" };
        return { cls: "badge-done", txt: "还有 " + c.daysLeft + " 天" };
      },

      hInjury() { return HD.injuryStats(this.injuries, today()); },
      hInjuryDone() { return this.hInjury.recovered.slice(0, H.INJURY_LIST_N || 6); },

      /* ========== 方案 B「体检报告单」派生（hr 前缀；只新增，不改旧成员） ========== */
      /* 页头：今天日期 / N 月版 / 最近一条记录日期（四类集合取最大，MM-DD） */
      hrKickerDate() { return today(); },
      hrMonthLabel() { return (new Date().getMonth() + 1) + " 月版"; },
      hrUpdatedAt() {
        const dates = [];
        (this.bodyMetrics || []).forEach((m) => m && m.date && dates.push(m.date));
        (this.workouts || []).forEach((w) => w && w.date && dates.push(w.date));
        (this.bodyChecks || []).forEach((c) => c && c.date && dates.push(c.date));
        (this.injuries || []).forEach((x) => x && x.startedDate && dates.push(x.startedDate));
        if (!dates.length) return "—";
        return dates.sort().slice(-1)[0].slice(5);
      },
      /* 本周一–周日（ISO 周，周一为起点），MM-DD */
      hrWeekRange() {
        const t = new Date(today() + "T00:00:00");
        const dow = (t.getDay() + 6) % 7;
        const mon = new Date(t); mon.setDate(t.getDate() - dow);
        const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
        return { start: E.ymd(mon).slice(5), end: E.ymd(sun).slice(5) };
      },
      /* 体重环：目标完成度 = 起点→当前 / 起点→目标。
       * 无目标：环不代表完成度，中心显示 —（不拿 BMI 硬凑进度）；
       * 有目标但只有一条体重：起点取当前值，进度 0%（不虚构历史起点）。 */
      hrWeightRing() {
        const latest = this.hLatest;
        const goal = this.hGoalKg;
        if (!latest) return { pct: 0, hasGoal: false, center: "—", sub: "未记录" };
        if (!goal) return { pct: 0, hasGoal: false, center: "—", sub: "未设目标" };
        const series = HD.weightSeries(this.bodyMetrics);
        const start = series.length ? series[0].weight : latest.weight;
        const cur = latest.weight;
        let pct;
        if (goal < start) {
          const denom = start - goal;
          pct = denom <= 0 ? 100 : ((start - cur) / denom) * 100;
        } else if (goal > start) {
          const denom = goal - start;
          pct = denom <= 0 ? 100 : ((cur - start) / denom) * 100;
        } else {
          pct = cur <= goal ? 100 : 0;
        }
        pct = Math.max(0, Math.min(100, Math.round(pct)));
        return { pct, hasGoal: true, center: String(pct), sub: "进度" };
      },
      /* 体重卡底部小字：首条 → 最新 · N 周 Δkg；只有一条时给补记引导 */
      hrWeightFoot() {
        const s = HD.weightSeries(this.bodyMetrics);
        if (!s.length) return "还没有体重记录";
        if (s.length < 2) return s[0].date.slice(5) + " " + s[0].weight + " kg · 再记一条即可看变化";
        const first = s[0], last = s[s.length - 1];
        const weeks = Math.max(1, Math.round((new Date(last.date + "T00:00:00") - new Date(first.date + "T00:00:00")) / 604800000));
        const d = Math.round((last.weight - first.weight) * 10) / 10;
        return first.date.slice(5) + " " + first.weight + " → " + last.date.slice(5) + " " + last.weight + " · " + weeks + " 周 " + (d > 0 ? "+" : "") + d + " kg";
      },
      /* 本周三个部位格：取 hTypes 前三类（默认 推/拉/蹲）；类型改名也保持三格布局 */
      hrWeekSlots() {
        const types = (this.hTypes || []).slice(0, 3);
        const wk = this.hWeekKey;
        const rows = (this.workouts || []).filter((w) => w && w.date && E.weekKeyOf(w.date) === wk);
        return types.map((type) => {
          const hit = rows
            .filter((w) => w.type === type || String(w.type || "").indexOf(type) >= 0)
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
          return {
            type,
            done: !!hit,
            date: hit ? hit.date.slice(5) : "",
            minutes: hit ? (+hit.minutes || 0) : 0
          };
        });
      },
      /* 本周训练卡底部提示：力量分钟只统计三部位格；有氧等计入总次数但不计力量分钟 */
      hrWeekHint() {
        const slots = this.hrWeekSlots;
        const strengthMin = slots.filter((s) => s.done).reduce((a, s) => a + s.minutes, 0);
        const missing = slots.filter((s) => !s.done).map((s) => s.type);
        const remain = Math.max(0, this.hTarget - this.hWeek.count);
        if (this.hWeek.met) return "力量 " + strengthMin + " 分钟 · 每周 " + this.hTarget + " 次 · 本周已达标";
        return "力量 " + strengthMin + " 分钟 · 每周 " + this.hTarget + " 次 · 还差 " + remain + " 次" + (missing.length ? "（" + missing.join("、") + "）" : "");
      },
      /* 最近 12 周格（含本周）：达标=实心 f，部分=半色 p，0 次=空 */
      hrStreakCells() {
        const cur = this.hWeekKey;
        const out = [];
        for (let i = 11; i >= 0; i--) {
          const key = E.shiftWeek(cur, -i);
          const st = HD.weekStats(this.workouts, key);
          out.push({
            key,
            label: "W" + String(key).split("-W")[1],
            state: st.count >= this.hTarget ? "f" : (st.count > 0 ? "p" : "0"),
            count: st.count
          });
        }
        return out;
      },
      hrStreakRange() {
        const c = this.hrStreakCells;
        return c.length ? c[0].label + " – " + c[c.length - 1].label : "";
      },
      /* 月目标完成率：分母 = 周目标 × 本月已过周数（每 7 天 1 周、向上取整、封顶 4 周）。
       * 口径：月中不按整月 12 次要求，月初第 1 周按 3 次、第 4 周起按 12 次。 */
      hrMonthGoal() {
        const day = new Date().getDate();
        const passedWeeks = Math.min(4, Math.max(1, Math.ceil(day / 7)));
        return this.hTarget * passedWeeks;
      },
      hrMonthGoalPct() {
        const goal = this.hrMonthGoal;
        if (!goal) return 0;
        return Math.min(100, Math.round((this.hMonth.count / goal) * 100));
      },
      /* 体检指标格：有体检时取最近一次前 6 项，不足用体重侧真实字段补位；
       * 完全无体检记录返回 null，模板渲染空态（不拿 BMI 冒充体检）。 */
      hrVitals() {
        const c = this.hCheck;
        if (!c.last) return null;
        const tiles = c.items.slice(0, 6).map((it) => ({
          k: it.label,
          v: it.value === null || it.value === undefined || it.value === "" ? "—" : it.value,
          small: it.unit || ""
        }));
        const fillers = [];
        if (this.hBmi !== null) fillers.push({ k: "BMI", v: this.hBmi, small: this.hBmiLabel || "" });
        if (this.hLatest && this.hLatest.bodyFat != null) fillers.push({ k: "体脂", v: this.hLatest.bodyFat, small: "%" });
        if (this.hHeightCm) fillers.push({ k: "身高", v: this.hHeightCm, small: "cm" });
        const g = this.hGirth;
        if (g.chest) fillers.push({ k: "胸围", v: g.chest.now, small: "cm" });
        if (g.waist) fillers.push({ k: "腰围", v: g.waist.now, small: "cm" });
        if (g.hip) fillers.push({ k: "臀围", v: g.hip.now, small: "cm" });
        let i = 0;
        while (tiles.length < 6 && i < fillers.length) tiles.push(fillers[i++]);
        return tiles;
      },
      /* 训练记录卡：最近 3 条（hWorkouts 已按日期倒序取 12） */
      hrRecent3() { return this.hWorkouts.slice(0, 3); },
      /* 近 30 天部位分布：按类型聚合并取前 3，颜色由模板按序给 accent/cyan/amber */
      hrTypeDist() {
        const t = today();
        const d0 = new Date(t + "T00:00:00");
        d0.setDate(d0.getDate() - 29);
        const from = E.ymd(d0);
        const rows = (this.workouts || []).filter((w) => w && w.date && w.date >= from && w.date <= t);
        const map = new Map();
        rows.forEach((w) => { const k = w.type || "其他"; map.set(k, (map.get(k) || 0) + 1); });
        const total = rows.length;
        return [...map.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([type, count], i) => ({ type, count, pct: total ? Math.round((count / total) * 100) : 0, color: ["accent", "cyan", "amber"][i] }));
      },
      /* 伤病通栏 hero：优先最近一条已恢复，没有则展示进行中；都没有返回 null */
      hrInjuryHero() {
        const done = this.hInjuryDone[0];
        if (done) {
          return {
            state: "recovered", chip: "已恢复", part: done.part,
            range: done.startedDate + " → " + done.endedDate,
            dayText: done.days === 0 ? "当天恢复" : done.days + " 天"
          };
        }
        const act = this.hInjury.active[0];
        if (act) {
          return {
            state: "active", chip: "恢复中", part: act.part,
            range: act.startedDate + " 起",
            dayText: "第 " + act.dayNo + " 天"
          };
        }
        return null;
      },
      hrLatestWorkout() { return HD.latestWorkout(this.workouts); },

/* ========== AI 体型提示词（方案 A：本地拼提示词，不调模型） ========== */
      hDimFields() { return HD.DIM_FIELDS; },
      hReportKinds() { return H.BODY_AI_KINDS; },
      /* 围度档案（存 settings.health.dims）；胸/腰/臀没单独填时沿用身体数据里最近一次量到的三围 */
      hDims() {
        const saved = (this.settings.health || {}).dims || {};
        const d = HD.normDims(saved);
        const g = this.hGirth || {};
        ["chest", "waist", "hip"].forEach((k) => { if (d[k] === null && g[k] && g[k].now !== null) d[k] = g[k].now; });
        if (saved.updatedAt) d.updatedAt = String(saved.updatedAt);
        return d;
      },
      /* 数据组 → 数据行 + 四段提示词；ready=false 时模板显示空态引导 */
      hBodyPrompts() {
        return HD.buildBodyPrompts({
          dims: this.hDims,
          heightCm: this.hHeightCm,
          weightKg: this.hLatest ? this.hLatest.weight : null,
          bodyFat: HD.latestMetricField(this.bodyMetrics, "bodyFat")
        });
      },
      hBodyReports() {
        return (this.bodyReports || []).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      },
      /* ========== 每日营养（2026-12-29） ========== */
      hNutPrefs() {
        const hs = (this.settings && this.settings.health) || {};
        const n = hs.nutrition || {};
        const def = (H.NUTRITION && H.NUTRITION.DEFAULT_PROFILE) || { age: 23, sex: "male", activity: 1.55 };
        return {
          phase: n.phase || "cut",
          profile: Object.assign({}, def, n.profile || {}),
          targets: (n.targets && typeof n.targets === "object") ? n.targets : {}
        };
      },
      hNutTrainedToday() {
        const t = today();
        return (this.workouts || []).some((w) => w && w.date === t);
      },
      hNutBody() {
        const pf = this.hNutPrefs.profile;
        return {
          weightKg: this.hLatest ? this.hLatest.weight : 0,
          heightCm: this.hHeightCm,
          age: +pf.age || 0, sex: pf.sex === "female" ? "female" : "male",
          activity: +pf.activity || 1.55
        };
      },
      hNutResolved() {
        const p = this.hNutPrefs;
        return HD.nutritionResolve(p.phase, p.targets[p.phase], this.hNutBody, this.hNutTrainedToday);
      },
      hrNut() {
        const t = today();
        const intake = HD.intakeOfDay(this.nutritionLogs, t);
        const res = this.hNutResolved;
        const phase = this.hNutPhaseList.find((x) => x.key === this.hNutPrefs.phase) || { short: "", label: "" };
        return {
          dateShort: t.slice(5),
          phaseShort: phase.short || "",
          phaseLabel: phase.label || "",
          hasTarget: !!res,
          kcal: intake.kcal, p: intake.p, c: intake.c, f: intake.f, water: intake.water,
          waterL: (intake.water / 1000).toFixed(1),
          targetWaterL: res ? (res.water / 1000).toFixed(1) : "—",
          t: res ? { kcal: res.kcal, p: res.p, c: res.c, f: res.f, water: res.water } : null
        };
      },
      hNutPhaseList() { return HD.nutritionPhases(); },
      hNutActivityLevels() { return (H.NUTRITION && H.NUTRITION.ACTIVITY_LEVELS) || []; },
      hNutDraftKcal() {
        const d = this.hNutDraft;
        const kp = (H.NUTRITION && H.NUTRITION.KCAL_P) || 4;
        const kc = (H.NUTRITION && H.NUTRITION.KCAL_C) || 4;
        const kf = (H.NUTRITION && H.NUTRITION.KCAL_F) || 9;
        return Math.max(0, Math.round((+d.protein || 0) * kp + (+d.carbs || 0) * kc + (+d.fat || 0) * kf));
      },
      hrNutBodyText() {
        const b = this.hNutTarget;
        const latest = this.hLatest;
        const w = latest ? latest.weight + " kg" : "—";
        const h = this.hHeightCm ? this.hHeightCm + " cm" : "—";
        return w + " / " + h + " / " + (b.age || "—") + " 岁 / " + (b.sex === "female" ? "女" : "男") + " / 活动 ×" + (b.activity || "—");
      }
    },

    methods: {
      /* ---------- 通用 ---------- */
      toggleHForm(key) {
        this.hForm = this.hForm === key ? "" : key;
        if (key === "bm" && !this.bmDraft.date) {
          this.bmDraft.date = today();
          this.bmDraft.weight = this.hLatest ? this.hLatest.weight : "";
          /* 三围回填最近一次量过的值：减脂期多是「只有腰变了」，改一个数就行 */
          const last = (this.bodyMetrics || []).slice()
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
            .find((m) => m && (m.chest != null || m.waist != null || m.hip != null));
          if (last) {
            this.bmDraft.chest = last.chest == null ? "" : last.chest;
            this.bmDraft.waist = last.waist == null ? "" : last.waist;
            this.bmDraft.hip = last.hip == null ? "" : last.hip;
          }
        }
        if (key === "wo" && !this.woDraft.date) {
          const last = HD.latestWorkout(this.workouts);
          this.woDraft.date = today();
          if (last) { this.woDraft.type = last.type || this.woDraft.type; this.woDraft.minutes = last.minutes || 60; this.woDraft.rpe = last.rpe || 7; }
        }
        if (key === "bc" && !this.bcDraft.date) {
          this.bcDraft.date = today();
        }
        if (key === "inj" && !this.injDraft.startedDate) {
          this.injDraft.startedDate = today();
        }
        if (key === "dims" && this.hForm === "dims") {
          this.loadDimsDraft();
        }
      },
      saveHealthSettings() {
        const s = this.settings.health || (this.settings.health = {});
        s.heightCm = +this.hHeight || 0;
        s.weightGoal = +this.hGoal || 0;
        S.save("settings", this.settings);
        this.flash("健康参数已保存");
      },

      /* ---------- 身体数据 ---------- */
      addBodyMetric() {
        const d = this.bmDraft;
        const weight = +d.weight;
        if (!d.date) { this.flashErr("先选称重日期"); return; }
        if (!weight || weight <= 0 || weight > 400) { this.flashErr("体重需要是 1–400 之间的数字"); return; }
        const prev = (this.bodyMetrics || []).find((m) => m.date === d.date);
        const row = {
          id: prev ? prev.id : S.uid(),
          date: d.date,
          weight,
          bodyFat: d.bodyFat === "" ? null : +d.bodyFat,
          chest: d.chest === "" ? null : +d.chest,
          waist: d.waist === "" ? null : +d.waist,
          hip: d.hip === "" ? null : +d.hip,
          note: String(d.note || "").trim()
        };
        this.bodyMetrics = [row, ...this.bodyMetrics.filter((m) => m.date !== d.date)];
        S.save("bodyMetrics", this.bodyMetrics);

        /* 同一天只发一次称重积分（幂等），补录不会重复给 */
        const r = P.earnHealthWeigh(this.pointLogs, row.date);
        if (r.added) { this.pointLogs = r.logs; this.savePointLogs(); }

        this.bmDraft = { date: "", weight: "", bodyFat: "", chest: "", waist: "", hip: "", note: "" };
        this.hForm = "";
        this.flash(prev ? "已更新 " + row.date + " 的体重" : "记下了 · +" + R.POINTS.healthWeigh + " 分");
      },
      async removeBodyMetric(row) {
        if (!(await this.askConfirm("删除 " + row.date + " 的体重记录？", "这条记录对应的称重积分会一起撤回。", { confirmText: "删除", danger: true }))) return;
        this.bodyMetrics = this.bodyMetrics.filter((m) => m.id !== row.id);
        S.save("bodyMetrics", this.bodyMetrics);
        const sameDay = this.bodyMetrics.some((m) => m.date === row.date);
        if (!sameDay) {
          const r = P.revokeHealth(this.pointLogs, "healthWeigh", "weigh@" + row.date);
          this.pointLogs = r.logs;
          this.savePointLogs();
        }
        this.flash("已删除");
      },

      /* ---------- 训练 ---------- */
      addWorkout() {
        const d = this.woDraft;
        if (!d.date) { this.flashErr("先选训练日期"); return; }
        const minutes = +d.minutes || 0;
        const rpe = +d.rpe || 0;
        if (minutes <= 0 || minutes > 600) { this.flashErr("时长需要是 1–600 分钟"); return; }
        if (rpe && (rpe < H.RPE_MIN || rpe > H.RPE_MAX)) { this.flashErr("强度 RPE 在 " + H.RPE_MIN + "–" + H.RPE_MAX + " 之间"); return; }

        const wo = {
          id: S.uid(), date: d.date, type: d.type || "训练",
          minutes, rpe, note: String(d.note || "").trim()
        };
        this.workouts = [wo, ...this.workouts];
        S.save("workouts", this.workouts);

        /* 单次 +healthWorkout；本周首次达标再 +healthWeek（都靠 source+ref 幂等） */
        let logs = this.pointLogs;
        const r1 = P.earnHealthWorkout(logs, wo);
        logs = r1.logs;
        const wk = E.weekKeyOf(wo.date);
        const st = HD.weekStats(this.workouts, wk);
        const r2 = P.earnHealthWeek(logs, wk, st.count, wo.date);
        logs = r2.logs;
        const gained = (r1.added ? +r1.added.points : 0) + (r2.added ? +r2.added.points : 0);
        if (gained) { this.pointLogs = logs; this.savePointLogs(); }

        this.woDraft = { date: "", type: wo.type, minutes: wo.minutes, rpe: wo.rpe, note: "" };
        this.hForm = "";
        this.flash(r2.added ? "本周第 " + st.count + " 练，达标 · +" + gained + " 分" : "记下了 · +" + R.POINTS.healthWorkout + " 分");
      },
      async removeWorkout(wo) {
        if (!(await this.askConfirm("删除 " + wo.date + " 的训练？", "这次训练的积分会撤回；本周若因此不再达标，达标奖也一起撤回。", { confirmText: "删除", danger: true }))) return;
        this.workouts = this.workouts.filter((w) => w.id !== wo.id);
        S.save("workouts", this.workouts);
        let logs = P.revokeHealth(this.pointLogs, "healthWorkout", "wo@" + wo.id).logs;
        const wk = E.weekKeyOf(wo.date);
        const st = HD.weekStats(this.workouts, wk);
        if (st.count < HD.WEEKLY_TARGET) logs = P.revokeHealth(logs, "healthWeek", "woWeek@" + wk).logs;
        this.pointLogs = logs;
        this.savePointLogs();
        this.flash("已删除");
      },

      /* ---------- 体检 ---------- */
      addBodyCheck() {
        const d = this.bcDraft;
        if (!d.date) { this.flashErr("先选体检日期"); return; }
        if (!String(d.label || "").trim()) { this.flashErr("填一个指标名，例如「尿酸」"); return; }
        const row = {
          id: S.uid(), date: d.date, label: String(d.label).trim(),
          value: d.value === "" ? null : +d.value,
          unit: String(d.unit || "").trim(),
          ref: String(d.ref || "").trim()
        };
        this.bodyChecks = [row, ...this.bodyChecks];
        S.save("bodyChecks", this.bodyChecks);
        /* 体检积分：按自然年只认最早一次体检，按时复检再加分；同一天多指标不重复给 */
        const r = P.reconcileHealthCheckup(this.pointLogs, this.bodyChecks);
        const gained = r.added.reduce((a, x) => a + (+x.points || 0), 0);
        if (r.added.length || r.removed.length) { this.pointLogs = r.logs; this.savePointLogs(); }
        this.bcDraft = { date: d.date, label: "", value: "", unit: d.unit, ref: "" };
        this.flash(gained ? "已记下 " + row.label + " · +" + gained + " 分" : "已记下 " + row.label);
      },
      async removeBodyCheck(row) {
        const rest = (this.bodyChecks || []).filter((c) => c.id !== row.id);
        const dateGone = !rest.some((c) => c.date === row.date);
        const hasAward = dateGone && this.pointLogs.some((l) =>
          (l.source === "healthCheckup" || l.source === "healthCheckupOnTime") &&
          (l.ref === "checkup@" + row.date || l.ref === "checkupOnTime@" + row.date));
        if (!(await this.askConfirm("删除指标 " + row.label + "？", hasAward ? "这一天体检的积分会一起撤回。" : "", { confirmText: "删除", danger: true }))) return;
        this.bodyChecks = rest;
        S.save("bodyChecks", this.bodyChecks);
        const r = P.reconcileHealthCheckup(this.pointLogs, this.bodyChecks);
        if (r.added.length || r.removed.length) { this.pointLogs = r.logs; this.savePointLogs(); }
        this.flash("已删除");
      },

      /* ---------- 伤病 ---------- */
      addInjury() {
        const d = this.injDraft;
        if (!String(d.part || "").trim()) { this.flashErr("填一下部位，例如「右踝」"); return; }
        if (!d.startedDate) { this.flashErr("先选开始日期"); return; }
        const row = {
          id: S.uid(), part: String(d.part).trim(), startedDate: d.startedDate,
          endedDate: "", cause: String(d.cause || "").trim(),
          severity: +d.severity || 0, note: String(d.note || "").trim()
        };
        this.injuries = [row, ...this.injuries];
        S.save("injuries", this.injuries);
        this.injDraft = { part: row.part, startedDate: today(), cause: "", severity: 1, note: "" };
        this.hForm = "";
        this.flash("已记录 " + row.part);
      },
      async endInjury(row) {
        if (!(await this.askConfirm("标记 " + row.part + " 已恢复？", "记录会保留，恢复日期记为今天。", { confirmText: "已恢复", danger: false }))) return;
        this.injuries = this.injuries.map((x) => (x.id === row.id ? Object.assign({}, x, { endedDate: today() }) : x));
        S.save("injuries", this.injuries);
        this.flash("已标记恢复");
      },
      async removeInjury(row) {
        if (!(await this.askConfirm("删除 " + row.part + " 这条记录？", "复发次数会跟着减少。", { confirmText: "删除", danger: true }))) return;
        this.injuries = this.injuries.filter((x) => x.id !== row.id);
        S.save("injuries", this.injuries);
        this.flash("已删除");
      },

      /* ========== 方案 B「体检报告单」交互（hr 前缀；只新增） ========== */
      /* 页头「+ 记一笔」：关闭 details 小菜单 → 复用既有 toggleHForm 展开表单 → 滚动到对应表单 */
      hrOpenForm(key, ev) {
        if (ev && ev.currentTarget && ev.currentTarget.closest) {
          const det = ev.currentTarget.closest("details");
          if (det) det.open = false;
        }
        this.toggleHForm(key);
        this.$nextTick(() => {
          const el = document.querySelector(".health-page [data-form='" + key + "']");
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      },

      /* 导出真实健康报告（Markdown 纯文本，Blob 下载，文件名带日期；不是假按钮） */
      hrExportReport() {
        const t = today();
        const L = [];
        L.push("# 健康报告 · " + t);
        L.push("");
        L.push("## 体重");
        if (this.hLatest) {
          L.push("- 最新：" + this.hLatest.date + " · " + this.hLatest.weight + " kg" + (this.hBmi !== null ? " · BMI " + this.hBmi + "（" + this.hBmiLabel + "）" : ""));
          if (this.hGoalKg) L.push("- 目标：" + this.hGoalKg + " kg · 距目标 " + (this.hGoalGap === null ? "—" : this.hGoalGap + " kg"));
          if (this.hWeekDelta !== null) L.push("- 近 7 天变化：" + (this.hWeekDelta > 0 ? "+" : "") + this.hWeekDelta + " kg");
          L.push("- 记录明细：");
          HD.weightSeries(this.bodyMetrics).forEach((m) => L.push("  - " + m.date + " · " + m.weight + " kg"));
        } else {
          L.push("- 还没有体重记录");
        }
        L.push("");
        L.push("## 训练");
        L.push("- 本周：" + this.hWeek.count + " / " + this.hTarget + " 次 · " + this.hWeek.minutes + " 分钟" + (this.hWeek.rpeAvg ? " · 平均 RPE " + this.hWeek.rpeAvg : ""));
        L.push("- 连续训练：" + this.hStreak + " 周");
        L.push("- 本月：" + this.hMonth.count + " 次 · " + this.hMonth.minutes + " 分钟（月目标完成 " + this.hrMonthGoalPct + "%）");
        L.push("- 全部训练：");
        (this.workouts || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach((w) => {
          L.push("  - " + w.date + " · " + w.type + " · " + w.minutes + " 分钟" + (w.rpe ? " · RPE " + w.rpe : "") + (w.note ? " · " + w.note : ""));
        });
        L.push("");
        L.push("## 体检");
        if (this.hCheck.last) {
          L.push("- 最近体检：" + this.hCheck.last + " · " + this.hCheckStatus.txt);
          this.hCheck.items.forEach((c) => L.push("  - " + c.label + "：" + (c.value === null || c.value === undefined || c.value === "" ? "—" : c.value) + (c.unit ? " " + c.unit : "") + (c.ref ? "（参考 " + c.ref + "）" : "")));
        } else {
          L.push("- 还没有体检记录");
        }
        L.push("");
        L.push("## 伤病");
        if (!this.hInjury.active.length && !this.hInjury.recovered.length) {
          L.push("- 没有伤病记录");
        } else {
          this.hInjury.active.forEach((x) => L.push("- 恢复中：" + x.part + " · " + x.startedDate + " 起 · 第 " + x.dayNo + " 天" + (x.cause ? " · 诱因 " + x.cause : "")));
          this.hInjury.recovered.forEach((x) => L.push("- 已恢复：" + x.part + " · " + x.startedDate + " → " + x.endedDate + " · " + (x.days === 0 ? "当天恢复" : x.days + " 天") + (x.cause ? " · 诱因 " + x.cause : "")));
        }
        const blob = new Blob([L.join("\n")], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "健康报告-" + t + ".md";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        this.flash("健康报告已导出");
      },

/* ========== AI 体型提示词（方案 A：围度档案 / 复制 / 回存 AI 回复） ========== */
      /* 打开表单时回填当前档案（含从最近三围自动带过来的值），改一个数就能再存 */
      loadDimsDraft() {
        const d = this.hDims;
        const draft = { gender: d.gender === "female" ? "female" : "male" };
        HD.DIM_FIELDS.forEach((f) => { draft[f.key] = d[f.key] === null || d[f.key] === undefined ? "" : d[f.key]; });
        this.dimsDraft = draft;
      },
      saveBodyDims() {
        const draft = this.dimsDraft || {};
        const dims = { gender: draft.gender === "female" ? "female" : "male" };
        let filled = 0;
        for (const f of HD.DIM_FIELDS) {
          const raw = draft[f.key];
          if (raw === "" || raw === null || raw === undefined) { dims[f.key] = null; continue; }
          const n = +raw;
          if (!Number.isFinite(n) || n <= 0 || n > HD.DIM_MAX) {
            this.flashErr(f.label + " 需要是 1–" + HD.DIM_MAX + " 之间的数字");
            return;
          }
          dims[f.key] = Math.round(n * 100) / 100;
          filled++;
        }
        dims.updatedAt = today();
        const hs = this.settings.health || (this.settings.health = {});
        hs.dims = dims;
        S.save("settings", this.settings);
        this.hForm = "";
        this.flash(filled ? "围度档案已保存（" + filled + " 项）" : "围度档案已清空");
      },
      /* 复制文本：优先 Clipboard API；非安全上下文退回 textarea + execCommand */
      copyAiText(text, label) {
        const str = String(text || "");
        if (!str) return;
        const done = () => this.flash("已复制：" + label + " · 去豆包等 AI 粘贴发送");
        const fallback = () => {
          try {
            const ta = document.createElement("textarea");
            ta.value = str;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand("copy");
            ta.remove();
            if (ok) done(); else this.flashErr("复制失败，请手动选中文字复制");
          } catch (e) { this.flashErr("复制失败，请手动选中文字复制"); }
        };
        if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(str).then(done).catch(fallback);
        } else {
          fallback();
        }
      },
      saveBodyReport() {
        const content = String((this.reportDraft && this.reportDraft.content) || "").trim();
        if (!content) { this.flashErr("先把 AI 的回复贴进来"); return; }
        const kinds = H.BODY_AI_KINDS || [];
        const kind = kinds.indexOf(this.reportDraft.kind) >= 0 ? this.reportDraft.kind : (kinds[kinds.length - 1] || "其他");
        const row = { id: S.uid(), date: today(), kind, content };
        this.bodyReports = [row, ...(this.bodyReports || [])];
        S.save("bodyReports", this.bodyReports);
        this.reportDraft = { kind, content: "" };
        this.flash("AI 回复已存档（" + kind + "）");
      },
      toggleBodyReport(id) { this.hReportOpenId = this.hReportOpenId === id ? "" : id; },
      hrReportPreview(content) {
        const t = String(content || "").replace(/\s+/g, " ").trim();
        return t.length > 42 ? t.slice(0, 42) + "…" : t;
      },
      async removeBodyReport(row) {
        if (!(await this.askConfirm("删除这条「" + (row.kind || "AI 回复") + "」存档？", "删除后无法恢复。", { confirmText: "删除", danger: true }))) return;
        this.bodyReports = (this.bodyReports || []).filter((r) => r.id !== row.id);
        S.save("bodyReports", this.bodyReports);
        if (this.hReportOpenId === row.id) this.hReportOpenId = "";
        this.flash("已删除");
      },
      /* ========== 每日营养交互（2026-12-29） ========== */
      hNutCloseDetails(ev) {
        if (ev && ev.currentTarget && ev.currentTarget.closest) {
          const det = ev.currentTarget.closest("details");
          if (det) det.open = false;
        }
      },
      /* 记一笔：默认今天，已有总账就回填；ev 可来自页头「+ 记一笔」菜单（关掉 details） */
      hNutOpenIntake(ev) {
        this.hNutCloseDetails(ev);
        const t = today();
        const cur = HD.intakeOfDay(this.nutritionLogs, t);
        this.hNutDraft = {
          date: t,
          protein: cur.p || "",
          carbs: cur.c || "",
          fat: cur.f || "",
          water: cur.water || ""
        };
        this.hNutQuick = { protein: "", carbs: "", fat: "" };
        this.hNutModal = "intake";
      },
      hNutClose() { this.hNutModal = ""; },
      hNutQuickApply() {
        const q = this.hNutQuick, d = this.hNutDraft;
        const add = (a, b) => Math.max(0, Math.round((( +a || 0) + (+b || 0)) * 10) / 10);
        if (!(+q.protein || 0) && !(+q.carbs || 0) && !(+q.fat || 0)) { this.flashErr("先填要加多少（蛋白 / 碳水 / 脂肪）"); return; }
        d.protein = add(d.protein, q.protein) || "";
        d.carbs = add(d.carbs, q.carbs) || "";
        d.fat = add(d.fat, q.fat) || "";
        this.hNutQuick = { protein: "", carbs: "", fat: "" };
      },
      hNutZeroDraft() {
        const d = this.hNutDraft;
        d.protein = ""; d.carbs = ""; d.fat = ""; d.water = "";
      },
      hNutSaveIntake() {
        const d = this.hNutDraft;
        if (!d.date) { this.flashErr("先选日期"); return; }
        const vals = { protein: +d.protein || 0, carbs: +d.carbs || 0, fat: +d.fat || 0, water: +d.water || 0 };
        if (vals.protein < 0 || vals.carbs < 0 || vals.fat < 0 || vals.water < 0) { this.flashErr("数值不能是负数"); return; }
        if (vals.protein > 2000 || vals.carbs > 2000 || vals.fat > 1000 || vals.water > 20000) { this.flashErr("数值大得不太对，检查一下单位（克 / 毫升）"); return; }
        this.nutritionLogs = HD.upsertIntake(this.nutritionLogs, d.date, vals, S.uid());
        S.save("nutritionLogs", this.nutritionLogs);
        this.hNutModal = "";
        this.flash("已记下 " + d.date.slice(5) + " 的营养 · 热量 " + HD.intakeOfDay(this.nutritionLogs, d.date).kcal + " kcal");
      },
      /* 卡片上的饮水快捷按钮：直接写进当天总账（不需要开弹层） */
      hNutAddWater(ml) {
        const t = today();
        this.nutritionLogs = HD.addIntake(this.nutritionLogs, t, { water: ml }, S.uid());
        S.save("nutritionLogs", this.nutritionLogs);
        this.flash("饮水 +" + ml + " ml · 今天 " + (HD.intakeOfDay(this.nutritionLogs, t).water / 1000).toFixed(1) + " L");
      },
      /* 改目标：把某阶段「自动 + 手改」解析成草稿；profile 可来自当前草稿（切阶段不丢刚改的参数） */
      hNutLoadTarget(phase, profile) {
        const prefs = this.hNutPrefs;
        const pf = Object.assign({}, prefs.profile, profile || {});
        const body = {
          weightKg: this.hLatest ? this.hLatest.weight : 0,
          heightCm: this.hHeightCm,
          age: +pf.age || 0, sex: pf.sex === "female" ? "female" : "male",
          activity: +pf.activity || 1.55
        };
        const res = HD.nutritionResolve(phase, prefs.targets[phase], body, this.hNutTrainedToday);
        const auto = HD.nutritionAuto(body);
        this.hNutTarget = {
          phase,
          kcal: res ? res.kcal : "",
          p: res ? res.p : "",
          c: res ? res.c : "",
          f: res ? res.f : "",
          water: res ? res.water : "",
          manual: res ? Object.assign({}, res.manual) : {},
          hasAuto: !!auto,
          bmr: auto ? auto.bmr : 0,
          tdee: auto ? auto.tdee : 0,
          age: +pf.age || 23, sex: pf.sex === "female" ? "female" : "male", activity: +pf.activity || 1.55
        };
      },
      hNutOpenTarget(ev) {
        this.hNutCloseDetails(ev);
        const prefs = this.hNutPrefs;
        this.hNutLoadTarget(prefs.phase, prefs.profile);
        this.hNutModal = "target";
      },
      hNutOpenFromMenu(ev) { this.hNutOpenTarget(ev); },
      hNutPickPhase(key) {
        const t = this.hNutTarget;
        if (!key || key === t.phase) return;
        this.hNutLoadTarget(key, { age: t.age, sex: t.sex, activity: t.activity });
      },
      hNutDraftBody() {
        const t = this.hNutTarget;
        return {
          weightKg: this.hLatest ? this.hLatest.weight : 0,
          heightCm: this.hHeightCm,
          age: +t.age || 0, sex: t.sex === "female" ? "female" : "male",
          activity: +t.activity || 1.55
        };
      },
      /* 按当前 manual 标记和草稿里的数值重算：没标 manual 的项回到自动公式 */
      hNutRebuild(manual) {
        const t = this.hNutTarget;
        const man = manual || {};
        const ov = {};
        if (man.kcal) ov.kcal = +t.kcal || 0;
        if (man.p) ov.p = +t.p || 0;
        if (man.f) ov.f = +t.f || 0;
        if (man.c) ov.c = +t.c || 0;
        if (man.water) ov.water = +t.water || 0;
        const res = HD.nutritionResolve(t.phase, ov, this.hNutDraftBody(), this.hNutTrainedToday);
        if (!res) {
          /* 身体数据不全：保留手填值，只更新 manual 标记与 auto 提示 */
          t.manual = man;
          const auto = HD.nutritionAuto(this.hNutDraftBody());
          t.hasAuto = !!auto; t.bmr = auto ? auto.bmr : 0; t.tdee = auto ? auto.tdee : 0;
          return;
        }
        t.kcal = res.kcal; t.p = res.p; t.c = res.c; t.f = res.f; t.water = res.water;
        t.manual = Object.assign({}, res.manual);
        t.hasAuto = true; t.bmr = res.bmr; t.tdee = res.tdee;
      },
      /* 单项编辑联动（与原型一致）：
       * 改 kcal / p / f → 碳水自动补余；改 c → 热量跟着重算；改 water 单独锁定 */
      hNutEditField(field, raw) {
        const t = this.hNutTarget;
        const v = raw === "" ? 0 : Math.max(0, Number(raw) || 0);
        const kp = (H.NUTRITION && H.NUTRITION.KCAL_P) || 4;
        const kc = (H.NUTRITION && H.NUTRITION.KCAL_C) || 4;
        const kf = (H.NUTRITION && H.NUTRITION.KCAL_F) || 9;
        if (field === "kcal") {
          t.kcal = v; t.manual = Object.assign({}, t.manual, { kcal: true, c: false });
          t.c = Math.max(0, Math.round((t.kcal - (+t.p || 0) * kp - (+t.f || 0) * kf) / kc));
        } else if (field === "p") {
          t.p = v; t.manual = Object.assign({}, t.manual, { p: true, c: false });
          t.c = Math.max(0, Math.round((( +t.kcal || 0) - (+t.p || 0) * kp - (+t.f || 0) * kf) / kc));
        } else if (field === "f") {
          t.f = v; t.manual = Object.assign({}, t.manual, { f: true, c: false });
          t.c = Math.max(0, Math.round((( +t.kcal || 0) - (+t.p || 0) * kp - (+t.f || 0) * kf) / kc));
        } else if (field === "c") {
          t.c = v; t.manual = Object.assign({}, t.manual, { c: true, kcal: true });
          t.kcal = Math.round((+t.p || 0) * kp + (+t.c || 0) * kc + (+t.f || 0) * kf);
        } else if (field === "water") {
          t.water = v; t.manual = Object.assign({}, t.manual, { water: true });
        }
      },
      hNutResetField(field) {
        const man = Object.assign({}, this.hNutTarget.manual);
        /* 碳水手改时热量是算出来的：恢复碳水 = 连热量一起回到自动；反过来恢复热量也要放开碳水 */
        if (field === "c" || field === "kcal") { delete man.c; delete man.kcal; }
        else delete man[field];
        this.hNutRebuild(man);
      },
      hNutResetAll() {
        const t = this.hNutTarget;
        const pf = { age: t.age, sex: t.sex, activity: t.activity };
        this.hNutLoadTarget(t.phase, pf);
      },
      hNutEditProfile(field, raw) {
        const t = this.hNutTarget;
        if (field === "age") t.age = Math.max(10, Math.min(100, Number(raw) || 0));
        else if (field === "sex") t.sex = raw === "female" ? "female" : "male";
        else if (field === "activity") t.activity = Number(raw) || 1.55;
        const man = Object.assign({}, t.manual);
        this.hNutRebuild(man);
      },
      hNutSaveTarget() {
        const t = this.hNutTarget;
        const man = t.manual || {};
        const ov = {};
        if (man.kcal && !man.c) ov.kcal = Math.max(0, Math.round(+t.kcal || 0));
        if (man.p) ov.p = Math.max(0, Math.round(+t.p || 0));
        if (man.f) ov.f = Math.max(0, Math.round(+t.f || 0));
        if (man.c) ov.c = Math.max(0, Math.round(+t.c || 0));
        if (man.water) ov.water = Math.max(0, Math.round(+t.water || 0));
        const prefs = this.hNutPrefs;
        const targets = Object.assign({}, prefs.targets);
        targets[t.phase] = ov;
        const nutrition = {
          phase: t.phase,
          profile: { age: +t.age || prefs.profile.age, sex: t.sex, activity: +t.activity || prefs.profile.activity },
          targets
        };
        this.settings.health = Object.assign({}, this.settings.health || {}, { nutrition });
        S.save("settings", this.settings);
        this.hNutModal = "";
        const label = (this.hNutPhaseList.find((x) => x.key === t.phase) || {}).label || "";
        this.flash("营养目标已保存 · " + label);
      }
    }
  };

  if (typeof LS !== "undefined" && LS.register) {
    LS.register("ui.mixin.health", ["core.rules", "domain.engine", "domain.health", "domain.points", "data.store", "ui.mixin.shop"], window.HealthMixin);
  }
})();
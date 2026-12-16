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

  window.HealthMixin = {
    data() {
      return {
        bodyMetrics: S.load("bodyMetrics"),
        workouts: S.load("workouts"),
        bodyChecks: S.load("bodyChecks"),
        injuries: S.load("injuries"),
        /* 当前展开的表单：'' | bm | wo | bc | inj */
        hForm: "",
        hHeight: 0,
        hGoal: 0,
        bmDraft: { date: "", weight: "", bodyFat: "", chest: "", waist: "", hip: "", note: "" },
        woDraft: { date: "", type: H.WORKOUT_TYPES[0], minutes: 60, rpe: 7, note: "" },
        bcDraft: { date: "", label: "", value: "", unit: "", ref: "" },
        injDraft: { part: "", startedDate: "", cause: "", severity: 1, note: "" },
        hTypes: H.WORKOUT_TYPES.slice()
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
      /* 近 8 周柱：高度按「周目标与最大值取大」归一，达标周用另一种颜色 */
      hBars() {
        const list = HD.weekSeries(this.workouts, this.hWeekKey, 8);
        const max = Math.max(HD.WEEKLY_TARGET, ...list.map((x) => x.count), 1);
        return list.map((x) => Object.assign({}, x, { h: Math.round((x.count / max) * 100) }));
      },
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
      hInjuryDone() { return this.hInjury.recovered.slice(0, H.INJURY_LIST_N || 6); }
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
      }
    }
  };

  if (typeof LS !== "undefined" && LS.register) {
    LS.register("ui.mixin.health", ["core.rules", "domain.engine", "domain.health", "domain.points", "data.store", "ui.mixin.shop"], window.HealthMixin);
  }
})();
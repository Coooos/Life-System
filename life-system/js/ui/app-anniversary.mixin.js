/* app-anniversary.mixin.js — 生日 / 纪念日 mixin
 * 归属：生日纪念日增删改、下次发生/倒计时展示、应用内「近期提醒」卡片
 * 依赖：anniversary.js（纯函数 Anni）/ lunar.js（Lunar）/ engine.js / store.js / rules-config.js
 * 桌面通知（提前 5 天 + 当天，每个事件每次发生只弹一次）已统一由本机服务端定时任务发送
 * （server.js + tools/service-jobs.js + tools/reminder-engine.js），页面只展示「近期提醒」卡片，
 * 不再申请浏览器通知权限、不再构造浏览器 Notification。
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store, A = window.Anni, L = window.Lunar;

  window.AnniMixin = {
    data() {
      return {
        anniversaries: S.load("anniversaries"),
        anniManageOpen: false,    // 「全部日子」折叠区
        anniFormOpen: false,
        editingAnniId: null,
        af: { name: "", type: "birthday", lunar: false, year: "", month: 1, day: 1, leap: false, note: "" }
      };
    },

    computed: {
      anniToday() { return E.today(); },
      anniLead() { return (R.REMIND && R.REMIND.leadDays) || A.DEFAULT_LEAD; },
      anniUpcoming() { return A.upcoming(this.anniversaries, this.anniToday, this.anniLead); },
      anniAll() { return A.sortedAll(this.anniversaries, this.anniToday); },
      anniNext() { return A.nextOne(this.anniversaries, this.anniToday); },
      afMonthOptions() {
        const out = [];
        for (let m = 1; m <= 12; m++) {
          out.push({ value: m, label: this.af.lunar ? L.chinaMonth(m, false) : (m + "月") });
        }
        return out;
      },
      /* 日下拉上限：农历随当年月大小/闰月变化；公历 2 月在未填年时给到 29（运行时对平年回落 2/28） */
      afDayMax() {
        const m = Number(this.af.month);
        const y = this.af.year === "" || this.af.year == null ? null : Number(this.af.year);
        if (this.af.lunar) {
          if (this.af.leap && y) return L.leapDays(y) || 29;
          if (y) return L.monthDays(y, m) || 29;
          return 30;
        }
        if (m === 2) return y ? (((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 29 : 28) : 29;
        return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
      },
      afDayOptions() {
        const out = [];
        for (let d = 1; d <= this.afDayMax; d++) out.push({ value: d, label: this.af.lunar ? L.chinaDay(d) : (d + "日") });
        return out;
      },
      /* 只有「农历 + 填了年 + 该年确有此闰月」时闰月勾选才有意义 */
      afLeapPossible() {
        if (!this.af.lunar) return false;
        const y = this.af.year === "" || this.af.year == null ? null : Number(this.af.year);
        return !!y && L.leapMonth(y) === Number(this.af.month);
      }
    },

    methods: {
      saveAnni() { S.save("anniversaries", this.anniversaries); },

      anniWhenText(d) {
        if (d.passed) return "已过";
        if (d.isToday) return "就是今天";
        return "还有 " + d.days + " 天";
      },
      anniExtraText(d) {
        if (d.type === "birthday" && d.age != null) return "满 " + d.age + " 岁";
        if (d.type === "anniversary" && d.ordinal != null) return d.ordinal > 0 ? (d.ordinal + " 周年") : "第 1 年";
        return "";
      },

      /* ---- 增删改 ---- */
      openAddAnni() {
        this.editingAnniId = null;
        this.af = { name: "", type: "birthday", lunar: false, year: "", month: 1, day: 1, leap: false, note: "" };
        this.anniFormOpen = true;
      },
      startEditAnni(a) {
        this.editingAnniId = a.id;
        this.af = {
          name: a.name, type: a.type, lunar: !!a.lunar,
          year: a.year == null ? "" : a.year, month: a.month, day: a.day,
          leap: !!a.leap, note: a.note || ""
        };
        this.anniFormOpen = true;
        this.anniManageOpen = true;
      },
      cancelAnniForm() { this.anniFormOpen = false; this.editingAnniId = null; },
      /* 切换历法/年月后，把越界的「日」收回到合法上限 */
      clampAfDay() {
        if (Number(this.af.day) > this.afDayMax) this.af.day = this.afDayMax;
        if (this.af.lunar && !this.afLeapPossible) this.af.leap = false;
      },
      submitAnni() {
        const r = A.makeItem(this.af, this.anniToday);
        if (!r.ok) { this.flashErr(r.msg || (r.errors && r.errors[0]) || "填写有误"); return; }
        if (this.editingAnniId) {
          this.anniversaries = this.anniversaries.map((x) =>
            x.id === this.editingAnniId ? Object.assign({}, x, r.item, { id: this.editingAnniId }) : x);
          this.flash("已修改：" + r.item.name);
        } else {
          this.anniversaries = this.anniversaries.concat(r.item);
          this.flash("已添加：" + r.item.name);
        }
        this.saveAnni();
        this.anniFormOpen = false;
        this.editingAnniId = null;
      },
      async removeAnni(a) {
        if (!(await this.askConfirm("删除 [" + a.name + "] 的" + (a.meta ? a.meta.label : "提醒") + "？", "删除后这个生日或纪念日提醒将无法恢复。", { confirmText: "删除", danger: true }))) return;
        this.anniversaries = A.withoutItem(this.anniversaries, a.id);
        if (this.editingAnniId === a.id) { this.editingAnniId = null; this.anniFormOpen = false; }
        this.saveAnni();
        this.flash("已删除：" + a.name);
      }
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.anniversary", ["domain.anniversary", "domain.lunar", "domain.engine", "data.store", "core.rules"], window.AnniMixin);
})();

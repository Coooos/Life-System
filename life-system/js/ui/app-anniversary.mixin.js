/* app-anniversary.mixin.js — 生日 / 纪念日 mixin
 * 归属：生日纪念日增删改、下次发生/倒计时展示、应用内提醒卡、浏览器桌面通知（提前 5 天 + 当天，去重）
 * 依赖：anniversary.js（纯函数 Anni）/ lunar.js（Lunar）/ engine.js / store.js / rules-config.js
 * 硬约束：纯本地网页无服务器，只有「打开页面」时能检查并提醒；通知授权必须在用户点击手势内请求。
 */
(function () {
  "use strict";
  const E = window.Engine, R = window.RULES, S = window.Store, A = window.Anni, L = window.Lunar;

  /* 通知去重是纯内部缓存（不进备份、不受 Store 管），直接读写独立 localStorage 键 */
  const NOTIF_KEY = "ls_anniNotified";
  function readNotif() {
    try { const raw = window.localStorage.getItem(NOTIF_KEY); return raw ? JSON.parse(raw) : {}; }
    catch (e) { return {}; }
  }
  function writeNotif(v) {
    try { window.localStorage.setItem(NOTIF_KEY, JSON.stringify(v)); } catch (e) { /* 忽略写入失败 */ }
  }

  window.AnniMixin = {
    data() {
      return {
        anniversaries: S.load("anniversaries"),
        notifMap: readNotif(),
        notifPerm: ("Notification" in window) ? window.Notification.permission : "unsupported",
        anniManageOpen: false,    // 「全部日子」折叠区
        anniFormOpen: false,
        editingAnniId: null,
        af: { name: "", type: "birthday", lunar: false, year: "", month: 1, day: 1, leap: false, note: "" }
      };
    },

    computed: {
      anniToday() { return E.today(); },
      anniLead() { return (R.REMIND && R.REMIND.leadDays) || A.DEFAULT_LEAD; },
      notifSupported() { return "Notification" in window; },
      notifOn() { return this.notifPerm === "granted"; },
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
      },

      /* ---- 桌面通知（提前 5 天 + 当天，每个事件每次发生只弹一次） ---- */
      enableNotif() {
        if (!this.notifSupported) { this.flashErr("当前浏览器不支持桌面通知（可用 http(s) 打开或换 Chrome/Edge）"); return; }
        const handle = (perm) => {
          this.notifPerm = perm;
          if (perm === "granted") this.checkAnniNotify(true);
          else if (perm === "denied") this.flashErr("通知权限被拒绝，可在浏览器地址栏左侧的站点设置里开启");
        };
        try {
          const res = window.Notification.requestPermission(handle); // 旧版走回调
          if (res && typeof res.then === "function") res.then(handle);  // 新版返回 Promise
        } catch (e) {
          this.flashErr("无法请求通知权限：" + (e && e.message ? e.message : e));
        }
      },
      notifTitle(d) {
        const label = d.meta.label;
        if (d.isToday) return d.meta.ico + " 今天是" + d.name + "的" + label;
        return d.meta.ico + " " + d.name + "的" + label + "还有 " + d.days + " 天";
      },
      checkAnniNotify(manual) {
        if (!this.notifSupported || window.Notification.permission !== "granted") {
          if (manual) this.flashErr("还没有桌面通知权限，点击「开启桌面提醒」授权");
          return;
        }
        let fired = 0;
        this.anniUpcoming.forEach((d) => {
          const key = d.id + "@" + d.occDate;
          if (this.notifMap[key]) return;
          const extra = this.anniExtraText(d);
          const body = d.occDate + "（" + d.dateLabel + "）" + (extra ? " · " + extra : "") + (d.note ? " · " + d.note : "");
          try { new window.Notification(this.notifTitle(d), { body: body, tag: "anni-" + d.id }); } catch (e) { /* 个别环境禁止构造，忽略 */ }
          this.notifMap[key] = true;
          fired++;
        });
        if (fired) { this.notifMap = Object.assign({}, this.notifMap); writeNotif(this.notifMap); }
        if (manual) this.flash(fired ? ("已提醒 " + fired + " 条近期生日 / 纪念日") : ("近 " + this.anniLead + " 天没有待提醒的日子"));
      }
    },

    mounted() {
      // 打开应用即检查一次（仅在已授权时真正弹通知；去重 map 保证每个事件每次发生只弹一次）
      this.checkAnniNotify(false);
    }
  };
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.mixin.anniversary", ["domain.anniversary", "domain.lunar", "domain.engine", "data.store", "core.rules"], window.AnniMixin);
})();

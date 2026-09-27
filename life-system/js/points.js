/* points.js — 积分系统纯函数层（余额 / 加分 / 里程碑 / 月度结算 / 兑换 / 默认商品）
 * 依赖：engine.js / rules-config.js；不碰 DOM / Vue，可 node 单测
 * 口径：只奖不罚；1 分 ≈ ¥1。加分全部幂等（source+ref 去重），重复加载/重复操作不重复发
 */
(function (global) {
  "use strict";
  const E = global.Engine, R = global.RULES;
  const P = R.POINTS;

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

  function uid() { return global.Store ? global.Store.uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  const Points = {
    DEFAULT_ITEMS,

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
        note: entry.note || ""
      };
      list.push(rec);
      return { logs: list, added: rec };
    },

    /* 打卡 +1（每习惯·每天幂等；取消重打不重复发） */
    earnCheckin(logs, habitId, date) {
      return Points.award(logs, { source: "checkin", points: P.checkin, ref: habitId + "@" + date, date, note: "每日打卡" });
    },

    /* 连续里程碑：传入当前连续天数，跨过 7/30/100 阈值即发（可多个）。
     * ref 带日期：同一天不重复；中断后重新达成（不同日期）可再得。返回 { logs, added } */
    streakAwards(logs, streak, date) {
      let list = (logs || []).slice();
      const added = [];
      Object.keys(P.streak).forEach((n) => {
        const k = +n;
        if (streak >= k) {
          const r = Points.award(list, {
            source: "streak", points: P.streak[n],
            ref: "streak" + k + "@" + date, date, note: "连续打卡 " + k + " 天"
          });
          list = r.logs;
          if (r.added) added.push(r.added);
        }
      });
      return { logs: list, added };
    },

    /* 月度结算（月份数据定型后调用，幂等）：全勤奖 + 月评分达标。返回 { logs, added }
     * 全勤口径：该月每一天、每个 active 习惯都完成（习惯集合月中变动时为近似） */
    settleMonth(store, ym) {
      let list = (store.pointLogs || []).slice();
      const added = [];
      const run = (e) => {
        const r = Points.award(list, e);
        list = r.logs;
        if (r.added) added.push(r.added);
      };

      const habits = (store.habits || []).filter((h) => h.active);
      const p = E.parseMonth(ym);
      let full = habits.length > 0 && !!p;
      if (full) {
        const days = E.daysInMonth(p.y, p.m);
        const logs = store.habitLogs || {};
        for (let d = 1; d <= days && full; d++) {
          const ds = E.monthKey(p.y, p.m) + "-" + String(d).padStart(2, "0");
          for (const h of habits) {
            if (!E.isDoneVal(logs[h.id] && logs[h.id][ds])) { full = false; break; }
          }
        }
      }
      if (full) run({ source: "fullMonth", points: P.fullMonth, ref: "full@" + ym, date: ym + "-01", note: ym + " 月度全勤" });

      const score = E.monthScore(store, ym);
      if (score >= 9) run({ source: "monthScore", points: P.monthScore[9], ref: "score@" + ym, date: ym + "-01", note: ym + " 月评分 ≥9" });
      else if (score >= 8) run({ source: "monthScore", points: P.monthScore[8], ref: "score@" + ym, date: ym + "-01", note: ym + " 月评分 ≥8" });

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
      list.push({ id, date: today, kind: "spend", source: "redeem", points: item.cost, ref: item.id + "@" + today, note: "兑换：" + item.name });
      const redemption = { id: "r" + id, logId: id, date: today, itemId: item.id, name: item.name, cost: item.cost };
      const rds = (redemptions || []).slice();
      rds.unshift(redemption);
      return { ok: true, msg: "已兑换：" + item.name, logs: list, redemption, redemptions: rds };
    },

    /* 撤销兑换（回撤）：按 spend 流水 id 删除该笔兑换支出流水与对应兑换记录，余额自动退回。
     * 幂等：记录不存在/已撤销时原样返回、refunded=0。返回 { logs, redemptions, refunded } */
    revokeByLogId(logs, redemptions, logId) {
      const hit = (logs || []).find((l) => l.id === logId && l.kind === "spend" && l.source === "redeem");
      const list = (logs || []).filter((l) => l.id !== logId);
      const rds = (redemptions || []).filter(
        (r) => !(r.logId === logId || r.id === "r" + logId)
      );
      return { logs: list, redemptions: rds, refunded: hit ? hit.points : 0 };
    }
  };

  global.Points = Points;
  // node 端（单测）复用
  if (typeof module !== "undefined" && module.exports) module.exports = Points;
})(typeof window !== "undefined" ? window : global);

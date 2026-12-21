/* wealth-dashboard 规则引擎 — 纯函数，不依赖 Vue，可在任何环境测试
 * 所有阈值来自 wealth-rules-config.js（RULES），本文件不出现魔法数字。
 */
(function (global) {
  "use strict";
  const R = global.WDRULES || global.RULES; /* 生活系统嵌入时优先取 WDRULES，隔离双方 RULES */

  /* ---------- 工具 ---------- */
  const round2 = (x) => Math.round(x * 100) / 100;
  const pct1 = (x) => Math.round(x * 10) / 10;

  /* ---------- 红利低波年线档位 ----------
   * 出处：长期投资计划.md 执行规则 规则2/规则3
   * rollAmount = 滚动仓总额（用户设置），档位比例输出建议金额
   */
  function dividendTier(price, ma250, rollAmount) {
    if (!price || !ma250) return { hasData: false };
    const dev = (price - ma250) / ma250 * 100; // 偏离%，低于为负
    let tier, type, action, frac;
    if (dev <= R.dividend.full)        { tier = "低于年线15%以上"; type = "buy";  action = "把滚动仓补满（只保留底仓不动）"; frac = 1; }
    else if (dev <= R.dividend.buy2)   { tier = "低于年线8%~15%";  type = "buy";  action = "再买入滚动仓的1/3"; frac = 1 / 3; }
    else if (dev <= R.dividend.buy1)   { tier = "低于年线3%~8%";   type = "buy";  action = "买入滚动仓的1/3"; frac = 1 / 3; }
    else if (dev <= R.dividend.sell1)  { tier = "年线±缓冲区内";   type = "hold"; action = "观察，不急——避免年线附近来回打脸"; frac = 0; }
    else if (dev <= R.dividend.sell2)  { tier = "高于年线5%~10%";  type = "sell"; action = "卖出滚动仓的1/3（底仓不动）"; frac = 1 / 3; }
    else if (dev <= R.dividend.sellOut){ tier = "高于年线10%~15%"; type = "sell"; action = "再卖出滚动仓的1/3"; frac = 1 / 3; }
    else                               { tier = "高于年线15%以上"; type = "sell"; action = "滚动仓基本卖完，只保留底仓"; frac = 1; }
    return {
      hasData: true, price, ma250,
      deviation: round2(dev), deviationPct: pct1(dev),
      tier, tierType: type, action,
      amount: rollAmount ? Math.round(rollAmount * frac) : 0
    };
  }

  /* ---------- 纳指100估值定投 ----------
   * 主指标估值比，利率修正±一档，回撤修正上调，封顶2.0B。出处：长期投资计划.md
   */
  function nasdaqTier(pe, pe10y, treasury, drawdown, baseB) {
    if (!pe || !pe10y) return { hasData: false };
    const ratio = pe / pe10y;
    const N = R.nasdaq;
    const levels = [N.coef.extreme, N.coef.high, N.coef.normal, N.coef.low]; // 贵→便宜
    const names = ["极高估", "高估", "正常", "低估"];
    const log = [`估值比 = ${round2(pe)} / ${round2(pe10y)} = ${round2(ratio)}`];

    let idx;
    if (ratio <= N.underval) idx = 3;
    else if (ratio <= N.overval) idx = 2;
    else if (ratio <= N.extreme) idx = 1;
    else idx = 0;
    log.push(`基础档：${names[idx]}（估值比分档 ${N.underval}/${N.overval}/${N.extreme}）`);

    // 利率修正（辅助，不盖过主指标）
    if (treasury != null && treasury > 0) {
      const ey = 1 / pe;
      if (ey < treasury && idx > 0) { idx -= 1; log.push(`利率修正：盈利收益率 ${pct1(ey * 100)}% < 美债 ${pct1(treasury * 100)}%，往贵一档 → ${names[idx]}`); }
      else if (ey - treasury >= N.rateAdj / 100 && idx < 3) { idx += 1; log.push(`利率修正：盈利收益率 ${pct1(ey * 100)}% - 美债 ${pct1(treasury * 100)}% ≥ 1%，往便宜一档 → ${names[idx]}`); }
      else log.push(`利率修正：未触发（盈利收益率 ${pct1(ey * 100)}% vs 美债 ${pct1(treasury * 100)}%）`);
    } else log.push("利率修正：缺美债数据，跳过");

    let coef = levels[idx];
    // 回撤修正：>15%升一档，>25%升两档，沿系数阶梯上调，封顶2.0（仅长期仓）。出处：长期投资计划.md 回撤修正
    if (drawdown != null && drawdown < 0) {
      const d = -drawdown;
      const ladder = [N.coef.extreme, N.coef.high, N.coef.normal, N.coef.low, N.coef.cap]; // 贵→便宜阶梯，末位封顶
      let li = ladder.indexOf(coef);
      if (d >= 15) {
        const steps = d >= 25 ? 2 : 1;
        li = Math.min(ladder.length - 1, li + steps);
        coef = ladder[li];
        log.push(`回撤修正：回撤 ${pct1(d)}% ${d >= 25 ? "≥ 25%，上调两档" : "≥ 15%，上调一档"} → ${coef}B${coef === N.coef.cap ? "（封顶）" : ""}`);
      } else log.push(`回撤修正：回撤 ${pct1(d)}%，未达15%阈值`);
    } else log.push("回撤修正：无回撤数据或无回撤，跳过");

    const amount = Math.round(baseB * coef);
    return {
      hasData: true, pe, pe10y, treasury, drawdown,
      ratio: round2(ratio), tier: names[idx], tierType: idx >= 3 ? "buy" : idx === 2 ? "hold" : "sell",
      coefficient: coef, coefB: coef, amount, log
    };
  }

  /* ---------- 创业板指 PE 定投 ----------
   * 主指标 PE-TTM 分档（近似历史分位：≤30 低估 / 30~42 中性 / 42~55 偏高 / >55 高估），
   * 回撤修正：近1年高点回撤 ≥20% 上调一档、≥35% 上调两档，封顶 2.0C。出处：长期投资计划.md
   */
  function chinextTier(pe, drawdown, baseC) {
    if (!pe) return { hasData: false };
    const C = R.chinext;
    const levels = [C.coef.extreme, C.coef.high, C.coef.normal, C.coef.low]; // 贵→便宜
    const names = ["高估", "偏高", "中性", "低估"];
    const log = [`PE-TTM = ${round2(pe)}`];

    let idx;
    if (pe <= C.low) idx = 3;
    else if (pe <= C.normal) idx = 2;
    else if (pe <= C.high) idx = 1;
    else idx = 0;
    log.push(`基础档：${names[idx]}（PE 分档 ≤${C.low}/${C.normal}/${C.high}）`);

    let coef = levels[idx];
    // 回撤修正（综合信息辅助，不盖过主指标）：大跌之后便宜更便宜，上调系数
    if (drawdown != null && drawdown < 0) {
      const d = -drawdown;
      const ladder = [C.coef.extreme, C.coef.high, C.coef.normal, C.coef.low, C.coef.cap];
      let li = ladder.indexOf(coef);
      if (d >= C.dd2) {
        li = Math.min(ladder.length - 1, li + 2);
        log.push(`回撤修正：近1年高点回撤 ${pct1(d)}% ≥ ${C.dd2}%，上调两档 → ${ladder[li]}B${ladder[li] === C.coef.cap ? "（封顶）" : ""}`);
      } else if (d >= C.dd1) {
        li = Math.min(ladder.length - 1, li + 1);
        log.push(`回撤修正：近1年高点回撤 ${pct1(d)}% ≥ ${C.dd1}%，上调一档 → ${ladder[li]}B`);
      } else log.push(`回撤修正：回撤 ${pct1(d)}%，未达 ${C.dd1}% 阈值`);
      coef = ladder[li];
    } else log.push("回撤修正：无回撤数据，跳过");

    const amount = Math.round(baseC * coef);
    let action;
    if (coef >= C.coef.low) action = "低估机会：多投（C × 系数）";
    else if (coef >= C.coef.normal) action = "中性估值：正常定投";
    else if (coef > 0) action = "偏高：只投原计划的一半";
    else action = "高估：暂停定投，等回调";

    return {
      hasData: true, pe, drawdown,
      tier: names[idx], tierType: idx >= 3 ? "buy" : idx === 2 ? "hold" : "sell",
      coefficient: coef, amount, action, log
    };
  }

  /* ---------- 仓位校验 ----------
   * 校验口径：单板块/产业链合并 ≤1w（交易仓）；四象限上限基数 = 交易仓可用资金 × envCap
   * （tradeFunds 未填时回退旧口径：总资产 × 50% × envCap，并在返回里标记估算）
   * 出处：基金交易手册.md 交易仓总纲 / 市场环境纪律
   */
  function positionCheck(positions, env, navMap, tradeFunds) {
    const P = R.position;
    const list = Array.isArray(positions) ? positions : [];
    const nav = navMap && typeof navMap === "object" ? navMap : {};
    const amount = (p) => (p.shares && nav[p.code] ? p.shares * nav[p.code] : (p.manualAmount || 0));
    const trade = list.filter((p) => p && p.book === "trade");
    const longs = list.filter((p) => p && p.book === "long");
    const tradeTotal = trade.reduce((s, p) => s + amount(p), 0);
    const longTotal = longs.reduce((s, p) => s + amount(p), 0);
    const total = tradeTotal + longTotal;
    /* 非法/缺失 env 回退 green，避免 envCap=undefined 导致 cap=NaN、提示串出现 ¥NaN。
     * 注意 red 档合法值就是 0，不能用 ||（会把 0 当缺失误回退 green），用 != null 判定。 */
    const envCap = (P.envCap && P.envCap[env] != null) ? P.envCap[env] : ((P.envCap && P.envCap.green) || 0);
    const fundBase = tradeFunds > 0 ? tradeFunds : total * P.longTradeRatio; // 可用资金优先，未填回退
    const fundEstimated = !(tradeFunds > 0);

    // 板块分布（不合并）与产业链合并口径
    const bySectorMap = {}, byChainMap = {};
    trade.forEach((p) => {
      const a = amount(p);
      bySectorMap[p.sector] = (bySectorMap[p.sector] || 0) + a;
      const key = p.chain || p.sector;
      byChainMap[key] = (byChainMap[key] || 0) + a;
    });
    const bySector = Object.entries(bySectorMap).map(([name, amt]) => ({
      name, amount: Math.round(amt), pct: tradeTotal ? pct1((amt / tradeTotal) * 100) : 0,
      over: amt > P.sectorCap
    })).sort((a, b) => b.amount - a.amount);
    const byChain = Object.entries(byChainMap).map(([name, amt]) => ({
      name, amount: Math.round(amt), pct: tradeTotal ? pct1((amt / tradeTotal) * 100) : 0,
      warn: tradeTotal > 0 && amt / tradeTotal > P.chainWarnPct
    })).sort((a, b) => b.amount - a.amount);

    const violations = [];
    // 1) 单板块（含产业链合并）超 1w
    byChain.filter((c) => c.amount > P.sectorCap).forEach((c) =>
      violations.push(`${c.name} 合并金额 ¥${c.amount.toLocaleString()} 超单板块上限 ¥${P.sectorCap.toLocaleString()}`));
    // 2) 板块数超限
    const sectorCount = Object.keys(bySectorMap).length;
    if (sectorCount > P.maxSectors) violations.push(`持有 ${sectorCount} 个板块，超上限 ${P.maxSectors}`);
    // 3) 单板块基金数超限
    Object.entries(bySectorMap).forEach(([sec]) => {
      const n = trade.filter((p) => p.sector === sec).length;
      if (n > P.fundsPerSector) violations.push(`${sec} 持有 ${n} 只基金，超上限 ${P.fundsPerSector}`);
    });
    // 4) 环境仓位上限（基数 = 交易仓可用资金 × envCap；未填时估算并提示）
    if (total > 0) {
      const cap = fundBase * envCap;
      if (env === "red" && tradeTotal > 0) violations.push("🔴 下跌趋势强制空仓：交易仓必须清空");
      else if (tradeTotal > cap) violations.push(`${envLabel(env)}环境仓位上限 ¥${Math.round(cap).toLocaleString()}（占可用资金 ${pct1(envCap * 100)}%），当前交易仓 ¥${Math.round(tradeTotal).toLocaleString()}`);
      if (fundEstimated && env !== "red") violations.push("未填写「交易仓可用资金」，环境上限按 总资产×50% 估算——请在设置页填写准确值");
    }
    // 5) 50/50 配比硬规则：交易仓不得超过长期仓
    const ratioOK = total === 0 || tradeTotal <= longTotal * 1.001;
    if (!ratioOK) violations.push("交易仓超过长期仓（硬规则：长期仓=交易仓=总资产50%）");

    return { total, tradeTotal, longTotal, bySector, byChain, violations, ratioOK, fundEstimated, envCapAmount: Math.round(fundBase * envCap) };
  }
  function envLabel(env) {
    const e = R.envs.find((x) => x.key === env);
    return e ? e.icon + e.label.split("：")[0] : "未知";
  }

  /* ---------- 盈亏比 ----------
   * ratio = (target-entry)/(entry-stop)；门槛趋势2:1 波段/观察1.5:1
   */
  function rrCheck(entry, target, stop, tradeType) {
    if (!entry || !target || !stop || stop >= entry || target <= entry) return null;
    const ratio = (target - entry) / (entry - stop);
    const threshold = R.rr[tradeType] || R.rr.swing;
    return { ratio: round2(ratio), threshold, pass: ratio >= threshold };
  }

  /* ---------- 交易评分 ----------
   * 自动维度：method/rr/exposure/exit；主观维度：logic/anchor/entry（滑条）
   * 硬扣分项：触发各-10分并记入 deductions。出处：交易操作评分细则.md
   */
  function scoreTrade(form) {
    const D = R.score.dims;
    const dims = [], deductions = [];
    let total = 0;

    // 方法分类（自动）
    let method;
    if (!form.tradeType) { method = 0; deductions.push("未分清趋势/波段/长期（方法分类 0 分）"); }
    else if (form.tradeType === "long") { method = 4; deductions.push("长期仓不适用交易评分细则，请按长期投资计划处理（方法分类减分）"); }
    else method = 7;
    dims.push({ name: "方法分类", got: method, max: D.method });
    total += method;

    // 主逻辑（手动）
    dims.push({ name: "主逻辑", got: form.logic || 0, max: D.logic });
    total += form.logic || 0;

    // 盘面锚点（手动，辅助提示）
    let anchor = form.anchor || 0;
    dims.push({ name: "盘面锚点", got: anchor, max: D.anchor });
    total += anchor;
    if (anchor <= 6) deductions.push("盘面锚点弱：无ETF/指数锚点只能暂评分，不给确定执行结论");

    // 买卖点质量（手动）
    dims.push({ name: "买卖点质量", got: form.entry || 0, max: D.entry });
    total += form.entry || 0;

    // 盈亏比（自动）
    const rr = rrCheck(form.entryPrice, form.target, form.stop, form.tradeType === "long" ? null : form.tradeType);
    let rrScore;
    if (form.tradeType === "long") { rrScore = 8; deductions.push("长期仓按估值定投，盈亏比维度按默认 8 分计"); }
    else if (!rr) { rrScore = 7; deductions.push("盈亏比不可计算（缺买入价/目标位/止损位），按暂评 7 分"); }
    else if (rr.pass) rrScore = 15;
    else { rrScore = 4; deductions.push(`盈亏比 ${rr.ratio} 不达门槛 ${rr.threshold}:1，不够赔率不做`); }
    dims.push({ name: "盈亏比", got: rrScore, max: D.rr });
    total += rrScore;

    // 仓位与重复暴露（自动：与现有持仓合并校验）
    let expScore;
    if (form.amount && form.sector && form.currentPositions) {
      const merged = form.currentPositions
        .filter((p) => p.book === "trade" && (p.chain || p.sector) === (form.chain || form.sector))
        .reduce((s, p) => s + (p.manualAmount || (p.shares && p.nav ? p.shares * p.nav : 0)), 0);
      if (merged + form.amount > R.position.sectorCap) {
        expScore = 2;
        deductions.push(`合并后 ¥${Math.round(merged + form.amount).toLocaleString()} 超单板块上限 ¥${R.position.sectorCap.toLocaleString()}（同一大逻辑已经很重还扩张）`);
      } else expScore = 10;
    } else { expScore = 6; deductions.push("仓位影响未校验（缺金额/板块/持仓数据），按 6 分暂评"); }
    dims.push({ name: "仓位与暴露", got: expScore, max: D.exposure });
    total += expScore;

    // 退出计划（勾选自动）
    const exits = [form.exitMa20, form.exitFront, form.exitMoney].filter(Boolean).length;
    const exitScore = Math.round((D.exit * exits) / 3);
    dims.push({ name: "退出计划", got: exitScore, max: D.exit });
    total += exitScore;
    if (exits < 3) deductions.push(`退出计划不完整（${exits}/3：20日线/结构失效点/金额止损）`);

    // 硬扣分项
    const hardMap = [
      ["averaging", "硬扣分：因下跌补仓摊平（禁止）"],
      ["fomo", "硬扣分：因怕踏空追高"],
      ["profitAdd", "硬扣分：只因为有浮盈就加仓"],
      ["qdiiEmotion", "硬扣分：把QDII/长期仓按交易仓情绪处理"]
    ];
    let hardCount = 0;
    hardMap.forEach(([k, msg]) => { if (form[k]) { hardCount++; deductions.push(msg); } });
    total -= hardCount * R.score.hardPenalty;

    total = Math.max(0, Math.min(100, Math.round(total)));
    const g = R.score.grades.find((x) => total >= x[0]);
    const result = { total, grade: g[1], gradeKey: g[2], advice: g[3], dims, deductions };
    // 锚点门禁：anchor 未打分且无价格锚点 → 只给暂评
    const hasPriceAnchor = !!(form.entryPrice && form.target && form.stop);
    return applyAnchorGate(result, form.anchor || 0, hasPriceAnchor);
  }

  /* ---------- 锚点门禁：无锚点不给确定结论 ----------
   * 细则铁律：没有盘面锚点只能给暂评分，不能给确定执行结论。
   * anchor 未打分且没有任何价格锚点 → 等级强制 clamp 到"勉强合格"，结论降级为暂评。
   */
  function applyAnchorGate(result, anchor, hasPriceAnchor) {
    if (anchor === 0 && !hasPriceAnchor) {
      // 只有总分 >60 才压级为"勉强合格"；≤60 保持原等级（fail）
      if (result.total > 60) {
        const bare = R.score.grades.find((g) => g[0] <= 60);
        result.total = Math.min(result.total, 60);
        result.gradeKey = bare[2];
        result.grade = bare[1];
      }
      result.advice = "盘面锚点缺失，只给暂评分——请补 ETF/指数/龙头锚点后重新评分，不给确定执行结论";
      if (!result.deductions.some((d) => d.includes("锚点"))) {
        result.deductions.push("锚点门禁：无盘面锚点（ETF/指数/龙头），结论强制降级为暂评");
      }
    }
    return result;
  }

  /* ---------- 卖出评分 ----------
   * 六维 100 分：卖因/锚点/目标仓位/再买回条件/冷却期/按系统。出处：卖出后标准再买回规则.md
   */
  function scoreSell(form) {
    const D = R.score.sellDims;
    const dims = [], deductions = [];
    let total = 0;

    // 卖因明确
    let reason;
    if (!form.sellReason) { reason = 0; deductions.push("卖因未归类 S1~S6，无法判断是止损/止盈/撤退"); }
    else if (R.sellReasons.some((s) => s.key === form.sellReason)) reason = 10;
    else reason = 5;
    dims.push({ name: "卖因明确", got: reason, max: D.reason });
    total += reason;

    // 卖出锚点（滑条）
    let anchor = form.anchor || 0;
    dims.push({ name: "卖出锚点", got: anchor, max: D.anchor });
    total += anchor;
    if (anchor === 0) deductions.push("卖出锚点缺失：无 20/60 日线、量价或情绪依据，按暂评处理");

    // 卖后目标仓位
    const tp = form.targetPos || 0;
    dims.push({ name: "卖后目标仓位", got: tp, max: D.targetPos });
    total += tp;
    if (tp < D.targetPos / 2) deductions.push("卖后目标仓位未写清：不知道要降到多少");

    // 再买回条件
    const rb = form.rebuyCond || 0;
    dims.push({ name: "再买回条件", got: rb, max: D.rebuyCond });
    total += rb;
    if (rb < D.rebuyCond / 2) deductions.push("再买回条件未写清：什么情况下买回来");

    // 冷却期
    const cd = form.cooldownOk ? D.cooldown : 0;
    dims.push({ name: "冷却期", got: cd, max: D.cooldown });
    total += cd;
    if (!form.cooldownOk) deductions.push("冷却期未确认：S1/S2/S5/S6≥3交易日，S4≥5交易日（自然日×1.4）");

    // 按系统执行
    const byMap = { ok: D.bySystem, partial: Math.round(D.bySystem / 2), no: 0 };
    const bs = byMap[form.bySystem] !== undefined ? byMap[form.bySystem] : 0;
    dims.push({ name: "按系统执行", got: bs, max: D.bySystem });
    total += bs;
    if (form.bySystem === "no") deductions.push("未按系统执行（❌），先对错误分类再谈下次");
    else if (form.bySystem === "partial") deductions.push("部分按系统（⚠️），复盘时找偏离点");

    // 卖出硬扣分项
    const hardMap = Object.entries(R.score.sellHard);
    let hardCount = 0;
    hardMap.forEach(([k, msg]) => { if (form[k]) { hardCount++; deductions.push("硬扣分：" + msg); } });
    total -= hardCount * R.score.hardPenalty;

    total = Math.max(0, Math.min(100, Math.round(total)));
    const g = R.score.grades.find((x) => total >= x[0]);
    const result = { total, grade: g[1], gradeKey: g[2], advice: g[3], dims, deductions };
    // 卖出同样过锚点门禁（卖出锚点缺失 → 暂评）
    return applyAnchorGate(result, anchor, false);
  }

  /* ---------- 六维绿灯 ----------
   * 六项全亮才可操作。出处：基金交易手册.md 每日绿灯原则
   */
  function greenLight(checks) {
    const all = checks.every((c) => c.on);
    return { all, list: checks };
  }

  /* ---------- 冷却期检查 ----------
   * 同板块卖出后 N 交易日内再买入给提示。自然日 ≈ 交易日 × 1.4（周末折算）。
   * 出处：卖出后标准再买回规则.md
   */
  function cooldownCheck(trades, sector, newDateStr) {
    if (!sector || !newDateStr) return null;
    const sells = trades.filter((t) => t.sector === sector && /卖|减|清/.test(t.op) && t.sellReason);
    if (!sells.length) return null;
    sells.sort((a, b) => (a.date < b.date ? 1 : -1));
    const last = sells[0];
    const sr = R.sellReasons.find((s) => s.key === last.sellReason);
    if (!sr || sr.cooldownDays === 0) return null;
    const naturalDays = Math.ceil(sr.cooldownDays * (R.tradeDayToNatural || 1.4));
    const days = Math.floor((new Date(newDateStr) - new Date(last.date)) / 86400000);
    if (days >= 0 && days < naturalDays) {
      return `${sector} 于 ${last.date} 因 ${sr.key}（${sr.label}）卖出，冷却期 ${sr.cooldownDays} 个交易日（≈${naturalDays} 自然日）：不讨论买回，刚卖就拉回是最容易冲动的时刻`;
    }
    return null;
  }

  const engine = { dividendTier, nasdaqTier, chinextTier, positionCheck, rrCheck, scoreTrade, scoreSell, greenLight, cooldownCheck, envLabel };
  global.WDEngine = engine;
  if (typeof module !== "undefined") module.exports = engine; // 供 Node 测试
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.wealth.engine", ["core.wealth.rules"], engine);
})(typeof window !== "undefined" ? window : globalThis);

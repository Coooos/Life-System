/* wealth-loader.js — 数据装载层：合并 js/data/wealth-market.js 自动行情与设置页手填数据，输出统一视图 + 时效检查
 * 优先级：手填(manual) > data.js(MARKET_DATA)；两者皆空 → 待数据状态
 */
(function (global) {
  "use strict";
  const S = (global.WDRULES || global.RULES).staleDays;

  function daysAgo(dateStr) {
    if (!dateStr) return Infinity;
    return Math.floor((Date.now() - new Date(dateStr + "T23:59:59").getTime()) / 86400000);
  }

  /* 合并后的行情视图 */
  function market(marketData, manual) {
    const md = marketData || {};
    const m = manual || {};
    const pick = (manualVal, autoVal) => (manualVal !== undefined && manualVal !== null && manualVal !== "" ? Number(manualVal) : (autoVal !== null && autoVal !== undefined ? autoVal : null));

    const dividend = {
      price: pick(m.dividendPrice, md.dividend && md.dividend.price),
      ma250: pick(m.dividendMa250, md.dividend && md.dividend.ma250),
      date: (md.dividend && md.dividend.date) || null
    };
    let treasury = pick(m.treasury, md.nasdaq && md.nasdaq.treasury10y);
    if (treasury !== null && treasury > 1) treasury = treasury / 100; // 手填4.45% → 0.0445
    const nasdaq = {
      index: pick(m.index, md.nasdaq && md.nasdaq.index),
      high1y: pick(m.high1y, md.nasdaq && md.nasdaq.high1y),
      peNtm: pick(m.peNtm, md.nasdaq && md.nasdaq.peNtm),
      pe10y: pick(m.pe10y, md.nasdaq && md.nasdaq.peNtm10yAvg),
      treasury,
      drawdown: pick(m.drawdown, md.nasdaq && md.nasdaq.drawdownPct),
      peUpdated: m.peUpdated || (md.nasdaq && md.nasdaq.peUpdated) || null
    };
    const chinext = {
      index: pick(m.chinextIndex, md.chinext && md.chinext.index),
      high1y: pick(m.chinextHigh1y, md.chinext && md.chinext.high1y),
      peNtm: pick(m.chinextPeNtm, md.chinext && md.chinext.peNtm),
      drawdown: pick(m.chinextDrawdown, md.chinext && md.chinext.drawdownPct),
      peUpdated: m.chinextPeUpdated || (md.chinext && md.chinext.peUpdated) || null
    };
    const fetchedAt = md.fetchedAt || null;
    const navMap = {};
    (md.navs || []).forEach((n) => { if (n.code) navMap[n.code] = n.nav; });

    return { dividend, nasdaq, chinext, navMap, fetchedAt };
  }

  /* 时效检查：返回 {dividend, nasdaq, chinext, positions, count} 各为 bool（true=过期） */
  function staleCheck(view, meta) {
    const marketOld = view.fetchedAt ? daysAgo(view.fetchedAt.slice(0, 10)) > S.market : true;
    const peOld = view.nasdaq.peUpdated ? daysAgo(view.nasdaq.peUpdated) > S.peNtm : true;
    const chinextPeOld = view.chinext.peUpdated ? daysAgo(view.chinext.peUpdated) > S.peNtm : true;
    const posOld = meta.positionsUpdatedAt ? daysAgo(meta.positionsUpdatedAt) > S.positions : false;
    return {
      dividend: view.dividend.price === null || marketOld,
      nasdaq: view.nasdaq.peNtm === null || peOld,
      chinext: view.chinext.peNtm === null || chinextPeOld,
      positions: posOld,
      count: (marketOld ? 1 : 0) + (peOld ? 1 : 0) + (chinextPeOld ? 1 : 0)
    };
  }

  const api = { market, staleCheck, daysAgo };
  global.WDData = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("data.wealth.loader", ["core.wealth.rules"], api);
})(window);

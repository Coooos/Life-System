/* templates/shop.js — 奖励页（积分商城）
 * 2026-12-22 方案 B「货架橱窗 SHELF WINDOW」：页头 → 余额条 → 分类筛选 → 4 列商品卡 → 底部 积分流水 + 积分获取规则。
 * 原有全部交互（新增 / 编辑 / 删除 / 恢复默认 / 补算 / 兑换 / 撤销 / 规则展开）逐一保留；
 * 布局样式在 css/13-rewards-showcase.css（作用域 .shop-page）。
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.shop = `
    <section v-if="page==='shop'" class="shop-page">
      <!-- ========== 页头 ========== -->
      <header class="rw-top">
        <div class="rw-top-copy">
          <span class="rw-kick">REWARDS · SHOWCASE · {{ shopItems.length }} 件奖励 · 1 分 ≈ ¥1</span>
          <h1 class="rw-title">奖励<span class="rw-cur">_</span></h1>
          <p class="rw-sub">可兑换 <b>{{ pointTotals.balance }}</b> 分 · 今日 <b>+{{ pointTotals.todayEarned }}</b> · 累计 <b>{{ pointTotals.earned }}</b> · 已兑换 <b>{{ pointTotals.spent }}</b>（{{ rwSpendCount }} 次）<template v-if="nextReward"> · 下一奖励还差 <b>{{ rwNextGap }}</b> 分</template></p>
        </div>
        <div class="rw-top-act">
          <button v-if="shopRetired.length" type="button" class="btn btn-sm" title="把删掉的默认奖励补回来（自定义奖励保留）" @click="restoreDefaultItems"><ui-icon name="refresh" /> 恢复默认</button>
          <button type="button" class="btn btn-sm" title="按历史打卡 / 目标 / 复盘记录补算积分，幂等不会重复发放" @click="rebuildPoints(false)"><ui-icon name="refresh" /> 补算历史积分</button>
          <button type="button" class="btn btn-sm btn-primary" :disabled="!canAddItem" @click="openAddItem" :title="canAddItem ? '添加一个自定义奖励' : '已达上限 ' + shopLimit + ' 个'"><ui-icon name="plus" /> 新增奖励</button>
        </div>
      </header>

      <!-- ========== 余额条 ========== -->
      <div class="rw-balbar">
        <div class="rw-bb-big">
          <span class="rw-k">可兑换积分 · BALANCE</span>
          <b>{{ pointTotals.balance }}<small>分</small></b>
        </div>
        <div class="rw-bb-mid"><span class="rw-k">今日</span><b class="rw-in">+{{ pointTotals.todayEarned }}</b></div>
        <div class="rw-bb-mid"><span class="rw-k">总积分</span><b>{{ pointTotals.earned }}</b></div>
        <div class="rw-bb-mid"><span class="rw-k">已兑换</span><b>{{ pointTotals.spent }}</b></div>
        <div class="rw-bb-next">
          <template v-if="nextReward">
            <span class="rw-k">下一奖励 · NEXT REWARD · 还差 {{ rwNextGap }} 分</span>
            <div class="rw-bn-nm" :title="nextReward.name + ' · ' + nextReward.cost + ' 分'">「<b>{{ nextReward.name }}</b>」{{ nextReward.cost }} 分 · 差最后 {{ rwNextGap }} 分就能换</div>
            <div class="rw-bar" role="progressbar" :aria-valuenow="rwNextPct" aria-valuemin="0" aria-valuemax="100" :aria-label="'离「' + nextReward.name + '」还差 ' + rwNextGap + ' 分'"><i :style="{width: rwNextPct + '%'}"></i></div>
          </template>
          <template v-else>
            <span class="rw-k">下一奖励 · NEXT REWARD</span>
            <div class="rw-bn-nm"><b>{{ shopItems.length ? '已可兑换全部奖励' : '还没有上架奖励' }}</b>{{ shopItems.length ? ' · 没有更贵的奖励了' : ' · 点右上角「新增奖励」上架第一件' }}</div>
          </template>
        </div>
      </div>

      <!-- ========== 分类筛选 + 排序 ========== -->
      <div class="rw-cats">
        <button type="button" class="rw-chip" :class="{on: rwCat==='全部'}" :aria-pressed="rwCat==='全部'" @click="rwCat='全部'">全部<em>{{ shopItems.length }}</em></button>
        <button v-for="c in rwCats" :key="c.name" type="button" class="rw-chip" :class="{on: rwCat===c.name}" :aria-pressed="rwCat===c.name" @click="rwCat=c.name">{{ c.name }}<em>{{ c.n }}</em></button>
        <span v-if="shopRetired.length" class="rw-chip rw-chip-plain rw-retired">已删 {{ shopRetired.length }} 件默认（{{ rwRetiredNames.join('、') }}）· 恢复默认可找回</span>
        <button type="button" class="rw-chip rw-chip-plain rw-sort" @click="rwToggleSort" :title="'切换排序，当前：' + rwSortLabel">{{ rwSortLabel }}</button>
      </div>

      <!-- ========== 新增奖励（编辑态表单，排在网格之前） ========== -->
      <div v-if="isAddingItem" class="rw-editcard">
        <div class="rw-edit-head">
          <span class="rw-edit-title">新增奖励</span>
          <span class="small">图标用 emoji 就行，1 分 ≈ ¥1</span>
        </div>
        <div class="form-row">
          <label>图标</label><input v-model="ef.emoji" class="rw-inp-s" placeholder="🍰">
          <label>名称</label><input v-model="ef.name" class="rw-inp-grow" placeholder="想兑换什么？" @keyup.enter="addShopItem">
        </div>
        <div class="form-row">
          <label>积分</label><input v-model.number="ef.cost" type="number" class="rw-inp-s" placeholder="100">
          <label>分类</label><select v-model="ef.cat" class="rw-inp-m"><option v-for="c in shopCats" :key="c">{{ c }}</option></select>
          <label>说明</label><input v-model="ef.desc" class="rw-inp-grow" placeholder="可选，一句话">
        </div>
        <div class="rw-edit-foot">
          <button type="button" class="btn btn-primary btn-sm" @click="addShopItem"><ui-icon name="plus" /> 添加</button>
          <button type="button" class="btn btn-sm btn-ghost" @click="cancelEdit">取消</button>
        </div>
      </div>
      <div v-if="!canAddItem" class="hint-inline">已达上限 {{ shopLimit }} 个奖励，先删掉一个再添加</div>

      <!-- ========== 货架：4 列商品卡 ========== -->
      <div v-if="rwGrid.length" class="rw-grid4">
        <div v-for="it in rwGrid" :key="it.id" class="rw-card"
             :class="{off: !it.affordable, editing: shopEditingId===it.id}">
          <!-- 浏览态 -->
          <template v-if="shopEditingId!==it.id">
            <button type="button" class="rw-del" title="删除这个奖励" aria-label="删除这个奖励" @click="removeShopItem(it)"><ui-icon name="trash-2" /></button>
            <span class="rw-em" aria-hidden="true">{{ it.emoji || '🎁' }}</span>
            <span class="rw-catTag">{{ it.cat }}</span>
            <div class="rw-nm" :title="it.name">{{ it.name }}</div>
            <div class="rw-ds">{{ it.desc }}</div>
            <div class="rw-ft">
              <span class="rw-price">{{ it.cost }}<small> 分</small></span>
              <button type="button" class="btn btn-sm" :class="it.affordable ? 'btn-primary' : ''" :disabled="!it.affordable" @click="doRedeem(it)">{{ it.affordable ? '立即兑换' : '差 ' + (it.cost - pointTotals.balance) + ' 分' }}</button>
              <button type="button" class="rw-ed" @click="startEditItem(it)"><ui-icon name="pencil" /> 编辑</button>
            </div>
          </template>
          <!-- 编辑态 -->
          <template v-else>
            <div class="rw-edit-head">
              <span class="rw-edit-title">编辑奖励</span>
              <button type="button" class="btn btn-sm btn-ghost" title="删除这个奖励" @click="removeShopItem(it)"><ui-icon name="trash-2" /> 删除</button>
            </div>
            <div class="form-row">
              <label>图标</label><input v-model="ef.emoji" class="rw-inp-s" placeholder="🍰">
              <label>名称</label><input v-model="ef.name" class="rw-inp-grow" @keyup.enter="saveEditItem">
            </div>
            <div class="form-row">
              <label>积分</label><input v-model.number="ef.cost" type="number" class="rw-inp-s">
              <label>分类</label><select v-model="ef.cat" class="rw-inp-m"><option v-for="c in shopCats" :key="c">{{ c }}</option></select>
              <label>说明</label><input v-model="ef.desc" class="rw-inp-grow">
            </div>
            <div class="rw-edit-foot">
              <button type="button" class="btn btn-primary btn-sm" @click="saveEditItem"><ui-icon name="save" /> 保存</button>
              <button type="button" class="btn btn-sm btn-ghost" @click="cancelEdit">取消</button>
            </div>
          </template>
        </div>
      </div>

      <!-- ========== 空态：一件都没有 / 该分类没有 ========== -->
      <div v-else class="card rw-empty">
        <span class="es-emoji es-warm"><ui-icon name="gift" /></span>
        <span class="es-title">{{ shopItems.length ? '「' + rwCat + '」分类下还没有奖励' : '还没有上架任何奖励' }}</span>
        <span class="es-text">{{ shopItems.length ? '换个分类看看，或者把筛选切回全部' : '写下一个想换的奖励，攒够积分就来兑换' }}</span>
        <button v-if="shopItems.length" type="button" class="btn btn-sm es-btn" @click="rwCat='全部'">查看全部奖励</button>
        <button v-else-if="canAddItem" type="button" class="btn btn-primary btn-sm es-btn" @click="openAddItem"><ui-icon name="plus" /> 新增奖励</button>
      </div>

      <!-- ========== 底部：积分流水（含兑换）+ 积分获取规则 ========== -->
      <div class="rw-bottom">
        <div class="rw-panel rw-feedp">
          <div class="rw-ph">
            <div class="rw-pht"><b>积分流水</b><em>FEED · 含兑换</em></div>
            <span class="rw-phr">共 {{ pointLogs.length }} 条 · 最近 {{ feedList.length }} 条</span>
          </div>
          <div v-if="!feedList.length" class="empty-state rw-empty">
            <span class="es-emoji es-warm"><ui-icon name="coins" /></span>
            <span class="es-title">还没有积分记录</span>
            <span class="es-text">去打卡或完成目标，积分会自动记在这里</span>
          </div>
          <div v-for="l in rwFeed" :key="l.id" class="rw-fd">
            <span class="rw-fd-d" :title="l.at ? formatPointTime(l.at) : (l.date || '')">{{ l.at ? formatPointTime(l.at).slice(5, 10) : (l.date ? l.date.slice(5) : '—') }}</span>
            <span class="rw-fd-b" :class="{sp: l.kind==='spend'}">{{ l.kind==='spend' ? '兑换' : '获得' }}</span>
            <span class="rw-fd-n" :title="l.note">{{ l.note }}</span>
            <span class="rw-fd-a" :class="{sp: l.kind==='spend'}">{{ l.kind==='spend' ? '−' : '+' }}{{ l.points }}</span>
            <button v-if="l.kind==='spend' && l.source==='redeem'" type="button" class="rw-fd-u" title="撤销这次兑换，积分退回余额" @click="revokeRedeem(l)">撤销</button>
            <span v-else class="rw-fd-u rw-fd-none" aria-hidden="true">·</span>
          </div>
          <button v-if="feedList.length > 10" type="button" class="rw-fold rw-feedfold" :aria-expanded="rwFeedOpen" @click="rwFeedOpen=!rwFeedOpen">
            <span class="rw-fold-t">{{ rwFeedOpen ? '▴ 收起流水（只看最近 10 条）' : '▾ 展开最近 ' + feedList.length + ' 条流水' }}</span><span class="rw-fold-r">FEED</span>
          </button>
        </div>

        <div class="rw-panel rw-rulesp">
          <div class="rw-ph">
            <div class="rw-pht"><b>积分获取规则</b><em>RULES · {{ pointRules.length }} 条</em></div>
            <span class="rw-phr">只奖不罚</span>
          </div>
          <!-- 收起态：速览 6 条 -->
          <template v-if="!rulesOpen">
            <div v-for="(r,i) in rwRulesBrief" :key="'b'+i" class="rw-rl">
              <span class="rw-rl-ic" aria-hidden="true">{{ r.ic }}</span>
              <span class="rw-rl-nm">{{ r.nm }} <small>{{ r.ds }}</small></span>
              <span class="rw-rl-p">{{ r.p }}</span>
            </div>
            <button type="button" class="rw-fold" :aria-expanded="rulesOpen" @click="rulesOpen=!rulesOpen">
              <span class="rw-fold-t">▾ 展开全部 {{ pointRules.length }} 条（按主题分组）</span><span class="rw-fold-r">RULES</span>
            </button>
          </template>
          <!-- 展开态：20 条按主题分组 -->
          <template v-else>
            <div v-for="g in rwRuleGroups" :key="g.k" class="rw-rgrp">
              <div class="rw-h5">{{ g.t }}<em>{{ g.en }}</em><span class="rw-h5-c">{{ g.items.length }}</span></div>
              <div v-for="(r,i) in g.items" :key="g.k + i" class="rw-rl">
                <span class="rw-rl-ic" aria-hidden="true">{{ r.ico }}</span>
                <span class="rw-rl-nm">{{ r.name }} <small>{{ r.desc }}</small></span>
                <span class="rw-rl-p">{{ r.pts }}</span>
              </div>
            </div>
            <button type="button" class="rw-fold" :aria-expanded="rulesOpen" @click="rulesOpen=!rulesOpen">
              <span class="rw-fold-t">▴ 收起规则</span><span class="rw-fold-r">RULES</span>
            </button>
          </template>
          <div class="rw-note">只奖不罚：加分自动判定、不重复发放；在商城兑换奖励会扣除对应积分。</div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.shop", ["ui.templates"], T.shop);
})();
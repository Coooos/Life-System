/* templates/shop.js — 积分商城
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.shop = `
    <section v-if="page==='shop'">
      <div class="point-stats">
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-gold"><ui-icon name="wallet" /></span>可兑换积分</div>
          <div class="ps-v">{{ pointTotals.balance }} <span class="ps-u">分</span></div>
          <div class="ps-sub">当前可用余额</div>
          <div v-if="nextReward" class="ps-next">距离「{{ nextReward.name }}」还差 {{ nextReward.cost - pointTotals.balance }} 分</div>
          <div v-else class="ps-next ps-next-ok">已可兑换全部奖励</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-sky"><ui-icon name="sparkles" /></span>今日积分</div>
          <div class="ps-v">{{ pointTotals.todayEarned }} <span class="ps-u">分</span></div>
          <div class="ps-sub">今天获得</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-green"><ui-icon name="trophy" /></span>总积分</div>
          <div class="ps-v">{{ pointTotals.earned }} <span class="ps-u">分</span></div>
          <div class="ps-sub">累计获得</div>
        </div>
      </div>

      <div class="seg-tabs" role="tablist" aria-label="积分商城内容">
        <button class="seg-tab" :class="{active: shopTab==='rewards'}" role="tab" :aria-selected="shopTab==='rewards'" @click="shopTab='rewards'">奖励</button>
        <button class="seg-tab" :class="{active: shopTab==='feed'}" role="tab" :aria-selected="shopTab==='feed'" @click="shopTab='feed'">积分流水</button>
      </div>

      <div v-if="shopTab==='rewards'" class="card">
        <div class="card-title">
          <h3><span class="t-ico t-gold"><ui-icon name="gift" /></span>积分商城</h3>
          <div class="shop-tools">
            <span class="small">1 分 ≈ ¥1 · 余额 {{ pointTotals.balance }}</span>
            <span class="shop-count" :class="{full: !canAddItem}">{{ shopItems.length }} / {{ shopLimit }}</span>
            <button class="btn btn-sm" :disabled="!canAddItem" @click="openAddItem"
                    :title="canAddItem ? '添加一个自定义奖励' : '已达上限 ' + shopLimit + ' 个'"><ui-icon name="plus" /> 新增奖励</button>
            <button v-if="shopRetired.length" class="btn btn-sm btn-ghost" title="把删掉的默认奖励补回来（自定义奖励保留）" @click="restoreDefaultItems">↺ 恢复默认</button>
            <button class="btn btn-sm btn-ghost" title="按历史打卡 / 目标 / 复盘记录补算积分，幂等不会重复发放" @click="rebuildPoints(false)">↻ 补算历史积分</button>
          </div>
        </div>

        <!-- 新增奖励：与编辑态共用一张卡的样式，排在网格最前 -->
        <div v-if="isAddingItem" class="goods-grid" style="margin-bottom:14px">
          <div class="goods editing goods-wide">
            <div class="goods-edit-head">
              <span class="goods-edit-title">新增奖励</span>
              <span class="small">图标用 emoji 就行，1 分 ≈ ¥1</span>
            </div>
            <div class="form-row">
              <label>图标</label><input v-model="ef.emoji" placeholder="🍰" style="width:76px">
              <label>名称</label><input v-model="ef.name" placeholder="想兑换什么？" style="flex:1;min-width:160px" @keyup.enter="addShopItem">
            </div>
            <div class="form-row">
              <label>积分</label><input v-model.number="ef.cost" type="number" placeholder="100" style="width:90px">
              <label>分类</label>
              <select v-model="ef.cat" style="width:104px"><option v-for="c in shopCats" :key="c">{{ c }}</option></select>
              <label>说明</label><input v-model="ef.desc" placeholder="可选，一句话" style="flex:1;min-width:160px">
            </div>
            <div class="goods-foot">
              <button class="btn btn-primary btn-sm" @click="addShopItem"><ui-icon name="plus" /> 添加</button>
              <button class="btn btn-sm btn-ghost" @click="cancelEdit">取消</button>
            </div>
          </div>
        </div>
        <div v-if="!canAddItem" class="hint-inline">已达上限 {{ shopLimit }} 个奖励，先删掉一个再添加</div>

        <div class="goods-grid">
          <div v-for="it in shopGrid" :key="it.id" class="goods"
               :class="{off: !it.affordable, editing: editingId===it.id, 'goods-wide': editingId===it.id}">
            <!-- 浏览态 -->
            <template v-if="editingId!==it.id">
              <button class="goods-del" title="删除这个奖励" @click="removeShopItem(it)"><ui-icon name="trash-2" /></button>
              <div class="goods-emoji">{{ it.emoji || '🎁' }}</div>
              <div class="goods-top">
                <span class="goods-cost">{{ it.cost }} 分</span>
                <span class="goods-cat">{{ it.cat }}</span>
              </div>
              <div class="goods-name">{{ it.name }}</div>
              <div class="goods-desc">{{ it.desc }}</div>
              <div class="goods-foot">
                <button class="btn btn-primary btn-sm" :disabled="!it.affordable" @click="doRedeem(it)">
                  {{ it.affordable ? '立即兑换' : '积分不足' }}
                </button>
                <button class="btn btn-sm btn-ghost" @click="startEditItem(it)"><ui-icon name="pencil" /> 编辑</button>
              </div>
            </template>
            <!-- 编辑态 -->
            <template v-else>
              <div class="goods-edit-head">
                <span class="goods-edit-title">编辑奖励</span>
                <button class="btn btn-sm btn-ghost btn-x" title="删除这个奖励" @click="removeShopItem(it)"><ui-icon name="trash-2" /> 删除</button>
              </div>
              <div class="form-row">
                <label>图标</label><input v-model="ef.emoji" placeholder="🍰" style="width:76px">
                <label>名称</label><input v-model="ef.name" style="flex:1;min-width:160px" @keyup.enter="saveEditItem">
              </div>
              <div class="form-row">
                <label>积分</label><input v-model.number="ef.cost" type="number" style="width:90px">
                <label>分类</label>
                <select v-model="ef.cat" style="width:104px"><option v-for="c in shopCats" :key="c">{{ c }}</option></select>
                <label>说明</label><input v-model="ef.desc" style="flex:1;min-width:160px">
              </div>
              <div class="goods-foot">
                <button class="btn btn-primary btn-sm" @click="saveEditItem"><ui-icon name="save" /> 保存</button>
                <button class="btn btn-sm btn-ghost" @click="cancelEdit">取消</button>
              </div>
            </template>
          </div>
        </div>
      </div>

      <div v-if="shopTab==='feed'" class="card">
        <div class="card-title"><h3><span class="t-ico t-sky"><ui-icon name="book" /></span>积分流水（含兑换）</h3><span class="small">最近 {{ feedList.length }} 条 · 兑换可撤销</span></div>
        <div v-if="!feedList.length" class="empty-state">
          <span class="es-emoji es-warm"><ui-icon name="coins" /></span>
          <span class="es-title">还没有积分记录</span>
          <span class="es-text">去打卡或完成目标，积分会自动记在这里</span>
        </div>
        <div v-for="l in feedList" :key="l.id" class="tx-row">
          <span class="tx-date point-time" :title="l.date">{{ l.at ? formatPointTime(l.at) : l.date }}</span>
          <span class="badge" :class="l.kind==='spend'?'badge-undone':'badge-done'">{{ l.kind==='spend'?'兑换':'获得' }}</span>
          <span class="grow">{{ l.note }}</span>
          <span class="tx-amt" :class="l.kind==='spend'?'out':'in'">{{ l.kind==='spend'?'-':'+' }}{{ l.points }}</span>
          <button v-if="l.kind==='spend' && l.source==='redeem'" class="btn btn-xs btn-ghost" @click="revokeRedeem(l)">撤销</button>
        </div>
      </div>

      <!-- 积分获取规则：默认收起，点击整行展开 -->
      <div class="card rules-card">
        <button class="rules-head" @click="rulesOpen=!rulesOpen" :aria-expanded="rulesOpen">
          <span class="rh-left"><span class="t-ico t-amber"><ui-icon name="scroll-text" /></span><b>积分获取规则</b></span>
          <span class="rules-toggle">{{ rulesOpen ? '收起 ▴' : '点击展开 ▾' }}</span>
        </button>
        <div v-show="rulesOpen" class="rules-body">
          <div v-for="(r,i) in pointRules" :key="i" class="rule-row">
            <span class="rule-ico">{{ r.ico }}</span>
            <span class="rule-name">{{ r.name }}</span>
            <span class="rule-desc">{{ r.desc }}</span>
            <span class="rule-pts">{{ r.pts }}</span>
          </div>
          <div class="rules-note">只奖不罚：加分自动判定、不重复发放；在商城兑换奖励会扣除对应积分。</div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.shop", ["ui.templates"], T.shop);
})();

/* templates/wealth-panel.js — 理财面板模板（根节点 .wd-page 作为样式作用域）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  /* 理财面板模板（结构对齐主壳卡片设计系统，根节点 .wd-page 作为样式作用域） */
  T.wealthPanel = `
<div class="wd-page">
  <header class="wd-desk-head">
    <div class="wd-desk-head-l">
      <div class="wd-desk-kicker">TRADING DESK · 行情 {{ wdDataTimeText }}<span class="wd-desk-kicker-sep">·</span><span :class="{ 'wd-desk-kicker-warn': staleCount > 0 }">{{ staleCount }} 项数据待更新</span></div>
      <h1 class="wd-desk-title">理财<span class="wd-desk-cursor">_</span></h1>
      <p class="wd-desk-sub">总资产 <b>¥{{ fmt(totalAssets) }}</b><span class="wd-desk-sub-sep">·</span>现金 <b>{{ wdCash === null ? '—' : '¥' + fmt(wdCash) }}</b> 随时可用<span class="wd-desk-sub-sep">·</span>环境 <b>{{ envLabel }}</b></p>
    </div>
    <div class="wd-desk-head-r">
      <nav class="tabs wd-desk-tabs" aria-label="理财页签">
        <button v-for="t in tabs" :key="t.key" :class="['tab-btn',{active: tab===t.key}]" @click="tab=t.key">{{ t.name }}</button>
      </nav>
      <div class="wd-desk-env" role="group" aria-label="市场环境分段">
        <button v-for="e in envs" :key="e.key" type="button"
                :class="['wd-desk-env-btn', { active: settings.env === e.key }]"
                @click="wdSetEnv(e.key)" :title="e.label">{{ wdEnvShort(e.key) }}</button>
      </div>
    </div>
  </header>

  <div v-if="msg || err" class="wd-msg" :class="err ? 'wd-msg-error' : 'wd-msg-ok'" :role="err ? 'alert' : 'status'" aria-live="polite">
    <span class="wd-msg-icon">{{ err ? '!' : '✓' }}</span>
    <span>{{ err || msg }}</span>
    <button class="wd-msg-close" type="button" aria-label="关闭提示" @click="msg=null; err=null">×</button>
  </div>

  <div v-if="staleCount > 0" class="wd-desk-stale" role="status">
    <span class="wd-desk-stale-ico" aria-hidden="true"><ui-icon name="bell" /></span>
    <span>{{ staleCount }} 项行情 / 估值数据待更新：档位与建议仅供参考，历史台账仍可查看和记录。</span>
  </div>

  <main class="content">
    <!-- 仪表盘：交易三栏 4 / 5 / 3 + 底部台账通栏（方案 B · 2026-12-22） -->
    <section v-if="tab==='dash'" class="wd-desk-grid">
      <div class="wd-desk-insight c12" :class="'is-' + wealthInsight.tone" role="status">
        <span class="wd-desk-insight-mark">{{ wealthInsight.tone === 'danger' ? '!' : wealthInsight.tone === 'warning' ? '△' : wealthInsight.tone === 'positive' ? '✓' : 'i' }}</span>
        <div><b>{{ wealthInsight.title }}</b><span>{{ wealthInsight.text }}</span></div>
      </div>

      <!-- 左 4 列：持仓 HOLDINGS -->
      <div class="wd-desk-card wd-desk-hold c4">
        <div class="wd-desk-card-h">
          <div class="wd-desk-card-t"><b>持仓</b><em>HOLDINGS</em></div>
          <span class="wd-desk-card-r">¥{{ fmt(totalAssets) }}</span>
        </div>
        <div class="wd-desk-holds">
          <div class="wd-desk-hold-row" v-for="p in positionRows" :key="p.id">
            <div class="wd-desk-hold-nm">
              {{ p.name }}
              <small>{{ p.book === 'long' ? '长期仓' : '交易仓' }}<template v-if="p.gainPct !== null"> · 收益 <span :class="pctClass(p.gainPct)">{{ p.gainPct > 0 ? '+' : '' }}{{ p.gainPct }}%</span></template></small>
            </div>
            <div class="wd-desk-hold-bar"><i :class="p.book === 'long' ? 'is-long' : 'is-trade'" :style="{ width: Math.min(100, p.pct || 0) + '%' }"></i></div>
            <div class="wd-desk-hold-amt">¥{{ fmt(p.amount) }}</div>
            <div class="wd-desk-hold-pc">{{ p.pct === null ? '—' : p.pct + '%' }}</div>
          </div>
          <div class="wd-desk-hold-row is-cash">
            <div class="wd-desk-hold-nm">现金 / 货基<small>子弹</small></div>
            <div class="wd-desk-hold-bar"><i class="is-cash" :style="{ width: (wdCashPct || 0) + '%' }"></i></div>
            <div class="wd-desk-hold-amt">{{ wdCash === null ? '—' : '¥' + fmt(wdCash) }}</div>
            <div class="wd-desk-hold-pc">{{ wdCashPct === null ? '—' : wdCashPct + '%' }}</div>
          </div>
        </div>
        <div class="wd-desk-hold-sum">
          <span>长期仓 <b>{{ longPct }}%</b></span>
          <span>交易仓 <b>{{ tradePct }}%</b></span>
          <span v-if="wdMonthPct !== null">本月 <b :class="pctClass(wdMonthPct)">{{ wdMonthPct > 0 ? '+' : '' }}{{ wdMonthPct }}%</b></span>
        </div>
        <details class="wd-desk-manage">
          <summary>管理持仓 / 明细<em v-if="violations.length" class="wd-desk-manage-warn">{{ violations.length }} 项风控提示</em></summary>
          <div class="wd-desk-manage-body">
            <div class="wd-desk-violations" v-if="violations.length">
              <div class="wd-desk-violation" v-for="(v, i) in violations" :key="i"><ui-icon name="triangle-alert" /> {{ v }}</div>
            </div>
            <div class="ratio-bar">
              <div class="ratio-long" :style="{width: longPct+'%'}"></div>
            </div>
            <div class="ratio-legend">
              <span>长期仓 ¥{{ fmt(longTotal) }}（{{ longPct }}%）</span>
              <span>交易仓 ¥{{ fmt(tradeTotal) }}（{{ tradePct }}%）</span>
              <span class="pos-env">环境上限（{{ envLabel }}）{{ envCapPct }}% → ¥{{ fmt(envCapAmount) }}<em v-if="!settings.tradeFunds" class="pos-cap">（按持仓估算，设置页填可用资金后更准）</em></span>
            </div>
            <div v-if="targetRows" class="target-cap">
              <div class="target-head">目标总仓位 ¥{{ fmt(settings.targetCapital) }}<em v-if="targetTotalPct !== null" :class="targetTotalPct > 0 ? 'over-tag' : 'pos-cap'">实际 {{ targetTotalPct > 0 ? '超' : '欠' }} {{ Math.abs(targetTotalPct) }}%（{{ fmt(totalAssets) }}）</em></div>
              <div class="target-row" v-for="r in targetRows" :key="r.label">
                <span>{{ r.label }}</span>
                <span class="pos-cap">目标 ¥{{ fmt(r.target) }}</span>
                <span :class="r.over ? 'over-tag' : 'pos-cap'">实际 ¥{{ fmt(r.actual) }}（{{ r.diffPct === null ? '—' : (r.diffPct > 0 ? '超 ' : '欠 ') + Math.abs(r.diffPct) + '%' }}）</span>
              </div>
              <div class="src">目标按「纳指 50% / 创业板+红利 50%」拆（中美各半）；实际投入可超可低，超了标红提示，欠了就继续投。目标金额在「设置 → 参数 → 目标总仓位」修改。</div>
            </div>
            <div v-if="positionRows.length" class="pos-tbl-wrap">
              <table class="tbl pos-tbl">
                <thead><tr><th>标的</th><th>份额</th><th>成本</th><th>金额</th><th>占比</th><th>收益</th><th></th></tr></thead>
                <tbody>
                  <tr v-for="p in positionRows" :key="p.id">
                    <td>{{ p.name }}<em v-if="p.book==='long'" class="code">长期</em><em v-else class="code">波段</em></td>
                    <td v-if="p.shares">{{ p.shares }}</td><td v-else class="muted">—</td>
                    <td><input class="cost-in" v-model.number="p.cost" @change="saveCost(p)" placeholder="填成本"></td>
                    <td>¥{{ fmt(p.amount) }}</td>
                    <td><b>{{ p.pct === null ? '—' : p.pct + '%' }}</b></td>
                    <td v-if="p.gain !== null"><span :class="pctClass(p.gain)">{{ p.gain > 0 ? '+' : '' }}{{ fmt(p.gain) }}（{{ p.gainPct > 0 ? '+' : '' }}{{ p.gainPct }}%）</span></td>
                    <td v-else class="muted">—</td>
                    <td><span v-if="p.over1w" class="over-tag"><ui-icon name="triangle-alert" /> 超1w</span><button class="btn-del" @click="delPosition(p.id)">删</button></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else class="muted">还没有持仓，用下面表单添加。</div>
            <form class="pos-add" @submit.prevent="addPosition">
              <select v-model="posForm.name">
                <option v-for="t in targetOptions" :key="t" :value="t">{{ t }}</option>
              </select>
              <input v-model.number="posForm.manualAmount" type="number" step="any" placeholder="当前金额¥" required>
              <input v-model.number="posForm.costAmount" type="number" step="any" placeholder="成本¥(可选)">
              <button class="btn btn-sm" type="submit">＋ 添加持仓</button>
            </form>
            <div class="src">占比 = 持仓市值 ÷ 总资产。持仓按三标的记录：纳指=长期定投，创业板/红利=波段；具体基金名称不评价、不要求。仓位允许超配：超环境上限或单板块超 1w 会标红提示，超配需在复盘说明原因。出处：基金交易手册.md 仓位纪律</div>
          </div>
        </details>
      </div>

      <!-- 中 5 列：三标的信号 SIGNALS -->
      <div class="wd-desk-card wd-desk-signals c5">
        <div class="wd-desk-card-h">
          <div class="wd-desk-card-t"><b>三标的信号</b><em>SIGNALS</em></div>
          <span class="wd-desk-card-r">固定顺序 · 纳指 / 红利 / 创业板</span>
        </div>
        <div class="wd-desk-signal-list">
          <article class="wd-desk-signal" v-for="s in wdSignalCards" :key="s.key">
            <div class="wd-desk-signal-h">
              <b>{{ s.name }}</b>
              <span class="wd-desk-chips">
                <span class="wd-desk-chip" :class="'chip-' + s.chipKind">{{ s.chipText }}</span>
                <span class="wd-desk-chip chip-cyan" v-if="s.key === 'nasdaq'">定投 · 不受绿灯限制</span>
                <span class="wd-desk-chip chip-warn" v-if="s.stale">数据待更新</span>
              </span>
            </div>
            <div class="wd-desk-kv"><span>{{ s.metricLeft }}</span><b :class="s.metricKind">{{ s.metricRight }}</b></div>
            <div class="wd-desk-kv"><span>动作</span><b :class="'is-' + s.actionKind">{{ s.actionValue }}</b></div>
            <details v-if="s.log && s.log.length" class="log wd-desk-log">
              <summary>修正过程</summary>
              <ol><li v-for="(l, i) in s.log" :key="i">{{ l }}</li></ol>
            </details>
            <button v-if="s.needData" type="button" class="btn btn-sm wd-desk-fill" @click="tab='settings'">去补全估值数据</button>
          </article>
        </div>
      </div>

      <!-- 右 3 列：六维绿灯 SIX -->
      <div class="wd-desk-card wd-desk-six c3">
        <div class="wd-desk-card-h">
          <div class="wd-desk-card-t"><b>六维绿灯</b><em>SIX</em></div>
          <span class="wd-desk-card-r"><b>{{ wdGreenCount }}</b> / 6</span>
        </div>
        <div class="wd-desk-six-top">
          <div class="wd-desk-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle class="wd-desk-ring-track" cx="60" cy="60" r="46"></circle>
              <circle class="wd-desk-ring-val" cx="60" cy="60" r="46" :stroke-dasharray="wdRingDash"></circle>
            </svg>
            <div class="wd-desk-ring-mid"><b>{{ wdGreenCount }}<span>/6</span></b><span>绿灯</span></div>
          </div>
          <div class="wd-desk-six-gap">
            <template v-if="wdGreenGap">差「{{ wdGreenGap.name }}」一灯<br><b :class="wdGreenGap.kind === 'warn' ? 'is-warn' : 'is-muted'">{{ wdGreenGap.detail }}</b></template>
            <template v-else><b class="is-ok">六灯全亮</b><br>可按规则操作</template>
          </div>
        </div>
        <div class="wd-desk-six-rows">
          <div class="wd-desk-six-row" v-for="r in wdGreenRows" :key="r.key">
            <span class="wd-desk-six-dot" :class="r.on ? 'is-on' : 'is-off'">{{ r.on ? '●' : '○' }}</span>
            <span class="wd-desk-six-name">{{ r.name }}</span>
            <b :class="r.on ? 'is-ok' : 'is-warn'">{{ r.detail }}</b>
          </div>
        </div>
        <div class="wd-desk-callout">全亮才可买红利 / 创业板；纳指 100 定投不受限。</div>
        <button type="button" class="btn btn-sm wd-desk-six-link" @click="tab='records'">去评分台账点灯 / 核对 →</button>
      </div>

      <!-- 底部通栏：最近台账 LEDGER -->
      <div class="wd-desk-card wd-desk-ledger c12">
        <div class="wd-desk-card-h">
          <div class="wd-desk-card-t"><b>最近台账</b><em>LEDGER</em></div>
          <button type="button" class="wd-desk-more" @click="tab='records'">查看全部 {{ trades.length }} 条 →</button>
        </div>
        <div class="wd-desk-ledger-wrap">
          <table class="tbl wd-desk-tbl" v-if="wdRecentTrades.length">
            <thead><tr><th>日期</th><th>动作</th><th>标的</th><th class="r">金额</th><th class="r">档位</th><th>备注</th><th class="r">查看</th></tr></thead>
            <tbody>
              <tr v-for="t in wdRecentTrades" :key="t.id">
                <td class="wd-desk-date">{{ wdShortDate(t.date) }}</td>
                <td><span class="wd-desk-chip" :class="'chip-' + wdTradeOpKind(t.op)">{{ t.op }}</span></td>
                <td class="wd-desk-name"><b>{{ t.name }}</b></td>
                <td class="r wd-desk-amt">¥{{ fmt(t.amount) }}</td>
                <td class="r"><span class="wd-desk-chip chip-plain" v-if="wdTradeTier(t)">{{ wdTradeTier(t) }}</span><span class="muted" v-else>—</span></td>
                <td class="wd-desk-note">{{ t.note || '—' }}</td>
                <td class="r"><button type="button" class="wd-desk-view" title="在评分台账中查看" @click="tab='records'">›</button></td>
              </tr>
            </tbody>
          </table>
          <div class="wd-desk-empty" v-else>暂无台账记录。<button type="button" class="btn btn-sm" @click="tab='records'">去记第一笔</button></div>
        </div>
      </div>
    </section>

    <!-- 评分台账（三标的判断 + 交易台账） -->
    <section v-if="tab==='records'" class="records">
      <div class="card">
        <div class="card-head"><h3>三标的买入判断</h3><span class="badge" :class="greenAll?'badge-ok':'badge-warn'">{{ greenAll?'绿灯全亮':'绿灯未全亮' }}</span></div>
        <div class="card-body">
          <table class="tbl judge-tbl">
            <thead><tr><th>标的</th><th>锚定信号</th><th>档位 / 结论</th></tr></thead>
            <tbody>
              <tr v-for="j in judgeRows" :key="j.key">
                <td class="judge-name">{{ j.name }}</td>
                <td class="judge-signal">{{ j.signal }}</td>
                <td class="judge-cell">
                  <span class="badge" :class="badgeClass(j.tierType)">{{ j.tier }}</span>
                  <span class="judge-concl" :class="'advice-'+j.conclType">{{ j.concl }}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <div class="gl-row">
            <span class="gl-chip" v-for="g in greenList" :key="g.key" :title="g.hint">
              <span class="gl-dot" :class="{on:g.on}" @click="g.on=!g.on"
                    role="checkbox" tabindex="0" :aria-checked="g.on ? 'true' : 'false'"
                    @keydown.enter.space.prevent="g.on=!g.on"></span>
              {{ g.name }}
            </span>
            <span class="gl-state" :class="staleCount > 0 ? 'drip-miss' : (greenAll ? 'drip-ok' : 'drip-miss')">
              <ui-icon v-if="staleCount > 0" name="triangle-alert" />
              <ui-icon v-else-if="greenAll" name="circle-check" />
              <ui-icon v-else name="moon" />
              {{ staleCount > 0 ? '数据不足' : (greenAll ? '全亮 · 可操作' : '未全亮 · 不操作') }}
            </span>
          </div>
          <div class="src">六维绿灯是操作前提：全亮才可买红利/创业板，任意一个不亮 = 不操作（点灯可手动切换）。纳指为长期定投，绿灯不拦截，按每日额度执行。出处：基金交易手册.md 每日绿灯原则</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>交易台账</h3><span class="badge badge-wait">{{ trades.length }} 笔</span></div>
        <div class="card-body">
          <div class="drip-bar" v-if="dripOn">
            <span><ui-icon name="calendar-days" /> 定投计划：{{ settings.dripPlan.target }} 每日 ¥{{ fmt(settings.dripPlan.daily) }}</span>
            <span :class="dripToday ? 'drip-ok' : 'drip-miss'">{{ dripToday ? '✓ 今日已自动记录' : '今日未记录（打开页面自动记）' }}</span>
          </div>
          <div class="drip-bar muted" v-else>定投计划未启用，去「设置 → 定投计划」设定后每天自动记一笔。</div>
          <form class="trade-form" @submit.prevent="addTrade">
            <input v-model.trim="tf.date" type="date" required>
            <select v-model="tf.op"><option>买入</option><option>加仓</option><option>减仓</option><option>卖出</option><option>清仓</option><option>定投</option></select>
            <select v-model="tf.name" required><option v-for="t in targetOptions" :key="t" :value="t">{{ t }}</option></select>
            <input v-model.number="tf.amount" type="number" step="any" placeholder="金额" required>
            <input v-model.trim="tf.note" placeholder="备注(可选)">
            <button class="btn" type="submit">记一笔</button>
          </form>
          <div class="cooldown-warn warning" v-if="cooldownHit"><ui-icon name="triangle-alert" /> {{ cooldownHit }}</div>
          <table class="tbl">
            <thead><tr><th>日期</th><th>操作</th><th>标的</th><th>金额</th><th>备注</th><th></th></tr></thead>
            <tbody>
              <tr v-for="t in visibleTrades" :key="t.id">
                <td>{{ t.date }}</td><td>{{ t.op }}</td><td>{{ t.name }}</td><td>{{ fmt(t.amount) }}</td>
                <td class="muted">{{ t.note || '—' }}</td>
                <td><button class="btn-del" @click="delTrade(t.id)">删</button></td>
              </tr>
            </tbody>
          </table>
          <div class="src">只记三标的（红利低波 / 创业板指 / 纳指100），具体基金名称不评价、不要求。</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>统计</h3></div>
        <div class="card-body stats">
          <div class="stat"><b>{{ stats.count }}</b><span>记录笔数</span></div>
          <div class="stat"><b>{{ stats.sellCount }}</b><span>卖出笔数</span></div>
          <div class="stat"><b>{{ stats.discipline }}%</b><span>按系统比例</span></div>
          <div class="stat"><b>{{ stats.mistakes }}</b><span>纪律/认知错</span></div>
        </div>
      </div>

      <div class="card" v-if="scores.length">
        <div class="card-head"><h3>历史评分</h3></div>
        <div class="card-body">
          <table class="tbl">
            <thead><tr><th>日期</th><th>基金</th><th>类型</th><th>分数</th><th>等级</th><th>建议</th></tr></thead>
            <tbody>
              <tr v-for="(s, si) in (scores || []).slice().reverse()" :key="s.id || si">
                <td>{{ s.date }}</td><td>{{ (s.form || {}).name }}</td><td>{{ s.mode==='sell'?'卖出':'买入' }}</td>
                <td><b>{{ s.total }}</b></td><td>{{ s.grade }}</td><td>{{ s.advice }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 设置 -->
    <section v-if="tab==='settings'" class="settings">
      <div class="card">
        <div class="card-head"><h3>参数</h3></div>
        <div class="card-body">
          <div class="sf-row">
            <label>纳指月基础金额 B<input v-model.number="settings.baseB" type="number" step="any"></label>
            <label>创业板月基础金额 C<input v-model.number="settings.chinextBaseB" type="number" step="any"></label>
            <label>红利ETF代码<input v-model.trim="settings.dividendETF"></label>
            <label>红利滚动仓总额¥<input v-model.number="settings.dividendRoll" type="number" step="any"></label>
            <label>交易仓可用资金¥<input v-model.number="settings.tradeFunds" type="number" step="any" placeholder="含持仓+现金"></label>
            <label>目标总仓位¥<input v-model.number="settings.targetCapital" type="number" step="any" placeholder="如 40000"></label>
          </div>
          <p class="src">红利滚动仓 = 总资产 × 25% 满仓上限 × 50% 滚动仓比例（可手动填）。交易仓可用资金是四象限仓位上限的判断基数（🟢≤80% 指占可用资金比例）；未填时按持仓口径估算并在仓位页提示。B/C 分别是纳指/创业板月度定投基数，档位系数乘它得出建议金额。目标总仓位：填了之后仪表盘按「纳指 50% / 创业板+红利 50%」自动拆目标额度，实际投入可超可低，卡上会显示超/欠多少。</p>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>定投计划</h3><span class="badge" :class="dripOn?'badge-ok':'badge-wait'">{{ dripOn?'运行中':'未启用' }}</span></div>
        <div class="card-body">
          <div class="sf-row">
            <label>启用自动定投<select v-model="settings.dripPlan.enabled"><option :value="false">停用</option><option :value="true">启用</option></select></label>
            <label>定投标的
              <select v-model="settings.dripPlan.target"><option v-for="t in targetOptions" :key="t" :value="t">{{ t }}</option></select>
            </label>
            <label>每日定投额度¥<input v-model.number="settings.dripPlan.daily" type="number" step="any" placeholder="如 100"></label>
          </div>
          <p class="src">启用后每天打开理财页自动在台账记一笔「定投」流水（金额=每日额度，同日同标的不会重复记）；额度可随时改，改后第二天按新额记。想暂停就把启用切回「停用」，已记记录全部保留。</p>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>手动行情数据（月更 / 降级模式）</h3></div>
        <div class="card-body">
          <div class="sf-row">
            <label>红利ETF价格<input v-model.number="manual.dividendPrice" type="number" step="any"></label>
            <label>250日均线<input v-model.number="manual.dividendMa250" type="number" step="any"></label>
            <label>纳指 NTM P/E<input v-model.number="manual.peNtm" type="number" step="any"></label>
            <label>10年均值 P/E<input v-model.number="manual.pe10y" type="number" step="any"></label>
          </div>
          <div class="sf-row">
            <label>美债10Y %<input v-model.number="manual.treasury" type="number" step="any"></label>
            <label>纳指回撤 %（负数）<input v-model.number="manual.drawdown" type="number" step="any"></label>
            <label>P/E数据日期<input v-model.trim="manual.peUpdated" type="date"></label>
          </div>
          <div class="sf-row">
            <label>创业板指 PE-TTM<input v-model.number="manual.chinextPeNtm" type="number" step="any"></label>
            <label>创业板 PE数据日期<input v-model.trim="manual.chinextPeUpdated" type="date"></label>
          </div>
          <p class="src">手填值优先于 data.js 自动数据。NTM P/E 每月更新一次（Nasdaq Global Index Snapshot）；FRED 美债抓取失败时在此手填（百分数，如 4.45）。创业板指 PE-TTM 无免费接口（东财/腾讯字段不可靠），从华夏基金/同花顺抄当前值（当前 27.10，2026-11-03）每看盘时更新一次。</p>
          <p class="src" style="margin-top:8px">持仓净值自动刷新：持仓明细里给基金填上 6 位代码（如 512890），在「设置 → 数据管理」导出配置为 <code>wd-export.json</code> 放入程序目录，运行 启动生活系统.bat 即自动抓净值算市值。</p>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>数据管理</h3></div>
        <div class="card-body">
          <div class="btn-row">
            <button class="btn" @click="exportJSON">导出备份 JSON</button>
            <label class="btn btn-file">导入备份<input type="file" accept=".json" @change="importJSON"></label>
            <button class="btn" @click="exportPosConfig">导出持仓配置（供抓净值）</button>
            <button class="btn" v-if="!seedLoaded" @click="loadSeed">导入 2026-08-21 持仓快照</button>
            <button class="btn btn-sm" v-else @click="resetSeed" title="清空当前持仓/流水，重新载入 2026-08-21 快照">重置到 8-21 快照</button>
            <span class="muted" v-if="seedLoaded">快照已导入（{{ seedDate }}）</span>
          </div>
          <div class="src">数据存在浏览器 localStorage，换浏览器/清缓存前请先导出。</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>当前生效规则</h3></div>
        <div class="card-body">
          <details v-for="(grp, gk) in rulesView" :key="gk" class="log">
            <summary>{{ gk }}</summary>
            <div class="rule-line" v-for="(v, k) in grp" :key="k"><code>{{ k }} = {{ JSON.stringify(v.value) }}</code><span>{{ v.src }}</span></div>
          </details>
        </div>
      </div>
    </section>

    <div v-if="confirmDialog" class="confirm-overlay" @click.self="resolveConfirm(false)">
      <div class="confirm-modal" role="dialog" aria-modal="true" :aria-label="confirmDialog.title">
        <div class="confirm-head">
          <h3>{{ confirmDialog.title }}</h3>
          <button class="confirm-close" aria-label="取消" @click="resolveConfirm(false)">✕</button>
        </div>
        <p class="confirm-message">{{ confirmDialog.message }}</p>
        <div class="confirm-actions">
          <button class="btn btn-ghost" autofocus @click="resolveConfirm(false)">{{ confirmDialog.cancelText }}</button>
          <button class="btn" :class="confirmDialog.danger ? 'btn-danger' : ''" @click="resolveConfirm(true)">{{ confirmDialog.confirmText }}</button>
        </div>
      </div>
    </div>
  </main>
</div>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.wealthPanel", ["ui.templates"], T.wealthPanel);
})();

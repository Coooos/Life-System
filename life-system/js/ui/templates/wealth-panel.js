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
  <header class="topbar">
    <div class="topbar-left">
      <span class="topbar-sub" v-if="dataTime">行情 {{ dataTime }}</span>
      <span class="badge badge-warn" v-if="staleCount > 0" title="行情数据需要更新">🔔 {{ staleCount }} 项数据待更新</span>
    </div>
    <div class="topbar-right">
      <span class="total-assets" v-if="totalAssets > 0">总资产 <span class="wd-asset-num">¥{{ fmt(totalAssets) }}</span></span>
      <div class="env-switch">
        <button v-for="e in envs" :key="e.key" :class="['env-btn', 'env-'+e.key, {active: settings.env===e.key}]"
                @click="settings.env=e.key" :title="e.label">{{ e.icon }}</button>
      </div>
    </div>
  </header>

  <div v-if="msg || err" class="wd-msg" :class="err ? 'wd-msg-error' : 'wd-msg-ok'" :role="err ? 'alert' : 'status'" aria-live="polite">
    <span class="wd-msg-icon">{{ err ? '!' : '✓' }}</span>
    <span>{{ err || msg }}</span>
    <button class="wd-msg-close" type="button" aria-label="关闭提示" @click="msg=null; err=null">×</button>
  </div>

  <nav class="tabs">
    <button v-for="t in tabs" :key="t.key" :class="['tab-btn',{active: tab===t.key}]" @click="tab=t.key">
      {{ t.name }}
    </button>
  </nav>

  <main class="content">
    <!-- 仪表盘 -->
    <section v-if="tab==='dash'" class="dash-grid">
      <div class="action-banner" :class="'action-' + wealthInsight.tone" role="status">
        <span class="action-mark">{{ wealthInsight.tone === 'danger' ? '!' : wealthInsight.tone === 'warning' ? '△' : wealthInsight.tone === 'positive' ? '✓' : 'i' }}</span>
        <div><b>{{ wealthInsight.title }}</b><span>{{ wealthInsight.text }}</span></div>
      </div>

      <!-- 总仓位 -->
      <div class="card pos-card">
        <div class="card-head">
          <h3>总仓位 <span class="stale-tag" v-if="stale.positions">持仓待更新</span></h3>
          <span class="badge" :class="overTotal ? 'badge-danger' : 'badge-ok'">¥{{ fmt(totalAssets) }}<em v-if="totalCapPct !== null" class="pos-cap">（上限 {{ totalCapPct }}%）</em></span>
        </div>
        <div class="card-body">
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
                  <td><span v-if="p.over1w" class="over-tag">🔴 超1w</span><button class="btn-del" @click="delPosition(p.id)">删</button></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="muted">还没有持仓，用下面表单添加。</div>
          <form class="pos-add" @submit.prevent="addPosition">
            <select v-model="posForm.name">
              <option v-for="t in targetOptions" :value="t">{{ t }}</option>
            </select>
            <input v-model.number="posForm.manualAmount" type="number" step="any" placeholder="当前金额¥" required>
            <input v-model.number="posForm.costAmount" type="number" step="any" placeholder="成本¥(可选)">
            <button class="btn btn-sm" type="submit">＋ 添加持仓</button>
          </form>
          <div class="src">占比 = 持仓市值 ÷ 总资产。持仓按三标的记录：纳指=长期定投，创业板/红利=波段；具体基金名称不评价、不要求。仓位允许超配：超环境上限或单板块超 1w 会标红提示，超配需在复盘说明原因。出处：基金交易手册.md 仓位纪律</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>红利低波 · 年线档位 <span class="stale-tag" v-if="stale.dividend">数据待更新</span></h3>
          <span class="badge" :class="badgeClass(dividend.tierType)">{{ dividend.tier || '待数据' }}</span>
        </div>
        <div class="card-body" v-if="dividend.hasData">
          <div class="kv"><span>当前价格</span><b>{{ dividend.price }}</b></div>
          <div class="kv"><span>250日均线</span><b>{{ dividend.ma250 }}</b></div>
          <div class="kv"><span>距年线偏离</span><b :class="pctClass(dividend.deviation)">{{ dividend.deviationPct }}%</b></div>
          <div class="advice" :class="'advice-'+dividend.tierType">{{ dividend.action }}</div>
          <div class="amount" v-if="dividend.amount > 0">建议金额：<b>¥{{ fmt(dividend.amount) }}</b></div>
          <div class="src">数据日：{{ dividend.date }} · 出处：长期投资计划.md</div>
        </div>
        <div class="card-body muted" v-else>无行情数据。请运行 启动生活系统.bat 刷新，或到「设置」手动填写。</div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>纳指100 · 估值定投 <span class="stale-tag" v-if="stale.nasdaq">数据待更新</span></h3>
          <span class="badge" :class="badgeClass(nasdaq.tierType)">{{ nasdaq.tier || '待数据' }}</span>
        </div>
        <div class="card-body" v-if="nasdaq.hasData">
          <div class="kv"><span>NTM P/E</span><b>{{ nasdaq.pe }}</b></div>
          <div class="kv"><span>10年均值</span><b>{{ nasdaq.pe10y }}</b></div>
          <div class="kv"><span>估值比</span><b>{{ nasdaq.ratio }}</b></div>
          <div class="kv"><span>美债10Y</span><b>{{ nasdaq.treasury }}%</b></div>
          <div class="kv"><span>一年回撤</span><b :class="pctClass(nasdaq.drawdown)">{{ nasdaq.drawdown }}%</b></div>
          <div class="kv"><span>每日定投 ≈</span><b>¥{{ fmt(nasdaqDaily) }}<em class="code">（月额 ÷ 21 交易日）</em></b></div>
          <div class="amount">本月应投：<b>¥{{ fmt(nasdaq.amount) }}</b>（{{ nasdaq.coefB }}B，B={{ fmt(settings.baseB) }}）</div>
          <details class="log">
            <summary>修正过程</summary>
            <ol><li v-for="(l,i) in nasdaq.log" :key="i">{{ l }}</li></ol>
          </details>
          <div class="src">估值更新：{{ view.nasdaq.peUpdated || '未填' }} · 出处：长期投资计划.md</div>
        </div>
        <div class="card-body" v-else>
          <div class="kv" v-if="nasdaqQuote.index"><span>NDX 点位</span><b>{{ nasdaqQuote.index }}</b></div>
          <div class="kv" v-if="nasdaqQuote.high1y"><span>近一年高点</span><b>{{ nasdaqQuote.high1y }}</b></div>
          <div class="kv" v-if="nasdaqQuote.drawdown !== null"><span>距一年高点</span><b :class="pctClass(nasdaqQuote.drawdown)">{{ nasdaqQuote.drawdown }}%</b></div>
          <div class="kv" v-if="nasdaqQuote.treasuryPct !== null"><span>美债10Y</span><b>{{ nasdaqQuote.treasuryPct }}%</b></div>
          <div class="need-data">
            <span class="nd-emoji">📝</span>
            <div class="nd-txt">
              <b>还差估值数据才能出档位</b>
              <span>NTM P/E 与 10 年均值每月由 Nasdaq 官方发布，无免费接口，手动填一次即可</span>
            </div>
            <button class="btn btn-sm" @click="tab='settings'">去补全</button>
          </div>
          <div class="src">估值每月更新一次（Nasdaq Global Index Snapshot，即你笔记 5/20 那组数据的来源）· 出处：长期投资计划.md</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>创业板指 · PE 定投 <span class="stale-tag" v-if="stale.chinext">数据待更新</span></h3>
          <span class="badge" :class="badgeClass(chinext.tierType)">{{ chinext.tier || '待数据' }}</span>
        </div>
        <div class="card-body" v-if="chinext.hasData">
          <div class="kv"><span>PE-TTM</span><b>{{ chinext.pe }}</b></div>
          <div class="kv"><span>当前点位</span><b>{{ chinextQuote.index }}</b></div>
          <div class="kv"><span>近1年高点回撤</span><b :class="pctClass(chinextQuote.drawdown)">{{ chinextQuote.drawdown }}%</b></div>
          <div class="advice" :class="'advice-'+chinext.tierType">{{ chinext.action }}</div>
          <div class="amount" v-if="chinext.amount > 0">建议金额：<b>¥{{ fmt(chinext.amount) }}</b>（{{ chinext.coefficient }}C，C={{ fmt(settings.chinextBaseB) }}）</div>
          <details class="log">
            <summary>修正过程</summary>
            <ol><li v-for="(l,i) in chinext.log" :key="i">{{ l }}</li></ol>
          </details>
          <div class="src">估值更新：{{ view.chinext.peUpdated || '未填' }} · PE-TTM 出处：华夏基金/同花顺（手填）；点位：东财自动</div>
        </div>
        <div class="card-body" v-else>
          <div class="kv" v-if="chinextQuote.index"><span>创业板指点位</span><b>{{ chinextQuote.index }}</b></div>
          <div class="kv" v-if="chinextQuote.drawdown !== null"><span>距一年高点</span><b :class="pctClass(chinextQuote.drawdown)">{{ chinextQuote.drawdown }}%</b></div>
          <div class="need-data">
            <span class="nd-emoji">📝</span>
            <div class="nd-txt">
              <b>还差 PE 数据才能出档位</b>
              <span>创业板指 PE-TTM 无免费接口，从华夏基金/同花顺抄当前值手动填一次即可</span>
            </div>
            <button class="btn btn-sm" @click="tab='settings'">去补全</button>
          </div>
          <div class="src">估值更新：{{ view.chinext.peUpdated || '未填' }} · 出处：长期投资计划.md（PE 锚定）</div>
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
              {{ staleCount > 0 ? '⚠ 数据不足' : (greenAll ? '✅ 全亮 · 可操作' : '🌙 未全亮 · 不操作') }}
            </span>
          </div>
          <div class="src">六维绿灯是操作前提：全亮才可买红利/创业板，任意一个不亮 = 不操作（点灯可手动切换）。纳指为长期定投，绿灯不拦截，按每日额度执行。出处：基金交易手册.md 每日绿灯原则</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>交易台账</h3><span class="badge badge-wait">{{ trades.length }} 笔</span></div>
        <div class="card-body">
          <div class="drip-bar" v-if="dripOn">
            <span>📆 定投计划：{{ settings.dripPlan.target }} 每日 ¥{{ fmt(settings.dripPlan.daily) }}</span>
            <span :class="dripToday ? 'drip-ok' : 'drip-miss'">{{ dripToday ? '✓ 今日已自动记录' : '今日未记录（打开页面自动记）' }}</span>
          </div>
          <div class="drip-bar muted" v-else>定投计划未启用，去「设置 → 定投计划」设定后每天自动记一笔。</div>
          <form class="trade-form" @submit.prevent="addTrade">
            <input v-model.trim="tf.date" type="date" required>
            <select v-model="tf.op"><option>买入</option><option>加仓</option><option>减仓</option><option>卖出</option><option>清仓</option><option>定投</option></select>
            <select v-model="tf.name" required><option v-for="t in targetOptions" :value="t">{{ t }}</option></select>
            <input v-model.number="tf.amount" type="number" step="any" placeholder="金额" required>
            <input v-model.trim="tf.note" placeholder="备注(可选)">
            <button class="btn" type="submit">记一笔</button>
          </form>
          <div class="cooldown-warn warning" v-if="cooldownHit">⚠ {{ cooldownHit }}</div>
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
              <tr v-for="s in scores.slice().reverse()" :key="s.id">
                <td>{{ s.date }}</td><td>{{ s.form.name }}</td><td>{{ s.mode==='sell'?'卖出':'买入' }}</td>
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
              <select v-model="settings.dripPlan.target"><option v-for="t in targetOptions" :value="t">{{ t }}</option></select>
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

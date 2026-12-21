/* templates/dashboard.js — 数据分析页（月度仪表盘）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.dashboard = `
    <section v-if="page==='dashboard'">
      <div class="card dash-card">
        <div class="card-title">
          <h3><span class="t-ico dash-title-ico"><ui-icon name="chart-column" /></span>月度仪表盘</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftDash(-1)" aria-label="上一月">‹</button>
            <span class="switch-label">{{ dashYM }}</span>
            <button class="btn btn-sm" @click="shiftDash(1)" aria-label="下一月">›</button>
          </div>
        </div>

        <div v-if="dashEmpty" class="empty-state">
          <span class="es-emoji"><ui-icon name="chart-column" /></span>
          <span class="es-title">这个月还没有数据</span>
          <span class="es-text">添加习惯、目标并开始打卡后，这里会自动汇总强度分、打卡率和积分</span>
        </div>

        <template v-else>
          <!-- KPI 四卡 -->
          <div class="dash-kpi">
            <div class="dk-card dk-score">
              <div class="dk-score-l">
                <b>{{ dash.score.total.toFixed(1) }}</b>
                <span>月评分 / 10</span>
              </div>
              <div class="dk-score-r">
                <span v-if="dash.score.manual !== null" class="dk-manual">手写评分 {{ dash.score.manual.toFixed(1) }}</span>
                <span>周评分 {{ scoreText(dash.score.week) }}</span>
                <span>目标 {{ dash.score.goal.toFixed(1) }}</span>
                <span>习惯 {{ dash.score.habit.toFixed(1) }}</span>
              </div>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-blue"><ui-icon name="target" /></span>
              <b>{{ pctText(dash.goals.rate) }}</b>
              <span class="dk-k">目标完成率</span>
              <div class="progress dk-bar"><i :style="{width:(dash.goals.rate===null?0:Math.round(dash.goals.rate*100))+'%'}"></i></div>
              <span class="dk-sub">已完成 {{ dash.goals.done }}/{{ dash.goals.total }}<template v-if="dash.goals.partial"> · 进行中 {{ dash.goals.partial }}</template></span>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-green"><ui-icon name="circle-check" /></span>
              <b>{{ pctText(dash.habits.rate) }}</b>
              <span class="dk-k">习惯打卡率</span>
              <div class="progress dk-bar"><i class="bar-green" :style="{width:(dash.habits.rate===null?0:Math.round(dash.habits.rate*100))+'%'}"></i></div>
              <span class="dk-sub">打卡 {{ dash.habits.doneSlots }}/{{ dash.habits.totalSlots }} 格 · {{ dash.habits.activeCount }} 个习惯</span>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-amber"><ui-icon name="star" /></span>
              <b>{{ dash.points.earned }}</b>
              <span class="dk-k">当月积分</span>
              <div class="dk-pt"><span class="v-green">+{{ dash.points.earned }}</span><span class="v-red">−{{ dash.points.spent }}</span></div>
              <span class="dk-sub">余额 {{ dash.points.balance }} 分</span>
            </div>
          </div>

          <!-- 本月任务：统一事实源（周期按 taskLogs、单次按完成态；跳过/改期不算完成） -->
          <div class="dash-box">
            <div class="db-title">本月任务
              <span class="db-note">周期任务按 taskLogs 计，单次按完成态计；跳过、改期不算完成</span>
            </div>
            <div class="fs-grid">
              <div class="fs-item"><span>已完成</span><b class="v-green">{{ dash.tasks.counts.done }}</b></div>
              <div class="fs-item"><span>跳过</span><b>{{ dash.tasks.counts.skipped }}</b></div>
              <div class="fs-item"><span>改期</span><b>{{ dash.tasks.counts.moved }}</b></div>
              <div class="fs-item"><span>错过</span><b class="v-red">{{ dash.tasks.counts.missed }}</b></div>
            </div>
          </div>

          <!-- 坚持 + 评分构成 -->
          <div class="dash-cols">
            <div class="dash-box">
              <div class="db-title"><ui-icon name="flame" />坚持情况</div>
              <div class="ds-hero"><b>{{ Math.round(dash.habits.strength * 100) }}%</b><span>当月平均强度</span></div>
              <div class="ds-grid">
                <div><b>{{ dash.habits.doneSlots }}<i>/{{ dash.habits.totalSlots }}</i></b><span>应做格完成</span></div>
                <div><b>{{ dash.habits.checkinDays }}<i>/{{ dash.elapsed }}</i></b><span>打卡天数</span></div>
                <div><b>{{ dash.habits.fullDays }}</b><span>全勤天数</span></div>
              </div>
              <div class="db-note" style="margin-top:8px">强度分按指数衰减计算：漏一天只小幅下滑，不会清零</div>
            </div>

            <div class="dash-box">
              <div class="db-title">月评分构成 <span class="db-note">权重 {{ dash.score.weights.week }}:{{ dash.score.weights.goal }}:{{ dash.score.weights.habit }}</span></div>
              <div class="bar-row"><span class="lbl">周评分平均</span><div class="progress"><i :style="{width:(dash.score.week===null?0:dash.score.week*10)+'%'}"></i></div><span class="val">{{ scoreText(dash.score.week) }}</span></div>
              <div class="bar-row"><span class="lbl">目标完成度</span><div class="progress"><i :style="{width:dash.score.goal*10+'%'}"></i></div><span class="val">{{ dash.score.goal.toFixed(1) }}</span></div>
              <div class="bar-row"><span class="lbl">习惯强度</span><div class="progress"><i class="bar-green" :style="{width:dash.score.habit*10+'%'}"></i></div><span class="val">{{ dash.score.habit.toFixed(1) }}</span></div>
              <div class="bar-row" v-if="dash.score.manual !== null"><span class="lbl">手动评分（月总结）</span><div class="progress"><i class="bar-amber" :style="{width:dash.score.manual*10+'%'}"></i></div><span class="val">{{ dash.score.manual.toFixed(1) }}</span></div>
              <div class="db-note" style="margin-top:8px">有月总结手动评分时，月评分以手动为准；周评分未填时计 0</div>
            </div>
          </div>

          <!-- 本月每日打卡折线 -->
          <div class="dash-box">
            <div class="db-title">本月每日打卡 <span class="db-note">折线＝每天完成习惯的比例</span></div>
            <svg v-if="monthDailyChart.has" class="trend-svg daily-svg" viewBox="0 0 560 184" role="img" aria-label="本月每日打卡折线图">
              <defs>
                <linearGradient id="tgD" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.26"/>
                  <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>
                </linearGradient>
              </defs>
              <g class="trend-grid">
                <line v-for="g in monthDailyChart.grid" :key="'dg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                <text v-for="g in monthDailyChart.grid" :key="'dt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
              </g>
              <path v-for="(a, i) in monthDailyChart.areas" :key="'da' + i" :d="a" class="trend-area" fill="url(#tgD)"/>
              <path v-for="(s, i) in monthDailyChart.segs" :key="'ds' + i" :d="s" class="kick-line"/>
              <g v-for="p in monthDailyChart.points" :key="'dp' + p.x">
                <circle :cx="p.x" :cy="p.y" :r="p.today ? 4.4 : p.full ? 3.2 : 2.3"
                        :class="['kick-dot', {cur: p.today, solid: p.full, zero: p.zero}]"><title>{{ p.tip }}</title></circle>
              </g>
              <g>
                <text v-for="l in monthDailyChart.labels" :key="'dl' + l.x" :x="l.x" :y="l.y" class="kick-lab cur">{{ l.v }}</text>
              </g>
              <g class="trend-x">
                <text v-for="t in monthDailyChart.xl" :key="'dx' + t.x" :x="t.x" :y="t.y" :class="['trend-xk', {cur: t.cur}]">{{ t.label }}</text>
              </g>
            </svg>
            <div v-else class="db-empty">本月还没有可统计的习惯——先添加习惯并打卡</div>
            <div class="dash-legend">
              <span class="lg lg-full"></span>全勤<span class="lg lg-part"></span>部分完成<span class="lg lg-none"></span>未打卡
              <span style="margin-left:auto">悬停圆点看当天明细 · 未来日期不画</span>
            </div>

            <!-- 星期节律：按星期几累计，看出周几最容易漏 -->
            <div class="dwk" v-if="dash.habits.totalSlots > 0">
              <div class="dwk-head">周几最容易漏 <span class="db-note">只算已过日期 · 每格＝该星期几的平均完成率</span></div>
              <div class="dwk-row">
                <div v-for="d in dash.weekday" :key="d.w" class="dwk-col" :class="{ peak: d.peak, low: d.low }">
                  <span class="dwk-pct">{{ d.rate === null ? '—' : d.pct + '%' }}</span>
                  <span class="dwk-track"><i :style="{ height: d.pct + '%' }"></i></span>
                  <span class="dwk-lab">{{ d.label }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 目标明细 + 近6月积分 -->
          <div class="dash-cols">
            <div class="dash-box">
              <div class="db-title">本月目标</div>
              <div v-if="dash.goals.rows.length" class="dgoal-list">
                <div v-for="g in dash.goals.rows" :key="g.id" class="dgoal-row">
                  <span class="dgoal-badge" :class="goalBadge(g).cls">{{ goalBadge(g).txt }}</span>
                  <span class="dgoal-prio" :class="'prio-' + g.prio">{{ g.prio }}</span>
                  <span class="dgoal-text">{{ g.text }}</span>
                </div>
              </div>
              <div v-else class="db-empty">本月还没有目标</div>
            </div>

            <div class="dash-box">
              <div class="db-title">近 6 个月获得积分</div>
              <div class="dpt-bars">
                <div v-for="t in dash.pointsTrend" :key="t.ym" class="dpt-col" :class="{cur:t.ym===dashYM}">
                  <span class="dpt-v">{{ t.earned || '' }}</span>
                  <i class="dpt-bar" :style="{height:ptH(t.earned)+'%'}"></i>
                  <span class="dpt-m">{{ t.ym.slice(5) }}月</span>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- 评分趋势：左周（近8周）/ 右月（近12月）折线图，空白周/月自动跳过 -->
        <div class="card dash-extra">
          <div class="card-title">
            <h3><span class="t-ico t-teal"><ui-icon name="trending-up" /></span>评分趋势</h3>
            <span class="muted small">近 8 周 · 近 12 月 · 无评分自动跳过</span>
          </div>
          <div class="trend-cols">
            <div class="trend-panel">
              <div class="trend-panel-head">
                <span class="trend-name"><i class="trend-swatch sw-w"></i>周评分</span>
                <span class="trend-range">近 8 周</span>
              </div>
              <svg v-if="weekTrend.has" class="trend-svg svg-w" viewBox="0 0 560 212" role="img" aria-label="近8周评分趋势折线图">
                <defs>
                  <linearGradient id="tgW" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>
                  </linearGradient>
                </defs>
                <g class="trend-grid">
                  <line v-for="g in weekTrend.grid" :key="'wg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                  <text v-for="g in weekTrend.grid" :key="'wt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
                </g>
                <path v-for="(a, i) in weekTrend.areas" :key="'wa' + i" :d="a" class="trend-area" fill="url(#tgW)"/>
                <path v-for="(s, i) in weekTrend.segs" :key="'ws' + i" :d="s" class="trend-line"/>
                <g v-for="p in weekTrend.points" :key="'wp' + p.x">
                  <circle :cx="p.x" :cy="p.y" :r="p.cur ? 5 : 3.6" :class="['trend-dot', {cur: p.cur}]"/>
                  <text :x="p.x" :y="p.y - 9" :class="['trend-lab', {cur: p.cur}]">{{ p.label }}</text>
                </g>
                <g class="trend-x">
                  <text v-for="t in weekTrend.xl" :key="'wx' + t.x" :x="t.x" :y="t.y" :class="['trend-xk', {cur: t.cur}]">{{ t.label }}</text>
                </g>
              </svg>
              <div v-else class="db-empty">近 8 周还没有周评分记录——每周做完复盘，趋势会在这里出现</div>
            </div>

            <div class="trend-panel">
              <div class="trend-panel-head">
                <span class="trend-name"><i class="trend-swatch sw-m"></i>月评分</span>
                <span class="trend-range">近 12 月</span>
              </div>
              <svg v-if="monthTrend.has" class="trend-svg svg-m" viewBox="0 0 560 212" role="img" aria-label="近12个月评分趋势折线图">
                <defs>
                  <linearGradient id="tgM" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--cyan)" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="var(--cyan)" stop-opacity="0.02"/>
                  </linearGradient>
                </defs>
                <g class="trend-grid">
                  <line v-for="g in monthTrend.grid" :key="'mg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                  <text v-for="g in monthTrend.grid" :key="'mt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
                </g>
                <path v-for="(a, i) in monthTrend.areas" :key="'ma' + i" :d="a" class="trend-area" fill="url(#tgM)"/>
                <path v-for="(s, i) in monthTrend.segs" :key="'ms' + i" :d="s" class="trend-line"/>
                <g v-for="p in monthTrend.points" :key="'mp' + p.x">
                  <circle :cx="p.x" :cy="p.y" :r="p.cur ? 5 : 3.6" :class="['trend-dot', {cur: p.cur}]"/>
                  <text :x="p.x" :y="p.y - 9" :class="['trend-lab', {cur: p.cur}]">{{ p.label }}</text>
                </g>
                <g class="trend-x">
                  <text v-for="t in monthTrend.xl" :key="'mx' + t.x" :x="t.x" :y="t.y" :class="['trend-xk', {cur: t.cur}]">{{ t.label }}</text>
                </g>
              </svg>
              <div v-else class="db-empty">近 12 个月还没有评分记录</div>
            </div>
          </div>
        </div>

        <!-- 五维周评分：近 4 周 × 健康/学习工作/情绪/社交/财务，同一行看波动 -->
        <div class="card dash-extra">
          <div class="card-title">
            <h3><span class="t-ico t-teal"><ui-icon name="compass" /></span>五维周评分</h3>
            <span class="muted small">近 4 周 · 只显示填过分的周 · 1–10 分</span>
          </div>
          <div v-if="dimRadar" class="dwr">
            <div class="dwr-figure">
              <svg class="dwr-svg" viewBox="0 0 400 330" role="img" :aria-label="'五维能力雷达图：' + dimRadar.weekLabel + ' 对比近 4 周均值'">
                <g class="dwr-grid">
                  <polygon v-for="(g, i) in dimRadar.rings" :key="'ring' + i" :points="g.pts"></polygon>
                  <line v-for="(s, i) in dimRadar.spokes" :key="'sp' + i" :x1="dimRadar.cx" :y1="dimRadar.cy" :x2="s.x" :y2="s.y"></line>
                </g>
                <polygon class="dwr-avg" :points="dimRadar.avgPoly"></polygon>
                <polygon class="dwr-cur" :points="dimRadar.curPoly"></polygon>
                <circle v-for="(p, i) in dimRadar.curPts" :key="'dot' + i" class="dwr-dot" :cx="p.x" :cy="p.y" r="3.4"></circle>
                <text v-for="l in dimRadar.labels" :key="l.name" class="dwr-lab" :x="l.x" :y="l.y" :text-anchor="l.anchor">{{ l.name }}</text>
              </svg>
              <div class="dwr-legend">
                <span><i class="dwr-sw cur"></i>{{ dimRadar.weekLabel }}</span>
                <span><i class="dwr-sw avg"></i>近 4 周均值</span>
              </div>
            </div>
            <div class="dwr-list">
              <div class="dwr-item" v-for="r in dimRadar.rows" :key="r.name">
                <span class="dwr-name">{{ r.name }}</span>
                <b class="dwr-v">{{ r.cur === null ? '—' : r.cur.toFixed(1) }}</b>
                <span class="dwr-avg-v">均值 {{ r.avg === null ? '—' : r.avg.toFixed(1) }}</span>
                <span class="dwr-delta" :class="{ up: r.delta > 0, down: r.delta < 0 }">{{ r.delta === null ? '' : (r.delta > 0 ? '+' : '') + r.delta.toFixed(1) }}</span>
              </div>
              <div class="dwd-foot">实线是最近一周的形状，虚线是近 4 周均值；某根轴明显往里凹＝这维是本周短板</div>
            </div>
          </div>
          <div v-else class="db-empty">近 4 周还没有带维度的周评分——去「复盘」页填一次，这里就会出现</div>
        </div>

        <div class="card dash-extra">
          <div class="card-title">
            <h3><span class="t-ico t-sky"><ui-icon name="calendar-days" /></span>年度打卡总览</h3>
            <div style="display:flex;align-items:center;gap:6px">
              <div v-show="yearOpen" class="month-switch">
                <button class="btn btn-sm" @click="shiftY(-1)">‹</button>
                <span class="switch-label">{{ yYM }}</span>
                <button class="btn btn-sm" @click="shiftY(1)">›</button>
              </div>
              <div v-show="yearOpen && historyYears.length" class="year-pills" aria-label="有记录的年份">
                <button v-for="y in historyYears" :key="y" class="year-pill" :class="{on:yYM===y}" @click="yYM=y">{{ y }}</button>
              </div>
              <button class="btn btn-sm" @click="yearOpen=!yearOpen">{{ yearOpen ? '收起 ▴' : '展开 ▾' }}</button>
            </div>
          </div>
          <div v-if="!yearOpen" class="year-collapsed" @click="yearOpen=true">
            <span><ui-icon name="chart-column" /> 展开查看 {{ yYM }} 全年打卡热力图与习惯强度</span>
          </div>
          <div v-show="yearOpen">
            <div class="y-stats">
              <div class="y-stat"><b>{{ yearData.stats.doneDays }}</b><span>打卡天数</span></div>
              <div class="y-stat"><b>{{ yearData.stats.totalDone }}</b><span>完成次数</span></div>
              <div class="y-stat"><b>{{ yearData.stats.rate }}%</b><span>完成率</span></div>
              <div class="y-stat"><b>{{ yearData.stats.effectiveSlots }}</b><span>有效名额</span></div>
              <div class="y-stat"><b>{{ strengthPct }}%</b><span>当前强度</span></div>
              <div class="y-stat"><b>{{ yearData.stats.habits }}</b><span>习惯数</span></div>
            </div>
            <div class="yheat">
              <div class="yh-months">
                <span v-for="p in yearData.monthPos" :key="p.m" :style="{left: (15 + p.i * 20) + 'px'}">{{ p.m }}月</span>
              </div>
              <div class="yh-body">
                <div class="yh-weekdays">
                  <span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span>
                </div>
                <div class="yh-cols">
                  <div v-for="(c, ci) in yearData.cols" :key="ci" class="yh-col">
                    <span v-for="(cell, ri) in c" :key="ri"
                          :class="['yh-cell', cell ? 'l' + cellLevel(cell) : 'blank', {today: cell && cell.isToday}]"
                          :title="cell ? (cell.date + ' · 完成 ' + cell.done + '/' + cell.total + (cell.isFuture ? '（未到）' : '')) : ''"></span>
                  </div>
                </div>
              </div>
            </div>
            <div class="yheat-legend">
              <span class="small">少</span>
              <span class="yh-cell l0"></span><span class="yh-cell l1"></span><span class="yh-cell l2"></span><span class="yh-cell l3"></span><span class="yh-cell l4"></span>
              <span class="small">多</span>
              <span class="yheat-hint">全年 {{ yearData.y }} · 完成率 = 完成次数 / 有效名额（未来日期不计） · 颜色按当日完成习惯数着色 · 悬停看明细</span>
            </div>
          </div>
        </div>

        <div class="card dash-extra">
          <div class="card-title">
            <h3><span class="t-ico t-amber"><ui-icon name="coins" /></span>积分流水</h3>
            <button class="btn btn-sm btn-ghost" @click="goPage('shop')">去商城 ›</button>
          </div>
          <div v-if="!feedList.length" class="db-empty">还没有积分记录——打卡、完成目标会自动累计</div>
          <div v-else>
            <div v-for="l in feedList.slice(0, 8)" :key="l.id" class="tx-row">
              <span class="tx-date point-time" :title="l.date">{{ l.at ? formatPointTime(l.at) : l.date }}</span>
              <span class="badge" :class="l.kind==='spend'?'badge-undone':'badge-done'">{{ l.kind==='spend'?'兑换':'获得' }}</span>
              <span class="grow">{{ l.note }}</span>
              <span class="tx-amt" :class="l.kind==='spend'?'out':'in'">{{ l.kind==='spend'?'-':'+' }}{{ l.points }}</span>
            </div>
            <div v-if="feedList.length > 8" class="action-more">共 {{ feedList.length }} 条 · <button class="btn btn-sm btn-ghost" @click="goPage('shop')">查看全部</button></div>
          </div>
        </div>

        <div class="card dash-extra">
          <div class="card-title">
            <h3><span class="t-ico t-green"><ui-icon name="wallet" /></span>财务摘要 <span class="muted small">{{ fYM }}</span></h3>
          </div>
          <div class="fs-grid">
            <div class="fs-item"><span>收入</span><b class="v-green">¥{{ finStats.inc.toFixed(2) }}</b></div>
            <div class="fs-item"><span>支出</span><b class="v-red">¥{{ finStats.out.toFixed(2) }}</b></div>
            <div class="fs-item"><span>结余</span><b :class="finStats.bal >= 0 ? 'v-green' : 'v-red'">¥{{ finStats.bal.toFixed(2) }}</b></div>
            <div class="fs-item"><span>预算剩余</span><b :class="budgetLeft === null ? 'muted' : (budgetLeft >= 0 ? 'v-green' : 'v-red')">{{ budgetLeft === null ? '未设置' : '¥' + budgetLeft.toFixed(2) }}</b></div>
          </div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.dashboard", ["ui.templates"], T.dashboard);
})();

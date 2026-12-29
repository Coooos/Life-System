/* templates/dashboard.js — 数据分析页（月度仪表盘）
 * 2026-12-22 方案 B「Bento 总览」：页头 + 4 KPI + 12 栏 Bento 主区；
 * 评分趋势 / 五维全量雷达 / 年度打卡 / 积分流水 / 财务摘要 / 目标与近 6 月积分 / 坚持与构成
 * 全部收进底部「展开全部」折叠区，旧卡片与绑定逐一保留。
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.dashboard = `
    <section v-if="page==='dashboard'" class="dashboard-page bento-dash">
      <!-- ========== 页头 ========== -->
      <header class="bento-head">
        <div class="bento-head-copy">
          <span class="bento-kicker">DATA · BENTO OVERVIEW · {{ dashYM }} · 统计至 {{ bentoStatMD }}</span>
          <h1 class="bento-title">数据分析<span class="bento-cursor">_</span></h1>
          <p class="bento-sub">一张 Bento 看全 {{ bentoMonthLabel }}：<b>本月总览 + 年度打卡</b> 一眼看完，更多分析在底部一键展开</p>
        </div>
        <div class="bento-head-actions">
          <div class="month-switch bento-month">
            <button class="btn btn-sm" @click="shiftDash(-1)" aria-label="上一月">‹</button>
            <span class="switch-label">{{ dashYM }}</span>
            <button class="btn btn-sm" @click="shiftDash(1)" aria-label="下一月">›</button>
          </div>
          <button class="btn btn-sm bento-report-btn" @click="bentoOpenReport">完整报表 ↓</button>
        </div>
      </header>

      <!-- ========== 空态 ========== -->
      <div v-if="dashEmpty" class="card bento-empty">
        <span class="es-emoji"><ui-icon name="chart-column" /></span>
        <span class="es-title">这个月还没有数据</span>
        <span class="es-text">添加习惯、目标并开始打卡后，这里会自动汇总强度分、打卡率和积分</span>
      </div>

      <template v-else>
        <!-- ========== 4 KPI 条 ========== -->
        <div class="bento-kpis">
          <div class="b-kpi">
            <span class="b-kpi-k"><ui-icon name="chart-column" />月评分<em>SCORE</em></span>
            <div class="b-kpi-v">{{ dash.score.total.toFixed(1) }}<small>/ 10</small></div>
            <div class="b-kpi-d">
              <template v-if="bentoScoreDelta !== null">
                <span :class="bentoScoreDelta > 0 ? 'b-up' : (bentoScoreDelta < 0 ? 'b-down' : 'b-flat')">{{ bentoScoreDelta > 0 ? '▲ +' + bentoScoreDelta.toFixed(1) : (bentoScoreDelta < 0 ? '▼ ' + bentoScoreDelta.toFixed(1) : '持平') }}</span> 较上月
              </template>
              <template v-else>上月暂无评分</template>
            </div>
          </div>

          <div class="b-kpi">
            <span class="b-kpi-k"><ui-icon name="target" />目标完成率</span>
            <div class="b-kpi-v">{{ pctText(dash.goals.rate) }}</div>
            <div class="b-kpi-d">{{ dash.goals.done }} / {{ dash.goals.total }} 完成<template v-if="dash.goals.partial"> · 进行中 {{ dash.goals.partial }}</template></div>
          </div>

          <div class="b-kpi">
            <span class="b-kpi-k"><ui-icon name="circle-check" />习惯打卡率</span>
            <div class="b-kpi-v">{{ pctText(dash.habits.rate) }}</div>
            <div class="b-kpi-d">{{ dash.habits.doneSlots }} / {{ dash.habits.totalSlots }} 格 · {{ dash.habits.activeCount }} 个习惯</div>
          </div>

          <div class="b-kpi">
            <span class="b-kpi-k"><ui-icon name="coins" />当月积分<em>PTS</em></span>
            <div class="b-kpi-v">{{ dash.points.earned }}<small>PTS</small></div>
            <div class="b-kpi-d"><span class="b-up">+{{ bentoTodayPoints }}</span> 今日 · 余额 {{ dash.points.balance }}</div>
          </div>
        </div>

        <!-- ========== Bento 网格（12 栏） ========== -->
        <div class="bento-grid">
          <!-- 月评分 SCORE c5 -->
          <div class="bento-card bc-c5">
            <div class="b-card-head">
              <div class="b-card-title"><b>月评分</b><em>SCORE</em></div>
              <span class="b-card-head-r">VS 上月
                <b v-if="bentoScoreDelta !== null" :class="bentoScoreDelta > 0 ? 'b-up' : (bentoScoreDelta < 0 ? 'b-down' : 'b-flat')">{{ bentoScoreDelta > 0 ? '▲ +' + bentoScoreDelta.toFixed(1) : (bentoScoreDelta < 0 ? '▼ ' + bentoScoreDelta.toFixed(1) : '持平') }}</b>
                <b v-else>—</b>
              </span>
            </div>
            <div class="b-score-body">
              <div class="b-ring">
                <svg viewBox="0 0 120 120" role="img" aria-label="月评分环">
                  <circle cx="60" cy="60" r="46" class="b-ring-track" />
                  <circle cx="60" cy="60" r="46" class="b-ring-val" transform="rotate(-90 60 60)"
                          :stroke-dasharray="bentoScoreRing.dash + ' ' + bentoScoreRing.C" />
                </svg>
                <div class="b-ring-mid"><b>{{ dash.score.total.toFixed(1) }}</b><span>/ 10</span></div>
              </div>
              <div class="b-score-kv">
                <div class="b-kv"><span>上月</span><b>{{ bentoPrevScore === null ? '—' : bentoPrevScore.toFixed(1) }}</b></div>
                <div class="b-kv"><span>周评分均值</span><b>{{ scoreText(dash.score.week) }}</b></div>
                <div class="b-kv"><span>连续 ≥ 7.5</span><b class="b-acc">{{ bentoHighWeeks === null ? '—' : bentoHighWeeks + ' 周' }}</b></div>
              </div>
            </div>
            <div class="b-hr"></div>
            <div class="b-mini-head">
              <span class="b-mini-title">近 7 日打卡率</span>
              <span class="b-mini-avg">均值 <b>{{ bentoLast7Daily.avg === null ? '—' : Math.round(bentoLast7Daily.avg * 100) + '%' }}</b></span>
            </div>
            <div class="b-mini" v-if="bentoLast7Daily.items.length">
              <div v-for="it in bentoLast7Daily.items" :key="'b7' + it.day" class="b-mini-col">
                <span class="b-mini-bar" :style="{ height: it.h + 'px' }"></span>
                <span class="b-mini-l">{{ it.day }}</span>
              </div>
            </div>
            <div v-else class="b-mini-empty">近 7 日暂无打卡记录</div>
          </div>

          <!-- 本月每日打卡 DAILY c7 -->
          <div class="bento-card bc-c7">
            <div class="b-card-head">
              <div class="b-card-title"><b>本月每日打卡</b><em>DAILY · {{ dashYM }}</em></div>
              <span class="b-card-head-r">日均 <b>{{ pctText(dash.habits.rate) }}</b> · 全勤 <b>{{ dash.habits.fullDays }}</b> 天</span>
            </div>
            <div v-if="monthDailyChart.has" class="chart-scroll">
            <svg class="trend-svg daily-svg b-daily-svg" viewBox="0 0 560 184" role="img" aria-label="本月每日打卡折线图">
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
            </div>
            <div v-else class="db-empty">本月还没有可统计的习惯——先添加习惯并打卡</div>
            <div class="dash-legend">
              <span class="lg lg-full"></span>全勤<span class="lg lg-part"></span>部分完成<span class="lg lg-none"></span>未打卡
              <span style="margin-left:auto">悬停圆点看当天明细 · 未来日期不画</span>
            </div>
          </div>

          <!-- 月评分构成 MIX c4 -->
          <div class="bento-card bc-c4">
            <div class="b-card-head">
              <div class="b-card-title"><b>月评分构成</b><em>MIX</em></div>
              <span class="b-card-head-r">加权 = <b>{{ scoreText(dash.score.total) }}</b></span>
            </div>
            <div class="b-mix-row"><span>周评分平均 <em class="b-mix-w">· {{ dash.score.weights.week }}%</em></span><span class="b-mix-val">{{ scoreText(dash.score.week) }}</span></div>
            <div class="b-mix-bar"><i :style="{width:(dash.score.week===null?0:dash.score.week*10)+'%'}"></i></div>
            <div class="b-mix-row"><span>目标完成度 <em class="b-mix-w">· {{ dash.score.weights.goal }}%</em></span><span class="b-mix-val">{{ dash.score.goal.toFixed(1) }}</span></div>
            <div class="b-mix-bar cy"><i :style="{width:dash.score.goal*10+'%'}"></i></div>
            <div class="b-mix-row"><span>习惯强度 <em class="b-mix-w">· {{ dash.score.weights.habit }}%</em></span><span class="b-mix-val">{{ dash.score.habit.toFixed(1) }}</span></div>
            <div class="b-mix-bar am"><i :style="{width:dash.score.habit*10+'%'}"></i></div>
            <div v-if="dash.score.manual !== null" class="b-mix-note">月总结手写评分 {{ dash.score.manual.toFixed(1) }} 已覆盖自动加权</div>
          </div>

          <!-- 本月任务 TASKS c4 -->
          <div class="bento-card bc-c4">
            <div class="b-card-head">
              <div class="b-card-title"><b>本月任务</b><em>TASKS</em></div>
              <span class="b-card-head-r">{{ bentoTaskTotal }} 项 · 完成 <b>{{ pctText(bentoTaskDoneRate) }}</b></span>
            </div>
            <div class="b-task-grid">
              <div class="b-task-tile"><span>已完成</span><b class="b-acc">{{ dash.tasks.counts.done }}</b></div>
              <div class="b-task-tile"><span>跳过</span><b>{{ dash.tasks.counts.skipped }}</b></div>
              <div class="b-task-tile"><span>改期</span><b>{{ dash.tasks.counts.moved }}</b></div>
              <div class="b-task-tile"><span>错过</span><b class="b-rd">{{ dash.tasks.counts.missed }}</b></div>
            </div>
            <div class="b-note">周期任务按 taskLogs 计，单次按完成态计；跳过、改期不算完成</div>
          </div>

          <!-- 周几完成率 WEEKDAY c4 -->
          <div class="bento-card bc-c4">
            <div class="b-card-head">
              <div class="b-card-title"><b>周几完成率</b><em>WEEKDAY</em></div>
              <span class="b-card-head-r" v-if="bentoLowWeek">最低 <b class="b-am">{{ bentoLowWeek.label }} {{ bentoLowWeek.pct }}%</b></span>
              <span class="b-card-head-r" v-else>最低 <b>—</b></span>
            </div>
            <div class="b-wk">
              <div v-for="d in dash.weekday" :key="d.w" class="b-wk-col" :class="{peak: d.peak, low: d.low}">
                <span class="b-wk-v">{{ d.rate === null ? '—' : d.pct }}</span>
                <span class="b-wk-track"><i :style="{height:(d.rate === null ? 0 : Math.max(4, d.pct)) + '%'}"></i></span>
                <span class="b-wk-l">{{ d.label.slice(1) }}</span>
              </div>
            </div>
          </div>

          <!-- 五维周评分 RADAR c4 -->
          <div class="bento-card bc-c4">
            <div class="b-card-head">
              <div class="b-card-title"><b>五维周评分</b><em>RADAR</em></div>
              <span class="b-card-head-r">本周 <b>{{ bentoRadar && bentoRadar.curAvg !== null ? bentoRadar.curAvg.toFixed(1) : '—' }}</b></span>
            </div>
            <div v-if="bentoRadar" class="b-radar-wrap">
              <svg class="b-radar-svg" viewBox="0 0 160 132" role="img" aria-label="五维评分雷达图">
                <polygon v-for="(g, i) in bentoRadar.rings" :key="'br' + i" :points="g.pts" class="b-radar-ring" />
                <line v-for="(s, i) in bentoRadar.spokes" :key="'bs' + i" :x1="80" :y1="68" :x2="s.x" :y2="s.y" class="b-radar-spoke" />
                <polygon :points="bentoRadar.curPoly" class="b-radar-cur" />
                <circle v-for="(p, i) in bentoRadar.curPts" :key="'bd' + i" :cx="p.x" :cy="p.y" r="2.2" class="b-radar-dot" />
                <text v-for="l in bentoRadar.labels" :key="'bl' + l.name" :x="l.x" :y="l.y" :text-anchor="l.anchor" class="b-radar-lab">{{ l.name }}</text>
              </svg>
              <div class="b-radar-list">
                <div v-for="r in bentoRadar.rows" :key="r.name" class="b-radar-row">
                  <span>{{ r.name }}</span>
                  <b :class="r.cur !== null && r.cur < 6 ? 'b-rd' : 'b-acc'">{{ r.cur === null ? '—' : r.cur.toFixed(1) }}</b>
                </div>
              </div>
            </div>
            <div v-else class="db-empty">近 4 周还没有带维度的周评分——去「复盘」页填一次，这里就会出现</div>
          </div>

          <!-- 年度打卡 YEAR c8 -->
          <div class="bento-card bc-c8 bento-year">
            <div class="b-card-head">
              <div class="b-card-title"><b>年度打卡</b><em>YEAR {{ yYM }} · 52 周</em></div>
              <span class="b-card-head-r">{{ yearData.stats.doneDays }} 天有记录 · 当前强度 <b>{{ strengthPct }}%</b></span>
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
            <div class="b-year-legend">
              <span>少</span>
              <span class="yh-cell l0"></span><span class="yh-cell l1"></span><span class="yh-cell l2"></span><span class="yh-cell l3"></span><span class="yh-cell l4"></span>
              <span>多</span>
              <span class="b-year-hint">1 月 → 12 月 · 1 格 = 1 天</span>
            </div>
          </div>

          <!-- 年度统计 YEAR STATS c12 -->
          <div class="bento-card bc-c12">
            <div class="b-card-head">
              <div class="b-card-title"><b>年度统计</b><em>YEAR STATS · {{ yYM }}</em></div>
              <span class="b-card-head-r">全年 {{ yYM }} · {{ yearData.stats.doneDays }} 天有记录</span>
            </div>
            <div class="b-ystats">
              <div class="b-ystat"><span>打卡天数</span><b>{{ yearData.stats.doneDays }}</b></div>
              <div class="b-ystat"><span>完成次数</span><b>{{ yearData.stats.totalDone }}</b></div>
              <div class="b-ystat"><span>完成率</span><b>{{ yearData.stats.rate }}<small>%</small></b></div>
              <div class="b-ystat"><span>有效名额</span><b>{{ yearData.stats.effectiveSlots }}</b></div>
              <div class="b-ystat"><span>习惯总数</span><b>{{ yearData.stats.habits }}</b></div>
              <div class="b-ystat"><span>当前强度</span><b class="b-acc">{{ strengthPct }}<small>%</small></b></div>
            </div>
          </div>

          <!-- 年度训练 TRAINING c12（2026-12-29 从健康页迁来） -->
          <div class="bento-card bc-c12 bento-train">
            <div class="b-card-head">
              <div class="b-card-title"><b>年度训练</b><em>TRAINING · 53 周</em></div>
              <span class="b-card-head-r">近一年 <b>{{ bentoWorkoutHeat.total }}</b> 次训练 · <b>{{ bentoWorkoutHeat.activeDays }}</b> 天</span>
            </div>
            <div v-if="bentoWorkoutHeat.total" class="bt-heat">
              <div class="bt-heat-scroll">
                <div class="bt-heat-inner" role="img" aria-label="近一年训练热力图">
                  <div class="bt-heat-row">
                    <span class="bt-heat-daylab"></span>
                    <div class="bt-heat-months">
                      <span v-for="m in bentoWorkoutHeat.months" :key="m.col" :style="{ gridColumnStart: m.col + 1 }">{{ m.label }}</span>
                    </div>
                  </div>
                  <div class="bt-heat-row">
                    <div class="bt-heat-days"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>
                    <div class="bt-heat-grid">
                      <template v-for="col in bentoWorkoutHeat.cols" :key="col[0].date">
                        <i v-for="d in col" :key="d.date" class="bt-heat-cell"
                           :class="['lv' + d.level, { future: d.future, today: d.date === bentoTrainToday }]"
                           :title="d.date + (d.count ? ' · ' + d.count + ' 次 · ' + d.minutes + ' 分钟' : ' · 没有训练')"></i>
                      </template>
                    </div>
                  </div>
                </div>
              </div>
              <div class="b-year-legend bt-legend">
                <span>少</span>
                <span class="bt-heat-cell lv0"></span><span class="bt-heat-cell lv1"></span><span class="bt-heat-cell lv2"></span><span class="bt-heat-cell lv3"></span>
                <span>多</span>
                <span class="b-year-hint">1 格 = 1 天 · 颜色越深当天练得越多</span>
              </div>
            </div>
            <div v-else class="db-empty">近一年还没有训练记录——去「健康」页记一次训练，这里就会出现全年训练热力图</div>
          </div>

          <!-- 折叠入口 c12 -->
          <div class="bento-more-bar">
            <span>展开更多分析：<b>评分趋势 · 坚持与构成 · 目标与积分 · 五维周评分 · 年度总览 · 积分流水 · 财务摘要</b></span>
            <button class="btn btn-sm" @click="bentoToggleMore">{{ bentoMoreOpen ? '收起 ↑' : '展开全部 ↓' }}</button>
          </div>
        </div>
      </template>

      <!-- ========== 折叠区：原页面其余区块逐一保留 ========== -->
      <div id="bento-more" class="bento-more" v-show="bentoMoreOpen">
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
              <div v-if="weekTrend.has" class="chart-scroll">
              <svg class="trend-svg svg-w" viewBox="0 0 560 212" role="img" aria-label="近8周评分趋势折线图">
                <defs>
                  <linearGradient id="tgWD" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>
                  </linearGradient>
                </defs>
                <g class="trend-grid">
                  <line v-for="g in weekTrend.grid" :key="'wg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                  <text v-for="g in weekTrend.grid" :key="'wt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
                </g>
                <path v-for="(a, i) in weekTrend.areas" :key="'wa' + i" :d="a" class="trend-area" fill="url(#tgWD)"/>
                <path v-for="(s, i) in weekTrend.segs" :key="'ws' + i" :d="s" class="trend-line"/>
                <g v-for="p in weekTrend.points" :key="'wp' + p.x">
                  <circle :cx="p.x" :cy="p.y" :r="p.cur ? 5 : 3.6" :class="['trend-dot', {cur: p.cur}]"/>
                  <text :x="p.x" :y="p.y - 9" :class="['trend-lab', {cur: p.cur}]">{{ p.label }}</text>
                </g>
                <g class="trend-x">
                  <text v-for="t in weekTrend.xl" :key="'wx' + t.x" :x="t.x" :y="t.y" :class="['trend-xk', {cur: t.cur}]">{{ t.label }}</text>
                </g>
              </svg>
              </div>
              <div v-else class="db-empty">近 8 周还没有周评分记录——每周做完复盘，趋势会在这里出现</div>
            </div>

            <div class="trend-panel">
              <div class="trend-panel-head">
                <span class="trend-name"><i class="trend-swatch sw-m"></i>月评分</span>
                <span class="trend-range">近 12 月</span>
              </div>
              <div v-if="monthTrend.has" class="chart-scroll">
              <svg class="trend-svg svg-m" viewBox="0 0 560 212" role="img" aria-label="近12个月评分趋势折线图">
                <defs>
                  <linearGradient id="tgMD" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--cyan)" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="var(--cyan)" stop-opacity="0.02"/>
                  </linearGradient>
                </defs>
                <g class="trend-grid">
                  <line v-for="g in monthTrend.grid" :key="'mg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                  <text v-for="g in monthTrend.grid" :key="'mt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
                </g>
                <path v-for="(a, i) in monthTrend.areas" :key="'ma' + i" :d="a" class="trend-area" fill="url(#tgMD)"/>
                <path v-for="(s, i) in monthTrend.segs" :key="'ms' + i" :d="s" class="trend-line"/>
                <g v-for="p in monthTrend.points" :key="'mp' + p.x">
                  <circle :cx="p.x" :cy="p.y" :r="p.cur ? 5 : 3.6" :class="['trend-dot', {cur: p.cur}]"/>
                  <text :x="p.x" :y="p.y - 9" :class="['trend-lab', {cur: p.cur}]">{{ p.label }}</text>
                </g>
                <g class="trend-x">
                  <text v-for="t in monthTrend.xl" :key="'mx' + t.x" :x="t.x" :y="t.y" :class="['trend-xk', {cur: t.cur}]">{{ t.label }}</text>
                </g>
              </svg>
              </div>
              <div v-else class="db-empty">近 12 个月还没有评分记录</div>
            </div>
          </div>
        </div>

        <!-- 坚持情况 + 月评分构成（旧版完整卡片） -->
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

        <!-- 本月目标明细 + 近6月积分 -->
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

        <!-- 五维周评分：近 4 周 × 健康/学习工作/情绪/社交/财务 -->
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

        <!-- 年度打卡总览（含年份切换） -->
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

        <!-- 积分流水 -->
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

        <!-- 财务摘要 -->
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

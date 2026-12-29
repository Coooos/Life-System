/* templates/review.js — 复盘页（方案 A「评分台」：周评分 + 周复盘书写 + 近 8 周柱图；月总结 / 收支保留）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 2026-12-22 AABBB：复盘页排版落地为方案 A，数据全部走真实 computed / 既有方法。
 * 2026-12-26：底部独立「生活趣事」卡删除；「趣事」成为本周复盘 JOURNAL 的第 4 项（weekDraft.fun → weekSummaries[wk].fun）。
 * 2026-12-29：01 亮点 / 02 不足 / 03 下周 3 件事改为「三格清单」方案 A——每段固定 3 个单行格（weekDraft.slots.*），最多 3 条。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.review = `
    <section v-if="page==='review'" class="review-page">
      <!-- ============ 页头：kicker / 标题 / 副标题 / 周切换 / 保存 ============ -->
      <header class="rv-head">
        <div class="rv-head-main">
          <span class="rv-kicker">{{ wKey }} · {{ reviewWeekStartText }} – {{ reviewWeekEndText }} · 第 {{ reviewWeekNo }} 周</span>
          <h2 class="rv-title">复盘<span class="rv-cursor" aria-hidden="true">_</span></h2>
          <p class="rv-sub">本周已填 {{ weekDims.length - reviewMissingDims }} / {{ weekDims.length }} 个维度 · 保存后自动折算总分并更新月评分构成</p>
          <p v-if="weekTaskStats" class="rv-taskline">本周任务：已完成 {{ weekTaskStats.counts.done }} · 跳过 {{ weekTaskStats.counts.skipped }} · 改期 {{ weekTaskStats.counts.moved }} · 错过 {{ weekTaskStats.counts.missed }}</p>
        </div>
        <div class="rv-head-actions">
          <div class="rv-week-switch" role="group" aria-label="周切换">
            <button type="button" class="btn btn-sm rv-wbtn" @click="shiftW(-1)" aria-label="上一周">‹</button>
            <span class="rv-wlabel">{{ wKey }}</span>
            <button type="button" class="btn btn-sm rv-wbtn" @click="shiftW(1)" aria-label="下一周">›</button>
          </div>
          <button type="button" class="btn btn-primary" @click="saveWeek">保存本周</button>
        </div>
      </header>

      <!-- ============ 主体 12 栏：左 5 RUBRIC / 右 7 JOURNAL / 通栏 TREND ============ -->
      <div class="rv-grid" v-if="weekDraft">
        <!-- 左 5 列：本周评分 RUBRIC -->
        <section class="card rv-rubric">
          <div class="rv-card-head">
            <div class="rv-card-title"><b>本周评分</b><em>RUBRIC</em></div>
            <span class="rv-card-meta">{{ weekDims.length }} 维度 · 满分 10</span>
          </div>
          <div class="rv-ring-row">
            <div class="rv-ring">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="rv-ring-track" cx="60" cy="60" r="46"></circle>
                <circle class="rv-ring-val" :class="{'is-empty': reviewRingScore === null}" cx="60" cy="60" r="46" :stroke-dasharray="reviewRingDash"></circle>
              </svg>
              <div class="rv-ring-mid">
                <b>{{ reviewRingScore === null ? '—' : reviewRingScore.toFixed(1) }}</b>
                <span>折算总分</span>
              </div>
            </div>
            <div class="rv-ring-side">
              <div class="rv-side-item">
                <span class="rv-side-k">VS 上周</span>
                <span v-if="reviewScoreDelta !== null" class="rv-side-num" :class="{'is-up': reviewScoreDelta > 0, 'is-down': reviewScoreDelta < 0}">
                  {{ reviewScoreDelta > 0 ? '▲' : reviewScoreDelta < 0 ? '▼' : '＝' }} {{ Math.abs(reviewScoreDelta).toFixed(1) }}
                </span>
                <span v-else class="rv-side-num rv-side-empty">—</span>
              </div>
              <div class="rv-side-item">
                <span class="rv-side-k">上周分</span>
                <span class="rv-side-num">{{ previousWeekScore === null ? '—' : previousWeekScore.toFixed(1) }}</span>
              </div>
              <div class="rv-side-item">
                <span class="rv-side-k">本月均分</span>
                <span class="rv-side-num">{{ reviewMonthAvg === null ? '—' : reviewMonthAvg.toFixed(1) }}</span>
              </div>
            </div>
          </div>
          <div class="rv-dims">
            <div v-for="d in weekDims" :key="d" class="rv-dim">
              <span class="rv-dim-name">{{ d }}</span>
              <span class="rv-dots">
                <i v-for="n in 5" :key="n" class="rv-dot" :class="{on: (+weekDraft.dims[d] || 0) >= n}"
                   :title="'每格 2 分：' + n + ' 格 = ' + (n * 2) + ' 分'" @click="setDim(d, n)"></i>
              </span>
              <span class="rv-dim-val">{{ reviewDimScore(d) === null ? '—' : reviewDimScore(d) }}<small>/10</small></span>
            </div>
          </div>
          <p class="rv-weight-note">点圆点打分（每格 2 分）· 权重：{{ reviewWeightText }}</p>
        </section>

        <!-- 右 7 列：本周复盘 JOURNAL -->
        <section class="card rv-journal">
          <div class="rv-card-head">
            <div class="rv-card-title"><b>本周复盘</b><em>JOURNAL</em></div>
            <span class="rv-card-meta">字数 <b :class="{'rv-count-over': reviewJournalCount > 600}">{{ reviewJournalCount }}</b> / 600</span>
          </div>
          <div class="rv-j-sec">
            <div class="rv-j-sec-head">
              <label class="rv-j-label" for="rv-j-hl-1">01 · 亮点 WHAT WENT WELL</label>
              <span class="rv-j-count" :class="{ 'is-full': reviewSlotCounts.highlights === 3 }">已写 <b>{{ reviewSlotCounts.highlights }}</b> / 3 条</span>
            </div>
            <div class="rv-j-slots" id="rv-j-hl">
              <label v-for="(v, i) in weekDraft.slots.highlights" :key="i" class="rv-j-slot" :class="{ 'is-filled': (v || '').trim() }">
                <span class="rv-j-slot-no">{{ i + 1 }}</span>
                <input :id="'rv-j-hl-' + (i + 1)" type="text" :value="v" placeholder="写一条亮点…" autocomplete="off" spellcheck="false"
                  :aria-label="'亮点 第 ' + (i + 1) + ' 条'"
                  @input="setReviewSlot('highlights', i, $event.target.value)"
                  @keydown="onReviewSlotKeydown('highlights', i, $event)"
                  @paste="onReviewSlotPaste('highlights', i, $event)">
              </label>
            </div>
          </div>
          <div class="rv-j-sec">
            <div class="rv-j-sec-head">
              <label class="rv-j-label" for="rv-j-sc-1">02 · 不足 WHAT TO FIX</label>
              <span class="rv-j-count" :class="{ 'is-full': reviewSlotCounts.shortcomings === 3 }">已写 <b>{{ reviewSlotCounts.shortcomings }}</b> / 3 条</span>
            </div>
            <div class="rv-j-slots" id="rv-j-sc">
              <label v-for="(v, i) in weekDraft.slots.shortcomings" :key="i" class="rv-j-slot" :class="{ 'is-filled': (v || '').trim() }">
                <span class="rv-j-slot-no">{{ i + 1 }}</span>
                <input :id="'rv-j-sc-' + (i + 1)" type="text" :value="v" placeholder="写一条不足…" autocomplete="off" spellcheck="false"
                  :aria-label="'不足 第 ' + (i + 1) + ' 条'"
                  @input="setReviewSlot('shortcomings', i, $event.target.value)"
                  @keydown="onReviewSlotKeydown('shortcomings', i, $event)"
                  @paste="onReviewSlotPaste('shortcomings', i, $event)">
              </label>
            </div>
          </div>
          <div class="rv-j-sec">
            <div class="rv-j-sec-head">
              <label class="rv-j-label" for="rv-j-np-1">03 · 下周 3 件事 NEXT WEEK</label>
              <span class="rv-j-count" :class="{ 'is-full': reviewSlotCounts.nextPlan === 3 }">已写 <b>{{ reviewSlotCounts.nextPlan }}</b> / 3 条</span>
            </div>
            <div class="rv-j-slots" id="rv-j-np">
              <label v-for="(v, i) in weekDraft.slots.nextPlan" :key="i" class="rv-j-slot" :class="{ 'is-filled': (v || '').trim() }">
                <span class="rv-j-slot-no">{{ i + 1 }}</span>
                <input :id="'rv-j-np-' + (i + 1)" type="text" :value="v" placeholder="写一件下周要做的事…" autocomplete="off" spellcheck="false"
                  :aria-label="'下周计划 第 ' + (i + 1) + ' 条'"
                  @input="setReviewSlot('nextPlan', i, $event.target.value)"
                  @keydown="onReviewSlotKeydown('nextPlan', i, $event)"
                  @paste="onReviewSlotPaste('nextPlan', i, $event)">
              </label>
            </div>
          </div>
          <label class="rv-j-label" for="rv-j-fun">04 · 趣事 FUN MOMENTS</label>
          <textarea id="rv-j-fun" v-model="weekDraft.fun" class="rv-j-ta rv-j-ta-fun" rows="3" placeholder="本周发生的有趣、值得记住的小事…"></textarea>
          <div class="rv-j-footer" :class="{ 'is-override': weekDraft.override }">
            <div class="rv-auto">
              <span class="rv-auto-item">自动附带：完成 <b>{{ reviewAutoAttach.done === null ? '—' : reviewAutoAttach.done }}</b> 项</span>
              <span class="rv-auto-item">打卡 <b>{{ reviewAutoAttach.rateText }}</b></span>
              <span class="rv-auto-item">积分 <b>{{ reviewAutoAttach.pointText }}</b></span>
            </div>
            <div class="rv-j-actions">
              <label class="rv-override"><input type="checkbox" v-model="weekDraft.override">手动覆盖</label>
              <input v-if="weekDraft.override" type="number" min="0" max="10" step="0.1" v-model.number="weekDraft.total" class="rv-override-input" aria-label="总结分（0–10）">
              <span v-if="weekDraft.override" class="rv-override-unit">/ 10</span>
              <button v-if="weekDraft.override" type="button" class="btn btn-sm btn-ghost" @click="clearOverride">清除</button>
              <button type="button" class="btn btn-sm btn-ghost" @click="addReviewActions">下周计划转任务</button>
              <button type="button" class="btn btn-primary btn-sm" @click="saveWeek">保存本周</button>
            </div>
          </div>
        </section>

        <!-- 通栏：近 8 周评分 TREND -->
        <section class="card rv-trend-card">
          <div class="rv-card-head">
            <div class="rv-card-title"><b>近 8 周评分</b><em>TREND · {{ reviewTrendBars[0].label }} – {{ reviewTrendBars[7].label }}</em></div>
            <span class="rv-card-meta">均值 <b>{{ reviewTrendSummary.avg === null ? '—' : reviewTrendSummary.avg.toFixed(1) }}</b> · 最高 <b>{{ reviewTrendSummary.max === null ? '—' : reviewTrendSummary.max.toFixed(1) }}</b> · 本周 <b class="rv-cur">{{ reviewTrendSummary.cur === null ? '—' : reviewTrendSummary.cur.toFixed(1) }}</b></span>
          </div>
          <div class="rv-bars">
            <div v-for="b in reviewTrendBars" :key="b.key" class="rv-bar-col" :class="{on: b.cur, empty: b.score === null}">
              <span class="rv-bar-track">
                <span class="rv-bar-vv" v-if="b.score !== null" :style="{bottom: (reviewBarHeight(b.score) + 4) + 'px'}">{{ b.score.toFixed(1) }}</span>
                <i class="rv-bar-bx" :style="{height: reviewBarHeight(b.score) + 'px'}"></i>
              </span>
              <span class="rv-bar-ll">{{ b.label }}</span>
            </div>
          </div>
        </section>
      </div>

      <!-- ============ 评分趋势折线（既有 weekTrend / monthTrend，保留） ============ -->
      <section class="card rv-line-card">
        <div class="rv-card-head">
          <div class="rv-card-title"><b>评分趋势</b><em>WEEK / MONTH</em></div>
          <span class="rv-card-meta">近 8 周 · 近 12 月 · 无评分自动跳过</span>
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
                <linearGradient id="tgWR" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.30"/>
                  <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>
                </linearGradient>
              </defs>
              <g class="trend-grid">
                <line v-for="g in weekTrend.grid" :key="'wg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                <text v-for="g in weekTrend.grid" :key="'wt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
              </g>
              <path v-for="(a, i) in weekTrend.areas" :key="'wa' + i" :d="a" class="trend-area" fill="url(#tgWR)"/>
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
                <linearGradient id="tgMR" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--cyan)" stop-opacity="0.30"/>
                  <stop offset="100%" stop-color="var(--cyan)" stop-opacity="0.02"/>
                </linearGradient>
              </defs>
              <g class="trend-grid">
                <line v-for="g in monthTrend.grid" :key="'mg' + g.label" :x1="g.x1" :y1="g.y" :x2="g.x2" :y2="g.y"/>
                <text v-for="g in monthTrend.grid" :key="'mt' + g.label" :x="g.tx" :y="g.ty" class="trend-axis">{{ g.label }}</text>
              </g>
              <path v-for="(a, i) in monthTrend.areas" :key="'ma' + i" :d="a" class="trend-area" fill="url(#tgMR)"/>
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
      </section>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky"><ui-icon name="notebook-pen" /></span>本月总结</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftM(-1)">‹</button>
            <span class="switch-label">{{ mYM }}</span>
            <button class="btn btn-sm" @click="shiftM(1)">›</button>
          </div>
        </div>
        <div class="sum-grid">
          <div class="sum-col">
            <label class="sum-label">本月亮点</label>
            <textarea v-model="monthDraft.h" rows="4" placeholder="这个月做得好、值得记下来的…"></textarea>
          </div>
          <div class="sum-col">
            <label class="sum-label">不足与反思</label>
            <textarea v-model="monthDraft.s" rows="4" placeholder="哪里没做好、原因是什么…"></textarea>
          </div>
          <div class="sum-col">
            <label class="sum-label">下月计划</label>
            <textarea v-model="monthDraft.p" rows="4" placeholder="下个月要重点做什么…"></textarea>
          </div>
        </div>
        <div class="sum-foot">
          <label class="small">手动评分 <input v-model.number="monthDraft.score" type="number" min="0" max="10" step="0.1" placeholder="—" style="width:70px"> / 10</label>
          <button class="btn btn-primary" @click="saveMonthSummary">保存月总结</button>
          <button class="btn btn-ghost" @click="genMonthReport" :disabled="reportBusy">
            {{ reportBusy ? '生成中…' : '生成月度复盘报告（给 AI 评判）' }}
          </button>
          <span class="sum-hint">当月评分：<b style="color:var(--accent-deep)">{{ overview.score.toFixed(1) }}</b> / 10</span>
        </div>
      </div>

      <div class="card finance-card">
        <div class="card-title">
          <h3><span class="t-ico t-amber"><ui-icon name="wallet" /></span>每月收支 · {{ fYM }}</h3>
          <span class="muted small">总账 · 明细 · 预算 · 复盘</span>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftF(-1)" aria-label="上一月">‹</button>
            <span class="switch-label">{{ fYM }}</span>
            <button class="btn btn-sm" @click="shiftF(1)" aria-label="下一月">›</button>
          </div>
        </div>

        <!-- 收支总览 -->
        <div class="fin-overview">
          <div class="fin-ov fin-ov-in">
            <div class="fin-ov-top"><span class="fin-ov-ico">↓</span><span class="fin-ov-k">总收入</span></div>
            <div class="fin-ov-v">¥{{ finStats.inc.toFixed(2) }}</div>
            <div class="fin-ov-s">{{ inTxList.length }} 笔大额收入</div>
          </div>
          <div class="fin-ov fin-ov-out">
            <div class="fin-ov-top"><span class="fin-ov-ico">↑</span><span class="fin-ov-k">总支出</span></div>
            <div class="fin-ov-v">¥{{ finStats.out.toFixed(2) }}</div>
            <div class="fin-ov-s">{{ outTxList.length }} 笔大额支出</div>
          </div>
          <div class="fin-ov fin-ov-bal">
            <div class="fin-ov-top"><span class="fin-ov-ico">＝</span><span class="fin-ov-k">结余</span></div>
            <div class="fin-ov-v" :class="finStats.bal >= 0 ? 'pos' : 'neg'">¥{{ finStats.bal.toFixed(2) }}</div>
            <div class="fin-ov-s">预算剩余 {{ budgetLeft === null ? '未设置' : '¥' + budgetLeft.toFixed(2) }}</div>
          </div>
        </div>

        <!-- 预算进度 -->
        <div class="fin-budget" v-if="budgetLeft !== null">
          <div class="fin-budget-head">
            <span>月预算 <b>¥{{ (budgets[fYM] !== undefined ? budgets[fYM] : 0) }}</b></span>
            <span :class="finBudgetOver ? 'fin-budget-over' : 'fin-budget-ok'">{{ finBudgetOver ? '已超支 ¥' + Math.abs(budgetLeft).toFixed(2) : '剩余 ¥' + budgetLeft.toFixed(2) }}</span>
          </div>
          <div class="fin-budget-track"><i :class="{over: finBudgetOver}" :style="{width: finBudgetPct + '%'}"></i></div>
          <div class="fin-budget-sub">已支出 ¥{{ finStats.out.toFixed(2) }} · 已用 {{ finBudgetPct }}%</div>
        </div>

        <div class="finance-insight" :class="'insight-' + financeInsight.tone" role="status">
          <span class="insight-mark">{{ financeInsight.tone === 'danger' ? '!' : financeInsight.tone === 'warning' ? '△' : financeInsight.tone === 'positive' ? '✓' : 'i' }}</span>
          <div><b>{{ financeInsight.title }}</b><span>{{ financeInsight.text }}</span></div>
        </div>

        <div class="fin-sec">
          <div class="fin-sec-title"><span class="fin-sec-ico"><ui-icon name="notebook-pen" /></span>本月总账</div>
          <div class="ledger-form">
            <label>总收入 <input v-model.number="financeTotalInput.income" type="number" min="0" step="0.01" placeholder="例如 10000"></label>
            <label>总支出 <input v-model.number="financeTotalInput.expense" type="number" min="0" step="0.01" placeholder="例如 6500"></label>
            <label class="ledger-note">备注 <input v-model="financeTotalInput.note" placeholder="可选，例如含工资、房租等"></label>
            <button class="btn btn-primary" @click="saveFinanceTotals">保存总账</button>
          </div>
          <div class="small ledger-help">日常小额账单不用逐笔记，填好总账即可；下面的明细只记录值得复盘的大笔收支。</div>
        </div>

        <div class="fin-sec">
          <div class="fin-sec-title"><span class="fin-sec-ico"><ui-icon name="plus" /></span>记一笔大笔收支</div>
          <div class="form-row">
            <input v-model="tf.date" placeholder="YYYY-MM-DD" style="width:118px">
            <select v-model="tf.type" style="width:74px" @change="onTxTypeChange"><option value="out">支出</option><option value="in">收入</option></select>
            <select v-model="tf.category" style="width:106px"><option v-for="c in txCats()" :key="c" :value="c">{{ c }}</option></select>
            <input v-model.number="tf.amount" type="number" step="0.01" placeholder="金额" style="width:88px">
            <input v-model="tf.note" placeholder="备注" style="width:140px">
            <button class="btn btn-primary" @click="addTx">记一笔</button>
          </div>
        </div>

        <div class="fin-sec">
          <div class="fin-sec-title"><span class="fin-sec-ico"><ui-icon name="receipt" /></span>大笔收支明细<span class="fin-sec-count">{{ txList.length }} 笔</span></div>
          <div v-if="!txList.length" class="db-empty">本月还没有明细——先记一笔大额收支，或只填总账也够统计</div>
          <div v-for="t in txList" :key="t.id" class="tx-row">
            <span class="tx-date">{{ t.date }}</span>
            <span class="badge" :class="t.type === 'in' ? 'badge-done' : 'badge-undone'">{{ t.type === 'in' ? '收' : '支' }}</span>
            <span class="grow">{{ t.category }} <span class="small">{{ t.note }}</span></span>
            <span class="tx-amt" :class="t.type === 'in' ? 'in' : 'out'">{{ t.type === 'in' ? '+' : '-' }}¥{{ t.amount.toFixed(2) }}</span>
            <button class="btn btn-sm btn-danger" @click="removeTx(t.id)">✕</button>
          </div>
        </div>

        <div class="fin-sec">
          <div class="fin-sec-title"><span class="fin-sec-ico"><ui-icon name="trending-up" /></span>月预算</div>
          <div class="form-row">
            <input v-model="budgetInput" type="number" step="0.01" placeholder="预算金额" style="width:110px">
            <button class="btn btn-primary btn-sm" @click="setBudget">设置</button>
            <span class="small">当前预算 ¥{{ (budgets[fYM] !== undefined ? budgets[fYM] : '未设') }} · 输入 0 清除</span>
          </div>
        </div>

        <div class="fin-sec finance-month-review-card">
          <div class="fin-sec-title"><span class="fin-sec-ico"><ui-icon name="compass" /></span>本月财务复盘</div>
          <div class="sum-grid">
            <div class="sum-col"><label class="sum-label">本月值得保留的支出</label><textarea v-model="financeReviewDraft.highlights" rows="3" placeholder="哪些支出确实改善了生活或带来长期价值？"></textarea></div>
            <div class="sum-col"><label class="sum-label">本月需要修正的支出</label><textarea v-model="financeReviewDraft.shortcomings" rows="3" placeholder="哪些支出冲动、重复或回报不足？"></textarea></div>
            <div class="sum-col"><label class="sum-label">下月消费规则</label><textarea v-model="financeReviewDraft.nextPlan" rows="3" placeholder="给下个月写 1–3 条可执行规则…"></textarea></div>
          </div>
          <div class="sum-foot">
            <label class="small">财务自评分 <select v-model.number="financeReviewDraft.score"><option :value="null">未评分</option><option v-for="n in 10" :key="n" :value="n">{{ n }} / 10</option></select></label>
            <button class="btn btn-primary" @click="saveFinanceReview">保存财务复盘</button>
            <span class="sum-hint">复盘评分会记入积分；大额明细可点 ✕ 删除</span>
          </div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.review", ["ui.templates"], T.review);
})();

/* templates/review.js — 复盘页（周 / 月复盘 + 生活趣事）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.review = `
    <section v-if="page==='review'" class="review-page">
      <div class="card review-summary-card">
        <div class="review-summary-grid">
          <div class="rs-item">
            <b>{{ reviewSummary.score || '—' }}<small class="rs-max"> / 10</small></b>
            <span>本周评分 · {{ wKey }}</span>
            <span class="rs-sub">{{ reviewMissingDims ? '还有 ' + reviewMissingDims + ' 个维度待填' : '已填写' }}</span>
          </div>
          <div class="rs-item">
            <b>{{ monthSummaryScoreText }}</b>
            <span>本月总结 · {{ mYM }}</span>
            <span class="rs-sub">{{ monthSummaryDone ? '已填写' : '待填写' }}</span>
          </div>
        </div>
      </div>
      <div v-if="weekDraft" class="review-brief">
        <div class="review-brief-main">
          <span class="review-kicker">{{ wKey }} · {{ weekRange }} 起</span>
          <b>{{ weekSavedScore === null ? '还没有保存本周评分' : '本周已记录 ' + weekSavedScore.toFixed(1) + ' / 10' }}</b>
          <span v-if="reviewScoreDelta !== null" class="review-delta" :class="{'is-up': reviewScoreDelta > 0, 'is-down': reviewScoreDelta < 0}">
            较上周 {{ reviewScoreDelta > 0 ? '上升' : reviewScoreDelta < 0 ? '下降' : '持平' }} {{ Math.abs(reviewScoreDelta).toFixed(1) }} 分
          </span>
          <span v-else class="review-delta">填写并保存后即可看到周趋势</span>
          <span v-if="weekTaskStats && (weekTaskStats.counts.done || weekTaskStats.counts.skipped || weekTaskStats.counts.moved || weekTaskStats.counts.missed)"
                class="small" style="width:100%;color:var(--muted)">本周任务：已完成 {{ weekTaskStats.counts.done }} · 跳过 {{ weekTaskStats.counts.skipped }} · 改期 {{ weekTaskStats.counts.moved }} · 错过 {{ weekTaskStats.counts.missed }}</span>
        </div>
        <div class="review-brief-item">
          <b>{{ reviewMissingDims }}</b><span>个维度待填写</span>
        </div>
        <div class="review-brief-item">
          <b>{{ reviewPointReady ? '+' + reviewPointValue : '已获得' }}</b><span>{{ reviewPointReady ? '完成复盘可得积分' : '本周复盘积分' }}</span>
        </div>
      </div>
      <div class="card" v-if="weekDraft">
        <div class="card-title">
          <h3><span class="t-ico t-sky"><ui-icon name="clipboard-list" /></span>本周复盘</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftW(-1)">‹</button>
            <span class="switch-label">{{ wKey }}</span>
            <button class="btn btn-sm" @click="shiftW(1)">›</button>
          </div>
        </div>
        <div class="small" style="margin-bottom:8px">{{ weekRange }} 起 · 自动得分 <b style="color:var(--accent-deep)">{{ weekAuto === null ? '—' : '★ ' + weekAuto + ' / 10' }}</b> <span class="muted">（每颗星 2 分）</span></div>
        <div v-for="d in weekDims" :key="d" class="form-row" style="margin-bottom:8px">
          <label style="width:84px">{{ d }}</label>
          <div class="stars">
            <span v-for="n in 5" :key="n" class="star" :class="{on: (+weekDraft.dims[d]||0) >= n}" :title="'每颗星 2 分：' + n + ' 星 = ' + (n * 2) + ' 分'" @click="setDim(d, n)">★</span>
          </div>
          <span class="small" style="width:26px;text-align:right;color:var(--muted)" :title="'折合 10 分制'">{{ (+weekDraft.dims[d] || 0) * 2 || '—' }}</span>
        </div>
        <div class="form-row"><label>亮点</label><textarea v-model="weekDraft.highlights" placeholder="本周亮点" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>不足</label><textarea v-model="weekDraft.shortcomings" placeholder="本周不足" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>下周</label><textarea v-model="weekDraft.nextPlan" placeholder="下周计划" style="min-height:38px"></textarea></div>
        <div class="form-row">
          <label>总结分</label>
          <input type="checkbox" v-model="weekDraft.override" style="width:auto">
          <span class="small">手动覆盖</span>
          <input v-if="weekDraft.override" type="number" min="0" max="10" step="0.1" v-model.number="weekDraft.total" style="width:74px" aria-label="总结分（0–10）"><span v-if="weekDraft.override" class="small">/ 10</span>
          <button v-if="weekDraft.override" class="btn btn-sm btn-ghost" @click="clearOverride">清除</button>
          <button class="btn btn-sm btn-ghost" @click="addReviewActions">下周计划转任务</button>
          <button class="btn btn-primary btn-sm" style="margin-left:auto" @click="saveWeek">保存</button>
        </div>
      </div>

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
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftF(-1)" aria-label="上一月">‹</button>
            <span class="switch-label">{{ fYM }}</span>
            <button class="btn btn-sm" @click="shiftF(1)" aria-label="下一月">›</button>
          </div>
          <span class="muted small">总账 · 明细 · 预算 · 复盘</span>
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

      <div class="card fun-card">
        <div class="card-title">
          <h3><span class="t-ico t-rose"><ui-icon name="heart" /></span>生活趣事 <span class="muted small">{{ centerFunLabel }} · {{ centerFunTotal }} 条</span></h3>
          <div class="fun-quick-form">
            <button class="btn btn-sm btn-ghost" @click="toggleFunScope">{{ funScope==='all' ? '‹ 回到本月' : '查看全部' }}</button>
            <input v-model="ff.content" class="fun-input" placeholder="记一件今天值得记住的事…" @keyup.enter="addFun">
            <input v-model="ff.tags" class="fun-tags" placeholder="标签">
            <button class="btn btn-primary btn-sm" @click="addFun">记下</button>
          </div>
        </div>
        <div v-if="centerFunList.length" class="tl">
          <div v-for="e in centerFunList" :key="e.id" class="tl-node">
            <span class="tl-dot"></span>
            <div class="tl-body">
              <div class="tl-head">
                <span class="tl-date-pill">{{ e.date }}</span>
                <div class="tl-tools">
                  <button class="tl-del" title="编辑时间与内容" @click="startEditFun(e)">✎</button>
                  <button class="tl-del" title="删除" @click="removeFun(e.id)">✕</button>
                </div>
              </div>
              <div v-if="editingId===e.id" class="fun-edit-form">
                <input v-model="ed.date" type="date" class="fun-edit-date" aria-label="日期">
                <textarea v-model="ed.content" rows="2" class="fun-edit-content" placeholder="内容"></textarea>
                <input v-model="ed.tags" class="fun-edit-tags" placeholder="标签">
                <div class="fun-edit-actions">
                  <button class="btn btn-primary btn-sm" @click="saveEditFun">保存</button>
                  <button class="btn btn-sm btn-ghost" @click="cancelEditFun">取消</button>
                </div>
              </div>
              <div v-else class="tl-text">{{ e.content }}<template v-for="t in e.tags.split(',')" :key="t"><span v-if="t.trim()" class="tag">{{ t.trim() }}</span></template></div>
            </div>
          </div>
        </div>
        <div v-else class="empty-state">
          <span class="es-emoji es-rose"><ui-icon name="heart" /></span>
          <span class="es-title">{{ funScope==='all' ? '还没有趣事' : '这个月还没有趣事' }}</span>
          <span class="es-text">{{ funScope==='all' ? '遇到开心、值得回味的小事，随手记下来' : '上面记一条，或点「查看全部」回看以前' }}</span>
        </div>
        <div v-if="centerFunTotal > centerFunList.length" class="action-more">
          <template v-if="funScope==='all'">共 {{ centerFunTotal }} 条，这里显示最近 {{ centerFunList.length }} 条</template>
          <template v-else>本月共 {{ centerFunTotal }} 条，显示最近 5 条 · <button class="btn btn-sm btn-ghost" @click="toggleFunScope">查看全部</button></template>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.review", ["ui.templates"], T.review);
})();

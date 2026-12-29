/* templates/health.js — 健康页 · 方案 B「体检报告单」（2026-12-22 AABBB）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 结构：页头 + 12 栏 Bento（体重 / 本周训练 / 连续训练 / 体检指标 / 训练记录 / 伤病档案）
 *       + 下方「详细记录」区（体重折线·三围·明细、训练热力图·全量列表、体检 chips、伤病完整列表与全部表单）。
 * 所有既有 v-model 与方法绑定原样保留；Bento 派生数据来自 app-health.mixin.js 的 hr* computed/methods。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.health = `
    <section v-if="page==='health'" class="health-page">
      <!-- ============ 页头 ============ -->
      <header class="hr-head">
        <div class="hr-head-l">
          <span class="hr-kicker">HEALTH REPORT · {{ hrKickerDate }} · {{ hrMonthLabel }}</span>
          <h1 class="hr-title">健康<span class="hr-cursor">_</span></h1>
          <p class="hr-sub">一张体检单看懂 体重 / 训练 / 体检 / 伤病 · 更新于 {{ hrUpdatedAt }}</p>
        </div>
        <div class="hr-head-r">
          <button type="button" class="btn btn-sm" @click="hrExportReport">导出报告</button>
          <details class="hr-add">
            <summary class="btn btn-sm btn-primary">+ 记一笔</summary>
            <div class="hr-add-pop">
              <button type="button" @click="hrOpenForm('bm', $event)">体重</button>
              <button type="button" @click="hrOpenForm('wo', $event)">训练</button>
              <button type="button" @click="hrOpenForm('bc', $event)">体检</button>
              <button type="button" @click="hrOpenForm('inj', $event)">伤病</button>
              <button type="button" @click="hNutOpenIntake($event)">营养</button>
            </div>
          </details>
        </div>
      </header>

      <!-- ============ Bento 卡墙（12 栏） ============ -->
      <div class="hr-grid nut-four">
        <!-- 体重 WEIGHT c4 -->
        <section class="hr-card hr-c4">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>体重</b><em>WEIGHT</em></div>
            <span class="hr-ph-r">目标 <b>{{ hGoalKg ? hGoalKg.toFixed(1) : '—' }}</b> kg</span>
          </div>
          <div class="hr-bignum">{{ hLatest ? hLatest.weight : '—' }}<small>kg</small></div>
          <div class="hr-w-row">
            <div class="hr-ring" :class="{ 'is-empty': !hrWeightRing.hasGoal }">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="46" class="hr-ring-track"></circle>
                <circle cx="60" cy="60" r="46" class="hr-ring-val" :stroke-dasharray="289" :stroke-dashoffset="289 * (1 - hrWeightRing.pct / 100)"></circle>
              </svg>
              <div class="hr-ring-mid">
                <b>{{ hrWeightRing.center }}<template v-if="hrWeightRing.hasGoal">%</template></b>
                <span>{{ hrWeightRing.sub }}</span>
              </div>
            </div>
            <div class="hr-kv">
              <div class="hr-kvrow">
                <span>较上周</span>
                <b :class="hWeekDelta !== null && hWeekDelta < 0 ? 'hr-down' : (hWeekDelta > 0 ? 'hr-up' : '')">{{ hWeekDelta === null ? '—' : (hWeekDelta > 0 ? '▲ ' : (hWeekDelta < 0 ? '▼ ' : '')) + Math.abs(hWeekDelta) + ' kg' }}</b>
              </div>
              <div class="hr-kvrow">
                <span>距目标</span>
                <b>{{ hGoalGap === null ? '—' : (hGoalGap > 0 ? hGoalGap + ' kg' : '已达成') }}</b>
              </div>
              <div class="hr-kvrow">
                <span>BMI</span>
                <b>{{ hBmi === null ? '—' : hBmi }}{{ hBmiLabel ? ' · ' + hBmiLabel : '' }}</b>
              </div>
            </div>
          </div>
          <div class="hr-foot">{{ hrWeightFoot }}</div>
          <button type="button" class="hr-card-btn" @click="hrOpenForm('bm')">记体重 / 看明细</button>
        </section>

        <!-- 本周训练 TRAINING c4 -->
        <section class="hr-card hr-c4">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>本周训练</b><em>TRAINING</em></div>
            <span class="hr-ph-r">{{ hrWeekRange.start }} – {{ hrWeekRange.end }}</span>
          </div>
          <div class="hr-bignum">{{ hWeek.count }}<small>/ {{ hTarget }} 次</small></div>
          <div class="hr-slots">
            <div v-for="s in hrWeekSlots" :key="s.type" class="hr-slot" :class="{ on: s.done }">
              <b>{{ s.type }}{{ s.done ? ' ✓' : ' ○' }}</b>
              <span>{{ s.done ? s.date + ' · ' + s.minutes + '′' : '待完成' }}</span>
            </div>
          </div>
          <div class="hr-bar"><i :style="{ width: hWeekPct + '%' }"></i></div>
          <div class="hr-foot">{{ hrWeekHint }}</div>
          <button type="button" class="hr-card-btn" @click="hrOpenForm('wo')">记一次训练</button>
        </section>

        <!-- 连续训练 STREAK c4 -->
        <section class="hr-card hr-c4">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>连续训练</b><em>STREAK</em></div>
            <span class="hr-ph-r">{{ hrStreakRange }}</span>
          </div>
          <div class="hr-bignum">{{ hStreak }}<small>周</small></div>
          <div class="hr-wk12">
            <i v-for="c in hrStreakCells" :key="c.key" :class="c.state" :title="c.label + ' · ' + c.count + ' 次'"></i>
          </div>
          <div class="hr-wk-labels"><span>{{ hrStreakCells[0].label }}</span><span>{{ hrStreakCells[hrStreakCells.length - 1].label }}</span></div>
          <div class="hr-sep"></div>
          <div class="hr-kvrow hr-month-row"><span>本月</span><b>{{ hMonth.count }} 次 · {{ hMonth.minutes }} 分钟</b></div>
          <div class="hr-kvrow"><span>月目标</span><b class="hr-acc">已完成 {{ hrMonthGoalPct }}%</b></div>
        </section>

        <!-- 今日营养 NUTRITION c3（2026-12-29：只显示数字，不画进度条 / 圆环 / 百分比） -->
        <section class="hr-card hr-c3 hr-nut">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>今日营养</b><em>NUTRITION</em></div>
            <span class="hr-ph-r">{{ hrNut.dateShort }} · <b class="hr-acc hr-nut-phase" @click="hNutOpenFromMenu()" title="点这里切阶段 / 改目标">{{ hrNut.phaseShort }}</b></span>
          </div>
          <div class="hr-bignum">{{ hrNut.kcal }}<small>/ {{ hrNut.hasTarget ? hrNut.t.kcal : '—' }} kcal</small></div>
          <div class="nut-list">
            <div class="nut-li"><span>蛋白</span><b>{{ hrNut.p }} <i>/ {{ hrNut.hasTarget ? hrNut.t.p : '—' }} g</i></b></div>
            <div class="nut-li"><span>碳水</span><b>{{ hrNut.c }} <i>/ {{ hrNut.hasTarget ? hrNut.t.c : '—' }} g</i></b></div>
            <div class="nut-li"><span>脂肪</span><b>{{ hrNut.f }} <i>/ {{ hrNut.hasTarget ? hrNut.t.f : '—' }} g</i></b></div>
            <div class="nut-li">
              <span>饮水
                <span class="nut-quick">
                  <button type="button" class="nut-chip" @click="hNutAddWater(250)">+250</button>
                  <button type="button" class="nut-chip" @click="hNutAddWater(500)">+500</button>
                </span>
              </span>
              <b>{{ hrNut.waterL }} <i>/ {{ hrNut.hasTarget ? hrNut.targetWaterL : '—' }} L</i></b>
            </div>
          </div>
          <div class="nut-actions">
            <button type="button" class="hr-card-btn" @click="hNutOpenIntake()">记一笔</button>
            <button type="button" class="hr-card-btn" @click="hNutOpenTarget()">改目标</button>
          </div>
        </section>

        <!-- 体检指标 VITALS c5 -->
        <section class="hr-card hr-c5">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>体检指标</b><em>VITALS</em></div>
            <span class="hr-ph-r" v-if="hCheck.last">{{ hCheck.last.slice(0, 7) }} · <b :class="hCheck.status === 'ok' ? 'hr-acc' : 'hr-amber'">{{ hCheckStatus.txt }}</b></span>
            <span class="hr-ph-r" v-else>暂无记录</span>
          </div>
          <div v-if="hrVitals" class="hr-vtiles">
            <div v-for="(v, i) in hrVitals" :key="i" class="hr-vtile">
              <span class="hr-vk">{{ v.k }}</span>
              <b>{{ v.v }}<small v-if="v.small">{{ v.small }}</small></b>
            </div>
          </div>
          <!-- Bento 只留一行摘要+入口；完整说明与表单只在下方的「体检指标」详情卡里（2026-12-26 审查去重） -->
          <div v-else class="hr-empty hr-empty-compact">
            <span class="hr-empty-t">还没有体检指标</span>
            <span class="hr-empty-s">下方「体检指标」里可以一次添加尿酸、血脂、肝功等多项</span>
            <button type="button" class="btn btn-sm btn-primary" @click="hrOpenForm('bc')">+ 添加体检指标</button>
          </div>
        </section>

        <!-- 训练记录 LOG c7 -->
        <section class="hr-card hr-c7">
          <div class="hr-ph">
            <div class="hr-ph-t"><b>训练记录</b><em>LOG</em></div>
            <span class="hr-ph-r">最近 3 次 · 共 {{ hWorkouts.length }} 次</span>
          </div>
          <div class="hr-log-grid">
            <div class="hr-log-left">
              <div v-for="(w, i) in hrRecent3" :key="w.id" class="hr-rec-row">
                <span class="hr-chip" :class="'hr-chip-' + (i % 3)">{{ w.type }}</span>
                <b class="hr-rec-note" :class="{ empty: !w.note }">{{ w.note || '未填备注' }}</b>
                <span class="hr-rec-meta">{{ (w.date || '').slice(5) }} · {{ w.minutes }}′</span>
              </div>
              <div v-if="!hrRecent3.length" class="hr-empty-inline">还没有训练记录，点右上角「+ 记一笔」开始</div>
            </div>
            <div class="hr-log-right">
              <span class="hr-dist-k">部位分布 · 近 30 天</span>
              <template v-if="hrTypeDist.length">
                <div v-for="d in hrTypeDist" :key="d.type" class="hr-dist">
                  <div class="hr-dist-head"><span>{{ d.type }}</span><span class="hr-dist-num">{{ d.count }} 次 · {{ d.pct }}%</span></div>
                  <div class="hr-bar hr-bar-sm"><i :class="d.color" :style="{ width: d.pct + '%' }"></i></div>
                </div>
              </template>
              <div v-else class="hr-empty-inline">近 30 天暂无训练</div>
            </div>
          </div>
          <button type="button" class="hr-card-btn" @click="hrOpenForm('wo')">记一次训练</button>
        </section>

        <!-- 伤病档案 c12 通栏 -->
        <section class="hr-card hr-c12">
          <div class="hr-injury">
            <div class="hr-injury-main" v-if="hrInjuryHero">
              <span class="hr-chip" :class="hrInjuryHero.state === 'recovered' ? 'hr-chip-0' : 'hr-chip-warn'">{{ hrInjuryHero.chip }}</span>
              <b class="hr-injury-part">{{ hrInjuryHero.part }}</b>
              <span class="hr-injury-range">{{ hrInjuryHero.range }} · {{ hrInjuryHero.dayText }}</span>
            </div>
            <div class="hr-injury-main" v-else>
              <span class="hr-chip">暂无伤病记录</span>
              <span class="hr-injury-range">旧伤复发时记一条，能看出诱因与恢复需要几天</span>
            </div>
            <div class="hr-injury-side">
              <span class="hr-chip hr-chip-plain" v-if="hrLatestWorkout && hrLatestWorkout.date">最近训练 {{ (hrLatestWorkout.date || '').slice(5) }} {{ hrLatestWorkout.type }} {{ hrLatestWorkout.minutes }}′</span>
              <span class="hr-chip" :class="hInjury.active.length ? 'hr-chip-warn' : 'hr-chip-plain'">进行中伤病 {{ hInjury.active.length }} 项</span>
              <button type="button" class="btn btn-sm" @click="hrOpenForm('inj')">记伤病</button>
            </div>
          </div>
        </section>
      </div>

      <!-- ============ 详细记录区（保留全部既有功能） ============ -->
      <div class="hr-detail">
        <h2 class="hr-detail-title">详细记录 · 曲线 / 三围 / 明细 / 全部录入</h2>

        <!-- 身体数据 -->
        <div class="card hr-dcard">
          <div class="card-title">
            <h3><span class="t-ico t-sky"><ui-icon name="heart" /></span>身体数据</h3>
            <div class="shop-tools">
              <label class="h-field">身高 <input v-model.number="hHeight" type="number" min="0" max="250" @change="saveHealthSettings"> cm</label>
              <label class="h-field">目标 <input v-model.number="hGoal" type="number" min="0" max="300" @change="saveHealthSettings"> kg</label>
              <button class="btn btn-sm btn-primary" @click="toggleHForm('bm')"><ui-icon name="plus" /> 记录体重</button>
            </div>
          </div>

          <div v-if="hForm==='bm'" class="h-form" data-form="bm">
            <div class="form-row">
              <label>日期</label><input v-model="bmDraft.date" type="date">
              <label>体重</label><input v-model="bmDraft.weight" type="number" step="0.1" placeholder="78.0" style="width:92px">
              <label>体脂</label><input v-model="bmDraft.bodyFat" type="number" step="0.1" placeholder="可选" style="width:84px">
            </div>
            <div class="form-row">
              <label>胸围</label><input v-model="bmDraft.chest" type="number" step="0.1" placeholder="可选" style="width:84px">
              <label>腰围</label><input v-model="bmDraft.waist" type="number" step="0.1" placeholder="可选" style="width:84px">
              <label>臀围</label><input v-model="bmDraft.hip" type="number" step="0.1" placeholder="可选" style="width:84px">
              <span class="h-hint-inline">cm，量一个也能存</span>
            </div>
            <div class="form-row">
              <label>备注</label><input v-model="bmDraft.note" placeholder="可选：空腹 / 训练后 / 水肿" style="flex:1;min-width:200px" @keyup.enter="addBodyMetric">
              <button class="btn btn-primary btn-sm" @click="addBodyMetric"><ui-icon name="save" /> 保存</button>
              <button class="btn btn-sm btn-ghost" @click="hForm=''">取消</button>
            </div>
            <div class="h-hint">同一天再记一次会覆盖，不会多出一条；体重积分每天只发一次。三围会带出上次的值，只改变了的那个。</div>
          </div>

          <div class="health-body-grid">
            <div class="health-body-left">
              <div v-if="hLatest" class="h-bignum">
                <b>{{ hLatest.weight }}</b><span>kg</span>
                <div class="h-bignum-sub">
                  <template v-if="hGoalGap !== null">距目标 {{ hGoalKg }} kg <b :class="hGoalGap > 0 ? 'h-down' : 'h-up'">{{ hGoalGap > 0 ? '还差 ' + hGoalGap : '已达成' }}</b></template>
                  <template v-else>在右上角填身高与目标体重，就能算 BMI 与差距</template>
                </div>
                <div v-if="hBand && hBand.fast" class="h-warn">
                  一周{{ hBand.dir === 'up' ? '涨' : '掉' }}了 {{ Math.abs(hWeekDelta) }} kg，超过体重的 {{ hBand.limit }} kg/周，留意是不是掉太快
                </div>
              </div>
              <div v-else class="empty-state h-empty">
                <span class="es-emoji es-blue"><ui-icon name="heart" /></span>
                <span class="es-title">先记第一条体重</span>
                <span class="es-text">一天一条，两周后就能看出趋势</span>
              </div>
            </div>

            <div class="health-body-right">
              <svg v-if="hChart" class="h-spark" :viewBox="'0 0 ' + hChart.W + ' ' + hChart.H" preserveAspectRatio="none" role="img" aria-label="体重趋势">
                <defs>
                  <linearGradient id="h-spark-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity=".22" />
                    <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <polygon :points="hChart.area" fill="url(#h-spark-fill)" />
                <polyline :points="hChart.pts" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              </svg>
              <div v-else-if="hLatest" class="h-chart-empty">再记一条就有折线 <span class="small">当前 1 条</span></div>
              <div v-if="hChart" class="h-chart-axis">
                <span>{{ hChart.first.date }}</span>
                <span class="small">{{ hChart.first.weight }} → {{ hChart.last.weight }} kg</span>
                <span>{{ hChart.last.date }}</span>
              </div>
            </div>
          </div>

          <!-- 三围：各列独立算「最近一次 vs 最早一次」，缺的列不占位 -->
          <div v-if="hGirth.chest || hGirth.waist || hGirth.hip" class="h-girth">
            <div v-for="g in [['chest','胸围'],['waist','腰围'],['hip','臀围']]" v-show="hGirth[g[0]]" :key="g[0]" class="h-girth-item">
              <span class="h-girth-k">{{ g[1] }}</span>
              <span class="h-girth-v">{{ hGirth[g[0]].now }}<i>cm</i></span>
              <span class="h-girth-d" :class="hGirth[g[0]].delta < 0 ? 'h-down' : (hGirth[g[0]].delta > 0 ? 'h-up' : '')">
                {{ hGirth[g[0]].count > 1 ? (hGirth[g[0]].delta > 0 ? '+' : '') + hGirth[g[0]].delta + ' cm' : '首次' }}
              </span>
              <span class="h-girth-d-sub">{{ hGirth[g[0]].date }}</span>
            </div>
          </div>

          <div v-if="hMetrics.length" class="h-list">
            <div v-for="m in hMetrics" :key="m.id" class="h-row">
              <span class="h-row-date">{{ m.date }}</span>
              <span class="h-row-main">{{ m.weight }} kg</span>
              <span class="h-row-sub">{{ m.bodyFat ? '体脂 ' + m.bodyFat + '%' : '' }}{{ m.chest ? ' · 胸 ' + m.chest : '' }}{{ m.waist ? ' · 腰 ' + m.waist : '' }}{{ m.hip ? ' · 臀 ' + m.hip : '' }}</span>
              <span class="h-row-note">{{ m.note }}</span>
              <button class="btn btn-xs btn-ghost" title="删除这条" @click="removeBodyMetric(m)"><ui-icon name="trash-2" /></button>
            </div>
          </div>
        </div>

        <!-- AI 体型提示词（方案 A：本地拼提示词，复制去豆包等 AI，不调模型） -->
        <div class="card hr-dcard hr-ai" id="hr-ai">
          <div class="card-title">
            <h3><span class="t-ico t-sky"><ui-icon name="sparkles" /></span>AI 体型提示词</h3>
            <div class="shop-tools">
              <span class="small">本地拼好 4 段提示词 · 粘贴到豆包等 AI 用</span>
              <button class="btn btn-sm btn-primary" @click="toggleHForm('dims')"><ui-icon name="plus" /> 围度档案</button>
            </div>
          </div>

          <div v-if="hForm==='dims'" class="h-form" data-form="dims">
            <div class="form-row">
              <label>性别</label>
              <select v-model="dimsDraft.gender" style="width:72px"><option value="male">男</option><option value="female">女</option></select>
              <span class="h-hint-inline">身高取右上角身高（{{ hHeightCm || '未填' }} cm），体重 / 体脂取最近一条体重记录，会自动带上</span>
            </div>
            <div class="form-row hr-ai-dimrow">
              <label v-for="f in hDimFields" :key="f.key" class="hr-ai-dimf">
                <span>{{ f.label }}</span>
                <input v-model="dimsDraft[f.key]" type="number" step="0.1" min="0" placeholder="—">
                <em>cm</em>
              </label>
            </div>
            <div class="form-row">
              <button class="btn btn-primary btn-sm" @click="saveBodyDims"><ui-icon name="save" /> 保存围度档案</button>
              <button class="btn btn-sm btn-ghost" @click="hForm=''">取消</button>
              <span class="h-hint-inline">量一次存着就行；只填量过的项，空着的不会写进提示词</span>
            </div>
          </div>

          <template v-if="hBodyPrompts.ready">
            <div class="hr-ai-meta">
              <span class="hr-chip hr-chip-plain">{{ hDims.gender === 'female' ? '女性' : '男性' }}</span>
              <span class="hr-chip hr-chip-0">已填 {{ hBodyPrompts.count }} 项数据</span>
              <span class="small" v-if="hDims.updatedAt">围度档案更新于 {{ hDims.updatedAt }}</span>
              <span class="hr-ai-spacer"></span>
              <button class="btn btn-sm btn-primary" @click="copyAiText(hBodyPrompts.fullText, '4 段提示词')"><ui-icon name="copy" /> 复制全部提示词</button>
            </div>
            <div class="hr-ai-grid">
              <div v-for="(p, i) in hBodyPrompts.prompts" :key="p.key" class="hr-ai-prompt">
                <div class="hr-ai-prompt-h">
                  <b><i>{{ i + 1 }}</i>{{ p.title }}</b>
                  <button class="btn btn-xs" @click="copyAiText(p.text, p.title)"><ui-icon name="copy" /> 复制</button>
                </div>
                <p class="hr-ai-prompt-t">{{ p.text }}</p>
              </div>
            </div>
            <div class="h-hint">每段都自带数据行，单独复制出去就能用；石膏模特图需要生图模型，其余三段发给豆包等对话 AI 即可。AI 的回复可以贴在下面存起来。</div>
          </template>
          <div v-else class="hr-empty">
            <span class="hr-empty-t">先填一份围度档案</span>
            <span class="hr-empty-s">头围、颈围、肩宽、胸围、腰围、臀围、腿围、臂长这些，量一次存着；身高、体重、体脂会自动带上。至少填 1 项围度就能生成提示词。</span>
            <button class="btn btn-sm btn-primary" @click="toggleHForm('dims')"><ui-icon name="plus" /> 填写围度档案</button>
          </div>

          <div class="hr-ai-paste">
            <div class="hr-ai-paste-h">
              <b>把 AI 回复存进来</b>
              <select v-model="reportDraft.kind" class="hr-ai-kind" aria-label="回复分类"><option v-for="k in hReportKinds" :key="k">{{ k }}</option></select>
            </div>
            <textarea v-model="reportDraft.content" rows="3" placeholder="把豆包等 AI 的回复整段贴在这里，保存后存进本机数据库，不联网"></textarea>
            <div class="hr-ai-paste-f">
              <span class="small">{{ hBodyReports.length ? '已存 ' + hBodyReports.length + ' 条' : '还没有存档' }}</span>
              <button class="btn btn-sm btn-primary" @click="saveBodyReport"><ui-icon name="save" /> 保存回复</button>
            </div>
          </div>

          <div v-if="hBodyReports.length" class="h-list hr-ai-reports">
            <div v-for="r in hBodyReports" :key="r.id" class="hr-ai-report">
              <div class="h-row">
                <span class="h-row-date">{{ r.date }}</span>
                <span class="badge badge-active h-badge">{{ r.kind }}</span>
                <span class="h-row-note">{{ hrReportPreview(r.content) }}</span>
                <button class="btn btn-xs" @click="toggleBodyReport(r.id)">{{ hReportOpenId === r.id ? '收起' : '查看' }}</button>
                <button class="btn btn-xs btn-ghost" title="删除这条" @click="removeBodyReport(r)"><ui-icon name="trash-2" /></button>
              </div>
              <pre v-if="hReportOpenId === r.id" class="hr-ai-report-full">{{ r.content }}</pre>
            </div>
          </div>
        </div>

        <!-- 训练 -->
        <div class="card hr-dcard">
          <div class="card-title">
            <h3><span class="t-ico t-green"><ui-icon name="flame" /></span>训练</h3>
            <div class="shop-tools">
              <span class="small">周目标 {{ hTarget }} 次 · 每次 +{{ hWorkoutPts }} 分 · 达标 +{{ hWeekPts }} 分</span>
              <button class="btn btn-sm btn-primary" @click="toggleHForm('wo')"><ui-icon name="plus" /> 记一次训练</button>
            </div>
          </div>

          <div v-if="hForm==='wo'" class="h-form" data-form="wo">
            <div class="form-row">
              <label>日期</label><input v-model="woDraft.date" type="date">
              <label>类型</label>
              <select v-model="woDraft.type" style="width:96px"><option v-for="t in hTypes" :key="t">{{ t }}</option></select>
              <label>时长</label><input v-model.number="woDraft.minutes" type="number" min="1" max="600" style="width:80px"> 分钟
              <label>强度</label><input v-model.number="woDraft.rpe" type="number" min="1" max="10" style="width:70px"> RPE
            </div>
            <div class="form-row">
              <label>一句话</label><input v-model="woDraft.note" placeholder="例：深蹲 70kg×5×5，卧推 60kg 做组，右踝没不适" style="flex:1;min-width:260px" @keyup.enter="addWorkout">
              <button class="btn btn-primary btn-sm" @click="addWorkout"><ui-icon name="save" /> 保存</button>
              <button class="btn btn-sm btn-ghost" @click="hForm=''">取消</button>
            </div>
            <div class="h-hint">类型与时长默认沿用上一次，改一个数字就能存；动作明细写进「一句话」就够了。</div>
          </div>

          <div v-if="hWorkouts.length" class="h-heat">
            <div class="h-heat-head">
              <span class="h-heat-sum">近一年 <b>{{ hHeat.total }}</b> 次训练 · <b>{{ hHeat.activeDays }}</b> 天</span>
              <span class="h-heat-legend">少
                <i class="h-heat-cell lv0"></i><i class="h-heat-cell lv1"></i><i class="h-heat-cell lv2"></i><i class="h-heat-cell lv3"></i> 多
              </span>
            </div>
            <div class="h-heat-scroll">
              <div class="h-heat-inner" role="img" aria-label="近一年训练热力图">
                <div class="h-heat-row">
                  <span class="h-heat-daylab"></span>
                  <div class="h-heat-months">
                    <span v-for="m in hHeat.months" :key="m.col" :style="{ gridColumnStart: m.col + 1 }">{{ m.label }}</span>
                  </div>
                </div>
                <div class="h-heat-row">
                  <div class="h-heat-days"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>
                  <div class="h-heat-grid">
                    <template v-for="col in hHeat.cols" :key="col[0].date">
                      <i v-for="d in col" :key="d.date" class="h-heat-cell"
                         :class="['lv' + d.level, { future: d.future, today: d.date === hToday }]"
                         :title="d.date + (d.count ? ' · ' + d.count + ' 次 · ' + d.minutes + ' 分钟' : ' · 没有训练')"></i>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-if="!hWorkouts.length" class="empty-state">
            <span class="es-emoji es-blue"><ui-icon name="flame" /></span>
            <span class="es-title">还没有训练记录</span>
            <span class="es-text">每次练完补一句话，周次数和积分会自动算</span>
          </div>
          <div v-else class="h-list">
            <div v-for="w in hWorkouts" :key="w.id" class="h-row">
              <span class="h-row-date">{{ w.date }}</span>
              <span class="badge badge-active h-badge">{{ w.type }}</span>
              <span class="h-row-main">{{ w.minutes }} 分钟</span>
              <span class="h-row-sub">{{ w.rpe ? 'RPE ' + w.rpe : '' }}</span>
              <span class="h-row-note">{{ w.note }}</span>
              <button class="btn btn-xs btn-ghost" title="删除这次训练" @click="removeWorkout(w)"><ui-icon name="trash-2" /></button>
            </div>
          </div>
        </div>

        <!-- 体检 -->
        <div class="card hr-dcard">
          <div class="card-title">
            <h3><span class="t-ico t-amber"><ui-icon name="clipboard-list" /></span>体检指标</h3>
            <div class="shop-tools">
              <span class="badge" :class="hCheckStatus.cls">{{ hCheckStatus.txt }}</span>
              <span class="small">{{ hCheck.next ? '下次复检 ' + hCheck.next : '按年复检' }}</span>
              <button class="btn btn-sm btn-primary" @click="toggleHForm('bc')"><ui-icon name="plus" /> 加一项</button>
            </div>
          </div>

          <div v-if="hForm==='bc'" class="h-form" data-form="bc">
            <div class="form-row">
              <label>日期</label><input v-model="bcDraft.date" type="date">
              <label>指标</label><input v-model="bcDraft.label" placeholder="尿酸" style="width:110px">
              <label>数值</label><input v-model="bcDraft.value" type="number" step="0.01" placeholder="420" style="width:92px">
              <label>单位</label><input v-model="bcDraft.unit" placeholder="μmol/L" style="width:96px">
              <label>参考</label><input v-model="bcDraft.ref" placeholder="<420" style="width:96px">
              <button class="btn btn-primary btn-sm" @click="addBodyCheck"><ui-icon name="save" /> 添加</button>
              <button class="btn btn-sm btn-ghost" @click="hForm=''">完成</button>
            </div>
            <div class="h-hint">一次体检的多个指标用同一个日期连着加，会归成同一次体检；每次体检 +{{ hCheckupPts }} 分（每年最早一次有效），按时复检再 +{{ hCheckupOnTimePts }} 分。</div>
          </div>

          <div v-if="!hCheck.items.length" class="empty-state">
            <span class="es-emoji es-warm"><ui-icon name="clipboard-list" /></span>
            <span class="es-title">还没有体检指标</span>
            <span class="es-text">把尿酸、血脂、肝功这类常年要看的值存下来，就不用来回翻报告</span>
          </div>
          <div v-else class="h-chips">
            <div v-for="c in hCheck.items" :key="c.id" class="h-chip">
              <span class="h-chip-k">{{ c.label }}</span>
              <span class="h-chip-v">{{ c.value === null ? '—' : c.value }}<i v-if="c.unit">{{ c.unit }}</i></span>
              <span v-if="c.ref" class="h-chip-ref">参考 {{ c.ref }}</span>
              <button class="btn btn-xs btn-ghost" title="删除这项" @click="removeBodyCheck(c)"><ui-icon name="trash-2" /></button>
            </div>
          </div>
          <div v-if="hCheck.last" class="h-hint">下面是最近一次（{{ hCheck.last }}）的指标；改到新日期就等于开始新的一次体检。</div>
        </div>

        <!-- 伤病 -->
        <div class="card hr-dcard">
          <div class="card-title">
            <h3><span class="t-ico t-rose"><ui-icon name="heart" /></span>伤病记录</h3>
            <div class="shop-tools">
              <span class="small">同一部位记多次 = 复发历史</span>
              <button class="btn btn-sm btn-primary" @click="toggleHForm('inj')"><ui-icon name="plus" /> 记一次</button>
            </div>
          </div>

          <div v-if="hForm==='inj'" class="h-form" data-form="inj">
            <div class="form-row">
              <label>部位</label><input v-model="injDraft.part" placeholder="右踝" style="width:110px">
              <label>开始</label><input v-model="injDraft.startedDate" type="date">
              <label>严重</label><input v-model.number="injDraft.severity" type="number" min="1" max="5" style="width:64px"> / 5
              <label>诱因</label><input v-model="injDraft.cause" placeholder="例：打球落地不稳" style="flex:1;min-width:180px" @keyup.enter="addInjury">
              <button class="btn btn-primary btn-sm" @click="addInjury"><ui-icon name="save" /> 记录</button>
              <button class="btn btn-sm btn-ghost" @click="hForm=''">取消</button>
            </div>
          </div>

          <div v-if="!hInjury.active.length && !hInjury.recovered.length" class="empty-state">
            <span class="es-emoji es-rose"><ui-icon name="heart" /></span>
            <span class="es-title">没有伤病记录</span>
            <span class="es-text">旧伤复发时记一条，能看出诱因与恢复需要几天</span>
          </div>

          <div v-if="hInjury.active.length" class="h-list">
            <div v-for="x in hInjury.active" :key="x.id" class="h-row">
              <span class="badge badge-undone h-badge">恢复中</span>
              <span class="h-row-main">{{ x.part }}</span>
              <span class="h-row-sub">第 {{ x.dayNo }} 天 · 严重 {{ x.severity }}/5 · 第 {{ x.recurrences }} 次</span>
              <span class="h-row-note">{{ x.cause }}</span>
              <button class="btn btn-xs" @click="endInjury(x)">已恢复</button>
              <button class="btn btn-xs btn-ghost" title="删除这条" @click="removeInjury(x)"><ui-icon name="trash-2" /></button>
            </div>
          </div>

          <div v-if="hInjuryDone.length" class="h-list h-list-done">
            <div v-for="x in hInjuryDone" :key="x.id" class="h-row">
              <span class="badge badge-done h-badge">已恢复</span>
              <span class="h-row-main">{{ x.part }}</span>
              <span class="h-row-sub">{{ x.startedDate }} → {{ x.endedDate }} · {{ x.days === 0 ? '当天恢复' : x.days + ' 天' }} · 第 {{ x.recurrences }} 次</span>
              <span class="h-row-note">{{ x.cause }}</span>
              <button class="btn btn-xs btn-ghost" title="删除这条" @click="removeInjury(x)"><ui-icon name="trash-2" /></button>
            </div>
          </div>
        </div>
      </div>

      <!-- ============ 每日营养弹层：记一笔 / 改目标 ============ -->
      <div v-if="hNutModal" class="overlay" @click.self="hNutClose">
        <!-- 记一笔：一天一条总账，可补记任意日期 -->
        <div v-if="hNutModal==='intake'" class="modal nut-modal" role="dialog" aria-modal="true" aria-label="记一笔营养">
          <div class="modal-head">
            <h3>记一笔 · 每日营养</h3>
            <button class="close-x" aria-label="关闭" @click="hNutClose">✕</button>
          </div>
          <div class="nut-field-row">
            <label>日期</label>
            <input type="date" v-model="hNutDraft.date">
            <span class="hint">补记就改日期；同一天再存会覆盖</span>
          </div>
          <div class="nut-grid4">
            <label>蛋白（g）<input type="number" min="0" step="1" v-model.number="hNutDraft.protein"></label>
            <label>碳水（g）<input type="number" min="0" step="1" v-model.number="hNutDraft.carbs"></label>
            <label>脂肪（g）<input type="number" min="0" step="1" v-model.number="hNutDraft.fat"></label>
            <label>饮水（ml）<input type="number" min="0" step="50" v-model.number="hNutDraft.water"></label>
          </div>
          <div class="nut-kcal-line">热量 <b>{{ hNutDraftKcal }}</b> kcal <span class="hint">= 蛋白×4 + 碳水×4 + 脂肪×9（自动算，不用填）</span></div>
          <div class="nut-quick-line">
            <span>快捷加一笔</span>
            <input type="number" min="0" placeholder="蛋白" v-model.number="hNutQuick.protein"> g
            <input type="number" min="0" placeholder="碳水" v-model.number="hNutQuick.carbs"> g
            <input type="number" min="0" placeholder="脂肪" v-model.number="hNutQuick.fat"> g
            <button type="button" class="btn btn-sm" @click="hNutQuickApply">加到上面</button>
          </div>
          <div class="confirm-actions">
            <button type="button" class="btn btn-ghost" @click="hNutZeroDraft">清零</button>
            <span class="nut-spacer"></span>
            <button type="button" class="btn btn-ghost" @click="hNutClose">取消</button>
            <button type="button" class="btn btn-primary" @click="hNutSaveIntake">保存</button>
          </div>
        </div>

        <!-- 改目标：减脂 / 维持 / 增肌三套；手改过的项锁住，没改的跟体重自动更新 -->
        <div v-else class="modal nut-modal" role="dialog" aria-modal="true" aria-label="定营养目标">
          <div class="modal-head">
            <h3>营养目标 · 按身体数据算</h3>
            <button class="close-x" aria-label="关闭" @click="hNutClose">✕</button>
          </div>
          <div class="nut-phase-row">
            <button v-for="p in hNutPhaseList" :key="p.key" type="button" class="btn btn-sm" :class="{ 'btn-primary': hNutTarget.phase === p.key }" @click="hNutPickPhase(p.key)">{{ p.label }}</button>
          </div>
          <div class="nut-auto-line">
            <template v-if="hNutTarget.hasAuto">按 {{ hrNutBodyText }} 算：基础代谢 {{ hNutTarget.bmr }} · 每日消耗 {{ hNutTarget.tdee }} kcal。没手改的项会随体重自动更新。</template>
            <template v-else>先在「身体数据」里填身高并记一条体重，才能按身体数据算目标（现在可以先手动填）。</template>
          </div>
          <div class="nut-tf-row">
            <label>热量 kcal <button v-if="hNutTarget.manual.kcal" type="button" class="nut-manual-pill" @click="hNutResetField('kcal')">手改 ↺</button></label>
            <input type="number" min="0" step="10" :value="hNutTarget.kcal" @input="hNutEditField('kcal', $event.target.value)">
          </div>
          <div class="nut-tf-row">
            <label>蛋白 g <button v-if="hNutTarget.manual.p" type="button" class="nut-manual-pill" @click="hNutResetField('p')">手改 ↺</button></label>
            <input type="number" min="0" step="1" :value="hNutTarget.p" @input="hNutEditField('p', $event.target.value)">
          </div>
          <div class="nut-tf-row">
            <label>碳水 g <button v-if="hNutTarget.manual.c" type="button" class="nut-manual-pill" @click="hNutResetField('c')">手改 ↺</button></label>
            <input type="number" min="0" step="1" :value="hNutTarget.c" @input="hNutEditField('c', $event.target.value)">
          </div>
          <div class="nut-tf-row">
            <label>脂肪 g <button v-if="hNutTarget.manual.f" type="button" class="nut-manual-pill" @click="hNutResetField('f')">手改 ↺</button></label>
            <input type="number" min="0" step="1" :value="hNutTarget.f" @input="hNutEditField('f', $event.target.value)">
          </div>
          <div class="nut-tf-row">
            <label>饮水 ml <button v-if="hNutTarget.manual.water" type="button" class="nut-manual-pill" @click="hNutResetField('water')">手改 ↺</button></label>
            <input type="number" min="0" step="50" :value="hNutTarget.water" @input="hNutEditField('water', $event.target.value)">
          </div>
          <div class="nut-profile-row">
            <span>计算参数</span>
            <label>年龄 <input type="number" min="10" max="100" :value="hNutTarget.age" @input="hNutEditProfile('age', $event.target.value)"></label>
            <label>性别
              <select :value="hNutTarget.sex" @change="hNutEditProfile('sex', $event.target.value)">
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </label>
            <label>活动量
              <select :value="hNutTarget.activity" @change="hNutEditProfile('activity', $event.target.value)">
                <option v-for="a in hNutActivityLevels" :key="a.value" :value="a.value">{{ a.label }}（×{{ a.value }}）</option>
              </select>
            </label>
          </div>
          <div class="confirm-actions">
            <button type="button" class="btn btn-ghost" @click="hNutResetAll">↺ 全部恢复自动</button>
            <span class="nut-spacer"></span>
            <button type="button" class="btn btn-ghost" @click="hNutClose">取消</button>
            <button type="button" class="btn btn-primary" @click="hNutSaveTarget">保存目标</button>
          </div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.health", ["ui.templates"], T.health);
})();

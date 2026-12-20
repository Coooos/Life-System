/* templates/health.js — 健康页
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.health = `
    <section v-if="page==='health'" class="health-page">
      <!-- 四张概览：体重 / 本周训练 / 连续周 / 体检与伤病 -->
      <div class="point-stats health-stats">
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-sky"><ui-icon name="heart" /></span>最新体重</div>
          <div class="ps-v">{{ hLatest ? hLatest.weight : '—' }}<span v-if="hLatest" class="ps-u"> kg</span></div>
          <div class="ps-sub">{{ hLatest ? hLatest.date : '还没记过体重' }}<template v-if="hBmi"> · BMI {{ hBmi }} {{ hBmiLabel }}</template></div>
          <div v-if="hDelta30 !== null" class="ps-next">近 30 天 {{ hDelta30 > 0 ? '+' : '' }}{{ hDelta30 }} kg</div>
          <div v-else-if="hLatest" class="ps-next ps-next-ok">再记一条就能看趋势</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-green"><ui-icon name="flame" /></span>本周训练</div>
          <div class="ps-v">{{ hWeek.count }}<span class="ps-u"> / {{ hTarget }} 次</span></div>
          <div class="ps-sub">{{ hWeek.minutes }} 分钟<template v-if="hWeek.rpeAvg"> · 平均 RPE {{ hWeek.rpeAvg }}</template></div>
          <div class="ps-next" :class="{'ps-next-ok': hWeek.met}">{{ hWeek.met ? '本周已达标' : '还差 ' + (hTarget - hWeek.count) + ' 次达标' }}</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-amber"><ui-icon name="trophy" /></span>连续训练周</div>
          <div class="ps-v">{{ hStreak }}<span class="ps-u"> 周</span></div>
          <div class="ps-sub">本月 {{ hMonth.count }} 练 · {{ hMonth.minutes }} 分钟</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-rose"><ui-icon name="hourglass" /></span>体检 / 伤病</div>
          <div class="ps-v h-v-text">{{ hCheck.status === 'none' ? '—' : hCheckStatus.txt }}</div>
          <div class="ps-sub">{{ hCheck.last ? '上次体检 ' + hCheck.last : '还没有体检记录' }}</div>
          <div v-if="hInjury.active.length" class="ps-next">{{ hInjury.active[0].part }} 恢复中 · 第 {{ hInjury.active[0].dayNo }} 天</div>
          <div v-else class="ps-next ps-next-ok">没有进行中的伤病</div>
        </div>
      </div>

      <!-- 身体数据 -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky"><ui-icon name="heart" /></span>身体数据</h3>
          <div class="shop-tools">
            <label class="h-field">身高 <input v-model.number="hHeight" type="number" min="0" max="250" @change="saveHealthSettings"> cm</label>
            <label class="h-field">目标 <input v-model.number="hGoal" type="number" min="0" max="300" @change="saveHealthSettings"> kg</label>
            <button class="btn btn-sm btn-primary" @click="toggleHForm('bm')"><ui-icon name="plus" /> 记录体重</button>
          </div>
        </div>

        <div v-if="hForm==='bm'" class="h-form">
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

      <!-- 训练 -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-green"><ui-icon name="flame" /></span>训练</h3>
          <div class="shop-tools">
            <span class="small">周目标 {{ hTarget }} 次 · 每次 +{{ hWorkoutPts }} 分 · 达标 +{{ hWeekPts }} 分</span>
            <button class="btn btn-sm btn-primary" @click="toggleHForm('wo')"><ui-icon name="plus" /> 记一次训练</button>
          </div>
        </div>

        <div v-if="hForm==='wo'" class="h-form">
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
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-amber"><ui-icon name="clipboard-list" /></span>体检指标</h3>
          <div class="shop-tools">
            <span class="badge" :class="hCheckStatus.cls">{{ hCheckStatus.txt }}</span>
            <span class="small">{{ hCheck.next ? '下次复检 ' + hCheck.next : '按年复检' }}</span>
            <button class="btn btn-sm btn-primary" @click="toggleHForm('bc')"><ui-icon name="plus" /> 加一项</button>
          </div>
        </div>

        <div v-if="hForm==='bc'" class="h-form">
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
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-rose"><ui-icon name="heart" /></span>伤病记录</h3>
          <div class="shop-tools">
            <span class="small">同一部位记多次 = 复发历史</span>
            <button class="btn btn-sm btn-primary" @click="toggleHForm('inj')"><ui-icon name="plus" /> 记一次</button>
          </div>
        </div>

        <div v-if="hForm==='inj'" class="h-form">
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
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.health", ["ui.templates"], T.health);
})();

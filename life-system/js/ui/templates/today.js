/* templates/today.js — 今日页
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.today = `
    <section v-if="page==='today'" class="today-page">
      <div class="today-command-center">
        <div class="today-command-main">
          <span class="today-kicker">{{ todayStr }}</span>
          <h1>今天，先完成最重要的一步</h1>
          <p v-if="todayActionCount">还有 <b>{{ todayActionCount }}</b> 项待完成 · 已完成 {{ todayDoneCount }} 个习惯</p>
          <p v-else>今天的行动已经完成，可以安心记录一点值得记住的事。</p>
        </div>
        <div class="today-command-action">
          <button v-if="nextTodayAction && nextTodayAction.type==='habit'" class="btn btn-primary today-primary-action" @click="toggleTodayHabit(nextTodayAction.id)">
            {{ nextTodayAction.label }}
          </button>
          <button v-else-if="nextTodayAction && nextTodayAction.type==='action'" class="btn btn-primary today-primary-action" @click="completeAction(findAction(nextTodayAction.id))">
            {{ nextTodayAction.label }}
          </button>
          <button v-else class="btn btn-primary" @click="focusFun">记录一件趣事</button>
          <button class="today-more" @click="goPage('dashboard')">查看本月状态 →</button>
        </div>
      </div>

      <div class="today-countdown-summary card" @click="goPage('countdown')" role="link" tabindex="0" @keyup.enter="goPage('countdown')">
        <div><span class="t-ico t-rose"><ui-icon name="hourglass" /></span><b>倒数日</b><span v-if="anniNext" class="muted"> · {{ anniNext.name }}还有 {{ anniNext.days }} 天</span><span v-else class="muted"> · 添加一个值得记住的日子</span></div>
        <span class="today-summary-link">查看全部 →</span>
      </div>

      <div class="hero hero-bar" :class="{empty: monthEmpty}">
        <template v-if="monthEmpty">
          <span class="hb-empty-emoji"><ui-icon name="moon" /></span>
          <div class="hb-empty-txt">
            <b>本月还没有评分</b>
            <span>添加习惯或目标、开始打卡后，这里会自动汇总本月表现</span>
          </div>
          <span class="hb-empty-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯强度×权重">
            权重 {{ overview.w.week }}:{{ overview.w.goal }}:{{ overview.w.habit }}
          </span>
        </template>
        <template v-else>
          <!-- 主数字居左放到最大：一眼看清本月到底多少分，圆环交给数字本身表达 -->
          <div class="hb-hero">
            <b>{{ overview.score.toFixed(1) }}</b>
            <span>月评分 / 10</span>
          </div>
          <div class="hb-stats">
            <div class="hb-item"><b>{{ overview.a.toFixed(1) }}</b><span>周评分平均</span></div>
            <div class="hb-item"><b>{{ overview.g.toFixed(1) }}</b><span>目标完成度</span></div>
            <div class="hb-item"><b>{{ overview.h.toFixed(1) }}</b><span>习惯强度</span></div>
            <div class="hb-item"><b>{{ strengthPct }}%</b><span><ui-icon name="flame" />当前强度</span></div>
          </div>
          <div class="hb-meta">
            <span class="m-pill">{{ mYM }}</span>
            <span class="hb-goal">目标 {{ overview.goalDone }}/{{ overview.goalTotal }}</span>
            <span class="hb-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯强度×权重">权重 {{ overview.w.week }}:{{ overview.w.goal }}:{{ overview.w.habit }}</span>
          </div>
        </template>
      </div>

      <div class="today-week-brief">
        <div><span>本周进展</span><b>{{ weekSavedScore === null ? '待填写' : weekSavedScore.toFixed(1) + ' / 10' }}</b></div>
        <div><span>待填写维度</span><b>{{ reviewMissingDims }}</b></div>
        <div><span>当前强度</span><b>{{ strengthPct }}%</b></div>
        <button class="btn btn-sm btn-ghost" @click="goPage('review')">去复盘 →</button>
      </div>

      <div class="card action-card">
        <div class="card-title">
          <h3><span class="t-ico t-teal"><ui-icon name="list-todo" /></span>今日行动 <span v-if="historyMonths.length" class="hm-history-badge">历史 {{ historyMonths.length }} 个月</span></h3>
        </div>
        <!-- 一张卡两段：任务在上、习惯在下，和行动中心同一套；不折叠、不分页 -->
        <div class="action-section">
          <div class="action-sec-head sec-task">
            <span class="sec-dot task"></span><span class="sec-name">任务</span><span class="sec-count">{{ actionList.length }}</span>
            <div class="sec-tools">
              <button class="btn btn-sm btn-ghost" @click="goPage('action-center')">查看全部</button>
              <button v-if="!actionFormOpen" class="btn btn-primary btn-sm" @click="actionFormOpen=true"><ui-icon name="plus" /> 添加任务</button>
            </div>
          </div>
          <div v-if="actionFormOpen" class="action-form">
            <input v-model="actionDraft.title" placeholder="写下要做的事" @keyup.enter="addAction">
            <input v-model="actionDraft.dueDate" type="date" aria-label="截止日期 / 周期起始日">
            <select v-if="actionDraft.schedType === 'none'" v-model="actionDraft.status" aria-label="任务位置"><option value="next">待办</option><option value="inbox">收集箱</option></select>
            <select v-model="actionDraft.schedType" aria-label="重复排程" @change="onActionSchedTypeChange">
              <option value="none">单次</option>
              <option value="daily">每天</option>
              <option value="everyN">每 N 天</option>
              <option value="weekly">每周 N 次</option>
              <option value="weeklyOn">每周几</option>
              <option value="monthly">每月几号</option>
              <option value="weeklyDays">每周多选</option>
              <option value="monthlyWeekday">每月第 N 个周几</option>
              <option value="yearly">每年</option>
              <option value="lunarYearly">每年农历</option>
            </select>
            <input v-if="actionDraft.schedType === 'everyN' || actionDraft.schedType === 'weekly' || actionDraft.schedType === 'monthly'" v-model.number="actionDraft.schedN" type="number" :min="schedMin(actionDraft.schedType)" :max="schedMax(actionDraft.schedType)" style="width:72px" aria-label="排程参数" title="每 N 天：2 = 隔天（只在排程日出现）；每周 N 次：1–7；每月几号：每隔 N 个月，按起始日的日号，只在当天出现">
            <select v-if="actionDraft.schedType === 'weeklyOn'" v-model.number="actionDraft.schedN" aria-label="星期几" style="width:86px" title="每周固定星期几：只在当天出现"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
            <span v-if="actionDraft.schedType === 'weeklyDays'" class="ac-wd-group" role="group" aria-label="每周多选星期">
              <button type="button" v-for="d in 7" :key="d" class="ac-wd-btn" :class="{on: (actionDraft.schedExtra || '').split(',').map(Number).includes(d)}" @click="toggleActionWeekday(d)">{{ weekdayName(d).slice(1) }}</button>
            </span>
            <span v-if="actionDraft.schedType === 'monthlyWeekday'" class="ac-mw-group">
              <select v-model.number="actionDraft.schedN" aria-label="第几个周几" style="width:92px" title="第 1–4 个或最后一个">
                <option :value="1">第一个</option><option :value="2">第二个</option><option :value="3">第三个</option><option :value="4">第四个</option><option :value="5">最后一个</option>
              </select>
              <select v-model="actionDraft.schedExtra" aria-label="星期" style="width:80px" title="星期几"><option v-for="d in 7" :key="d" :value="String(d)">{{ weekdayName(d) }}</option></select>
            </span>
            <span v-if="actionDraft.schedType === 'yearly'" class="ac-meta-plain">按起始日的月-日每年重复（2/29 在非闰年落 2/28）</span>
            <span v-if="actionDraft.schedType === 'lunarYearly'" class="ac-lu-group">
              <select :value="(actionDraft.schedExtra || '').split('-')[0] || '1'" aria-label="农历月" style="width:84px" @change="onActionLunarPart('m', +$event.target.value)"><option v-for="m in 12" :key="m" :value="m">{{ lunarMonthName(m) }}</option></select>
              <select :value="(actionDraft.schedExtra || '').split('-')[1] || '1'" aria-label="农历日" style="width:80px" @change="onActionLunarPart('d', +$event.target.value)"><option v-for="d in 30" :key="d" :value="d">{{ lunarDayName(d) }}</option></select>
            </span>
            <input v-if="actionDraft.schedType !== 'none'" v-model="actionDraft.schedEnd" type="date" aria-label="结束重复（可选）" title="结束重复：不填 = 永不结束；到此日为止（含当天）">
            <input v-model="actionDraft.remindTime" type="time" aria-label="提醒时间（可选）" title="提醒时间：当天到点由本机服务弹 Windows 通知">
            <button class="btn btn-primary btn-sm" @click="addAction">保存</button>
            <button class="btn btn-sm btn-ghost" @click="actionFormOpen=false">取消</button>
          </div>
          <div v-if="todayActions.length" class="action-list">
            <div v-for="a in todayActions" :key="a.id" class="action-row">
              <button class="action-check" :aria-label="'完成：' + a.title" @click="completeAction(a)">○</button>
              <span class="type-badge type-task">{{ isRecurringTask(a) ? '周期' : '待办' }}</span>
              <div class="action-main">
                <b>{{ a.title }}</b>
                <span v-if="taskRemindLabel(a)" class="task-remind">⏰ {{ taskRemindLabel(a) }}</span>
                <span v-if="isRecurringTask(a)">周期 · {{ taskSchedLabel(a) }} · {{ taskRecurStateText(a) }}<template v-if="taskEndLabel(a)"> · {{ taskEndLabel(a) }}</template><template v-if="a.note"> · {{ a.note }}</template></span>
                <span v-else>{{ actionSourceLabel(a) }}<template v-if="a.dueDate"> · <i :class="{overdue:a.dueDate < todayStr}">{{ a.dueDate < todayStr ? '已过期 ' : '截止 ' }}{{ a.dueDate }}</i></template></span>
                <span v-if="taskChecklistSummary(a).total" class="task-subtask-chip">☑ {{ taskChecklistSummary(a).done }}/{{ taskChecklistSummary(a).total }}</span>
              </div>
              <div class="action-tools">
                <template v-if="!isRecurringTask(a)">
                  <button class="action-tool" title="延期到明天" @click="postponeAction(a, 1)">明天</button>
                  <button class="action-tool" title="延期到下周" @click="postponeAction(a, 7)">下周</button>
                  <button v-if="a.dueDate" class="action-tool" title="清除截止日期" @click="clearActionDue(a)">清除</button>
                  <button class="action-archive" title="归档" @click="archiveAction(a)">收起</button>
                </template>
                <template v-else>
                  <button class="action-tool" title="暂停这个周期任务（可在「已暂停」里启用）" @click="pauseRecurringTask(a)">暂停</button>
                  <button class="action-archive" title="归档" @click="archiveAction(a)">收起</button>
                </template>
              </div>
            </div>
          </div>
          <div v-else class="action-empty">把目标或复盘里的下一步写在这里，今天的待办都会显示。</div>
        </div>
        <div class="action-section">
          <div class="action-sec-head sec-habit">
            <span class="sec-dot habit"></span><span class="sec-name">习惯</span><span class="sec-count">{{ activeHabits.length }}</span>
            <div class="sec-tools month-switch">
              <button class="btn btn-sm" @click="shiftC(-1)">‹</button>
              <span class="switch-label">{{ cYM }}</span>
              <button class="btn btn-sm" @click="shiftC(1)">›</button>
              <select v-if="historyMonths.length" v-model="cYM" class="hm-month-select" aria-label="跳转到有记录的月份">
                <option v-for="ym in historyMonths" :key="ym" :value="ym">历史 {{ ym }}</option>
              </select>
            </div>
          </div>
          <div v-if="activeHabits.length" class="habit-lines">
            <div v-for="h in activeHabits" :key="h.id" class="habit-line" :class="{off: !habitDueOn(h.id)}">
              <span class="hl-ico">{{ activeHabits.indexOf(h) + 1 }}</span>
              <div class="hl-main">
                <div class="hl-name">{{ h.name }} <span class="habit-group">{{ h.group }}</span><span v-if="!habitDueOn(h.id)" class="hl-rest">今日无需</span></div>
                <div class="hl-sub">
                  强度 {{ habitStrengthPct(h.id) }}% · 每次 +1 分
                  <select class="hl-sched" :value="h.schedType || 'daily'" aria-label="排程" @change="setHabitSchedule(h.id, $event.target.value, h.schedN)">
                    <option value="daily">每天</option>
                    <option value="everyN">每 N 天</option>
                    <option value="weekly">每周 N 次</option>
                  </select>
                  <input v-if="(h.schedType || 'daily') !== 'daily'" class="hl-sched-n" type="number" min="1" max="30" :value="h.schedN" aria-label="排程次数" @change="setHabitSchedule(h.id, h.schedType, +$event.target.value)">
                </div>
              </div>
              <button class="habit-action hl-go" :class="{on:isDone(h.id)}" :aria-label="isDone(h.id) ? '取消今日打卡' : '完成今日打卡'" :title="isDone(h.id) ? '取消今日打卡' : '完成今日打卡'" @click="toggleHabit(h.id)">
                <span aria-hidden="true">✓</span>
              </button>
              <button class="habit-action hl-x" :class="{on:isMissHabit(h.id)}" :aria-label="isMissHabit(h.id) ? '取消放弃标记' : '标记今日放弃'" :title="isMissHabit(h.id) ? '取消放弃标记' : '标记今日放弃'" @click="toggleMissHabit(h.id)"><span aria-hidden="true">×</span></button>
              <button class="habit-action hl-arch" aria-label="归档习惯" title="归档（不再坚持；打卡记录与历史统计保留，可恢复）" @click="archiveHabit(h.id)"><span aria-hidden="true">↧</span></button>
              <button class="hl-del" title="彻底删除" @click="removeHabit(h.id)">✕</button>
            </div>
          </div>
          <div v-else class="empty-state">
            <span class="es-emoji"><ui-icon name="sprout" /></span>
            <span class="es-title">还没有进行中的习惯</span>
            <span class="es-text">在下面添加第一个习惯，按自己的节奏打卡，强度分和积分会自动累计</span>
          </div>

          <div class="form-row" style="margin-top:12px">
            <input v-model="hf.name" placeholder="习惯名称，如：每天阅读 20 分钟" style="flex:1;min-width:160px" @keyup.enter="addHabit">
            <select v-model="hf.group" style="width:104px">
              <option v-for="g in groups" :key="g" :value="g">{{ g }}</option>
            </select>
            <select v-model="hf.schedType" style="width:104px" aria-label="排程" @change="onSchedTypeChange">
              <option value="daily">每天</option>
              <option value="everyN">每 N 天</option>
              <option value="weekly">每周 N 次</option>
            </select>
            <input v-if="hf.schedType !== 'daily'" v-model.number="hf.schedN" type="number" min="1" max="30" style="width:72px" aria-label="排程次数" title="每 N 天：2 = 隔天；每周 N 次：1–7">
            <input v-model="hf.validFrom" type="date" aria-label="开始日期" title="可选：习惯开始统计日期" style="width:140px">
            <input v-model="hf.validTo" type="date" aria-label="结束日期" title="可选：习惯的最后生效日（含）" style="width:140px">
            <button class="btn btn-primary btn-sm" @click="addHabit" :disabled="!canAddHabit">+ 添加习惯</button>
          </div>
          <div v-if="!canAddHabit" class="hint-inline">最多同时进行中 {{ MAX_HABITS }} 个习惯，先归档或删除一个（已归档不占名额，打卡记录与统计保留）</div>

          <!-- 已归档（对齐滴答清单：进行中 / 已归档两态，不再单独区分「停用」）：
               不再要求坚持 → 从主列表隐藏、不占名额；打卡记录与历史统计完整保留，可随时恢复；
               彻底删除才清空记录。导入历史数据后这里可能有几十条，默认收起。 -->
          <div v-if="archivedHabits.length" class="habit-pool archived">
            <button class="pool-head pool-toggle" @click="archiveOpen = !archiveOpen">
              <span>已归档 ({{ archivedHabits.length }})</span>
              <span class="pool-note">不占名额 · 历史记录与统计保留 · 点击{{ archiveOpen ? '收起' : '展开' }}</span>
              <span class="pool-caret" :class="{open: archiveOpen}">⌄</span>
            </button>
            <template v-if="archiveOpen">
              <div v-for="h in archivedHabits" :key="h.id" class="pool-item dim">
                <span class="habit-group">{{ h.group }}</span>
                <span class="pool-name">{{ h.name }}</span>
                <span class="pool-sub">完成 {{ habitDays(h.id) }} 天<template v-if="habitSpan(h.id)"> · {{ habitSpan(h.id) }}</template></span>
                <button class="btn btn-sm" :disabled="!canAddHabit" @click="restoreHabit(h.id)">恢复</button>
                <button class="btn btn-sm btn-ghost btn-x" @click="removeHabit(h.id)">✕</button>
              </div>
            </template>
          </div>


          <div v-if="historyRange" class="hm-history-note">
            <span>历史打卡 {{ historyRange.from }} 至 {{ historyRange.to }} · 共 {{ historyDoneTotal }} 次完成</span>
            <button v-if="historyRange.from !== cYM" class="btn btn-sm btn-ghost" @click="cYM=historyRange.from">查看最早记录</button>
          </div>
          <div class="heatmap-scroll">
            <div class="hm-head" style="margin-top:18px"><span v-for="w in weekDays" :key="w">{{ w }}</span></div>
            <div class="heatmap-wrap">
            <div v-for="c in heatmapCells" :key="c.blank ? 'b'+c.i : c.date"
                 :class="['hm-cell', c.blank ? 'blank' : 'd' + c.level, {today:c.isToday, sel:c.date===selDate}]"
                 :title="!c.blank ? cellTip(c) : ''"
                 @click="!c.blank && selectDate(c.date)">
              <template v-if="!c.blank">
                <span class="hm-day">{{ c.day }}</span>
                <span v-if="c.marks && c.marks.length" class="hm-marks">
                  <b v-for="m in c.marks" :key="m.id"
                     :class="['hm-mark', {on:m.done, x:m.miss && !m.done, auto:m.auto, hist:m.historical, off:m.off}]"
                     :title="(m.idx ? m.idx + ' · ' : '') + m.name + (m.done ? ' ✓' : m.miss ? ' ×' : m.off ? '（不用做）' : '')"
                     @click="setHabitDay(m.id, c.date, $event)">{{ m.done ? (m.idx || '✓') : (m.miss ? '×' : (m.idx || '·')) }}</b>
                </span>
              </template>
            </div>
            </div>
          </div>
          <div class="hm-legend">
            <span><span class="sw" style="background:var(--hm-1)"></span>无</span>
            <span><span class="sw" style="background:var(--hm-2)"></span>部分</span>
            <span><span class="sw" style="background:var(--hm-3)"></span>过半</span>
            <span><span class="sw" style="background:var(--accent)"></span>全完成</span>
            <span class="tip">点格子里的 1/2/3 循环 ✓→×→空 · 启用中的习惯过期没打会自动标 × · 排程不用做的日子是灰点</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky"><ui-icon name="heart" /></span>生活趣事</h3>
          <div class="form-row" style="margin:0;gap:6px">
            <input class="fun-input" v-model="ff.content" placeholder="记一件今天值得记住的事…" style="width:260px;max-width:40vw" @keyup.enter="addFun">
            <input v-model="ff.tags" placeholder="标签" style="width:100px">
            <button class="btn btn-primary btn-sm" @click="addFun">记下</button>
          </div>
        </div>
        <div v-if="!funList.length" class="empty-state">
          <span class="es-emoji es-rose"><ui-icon name="heart" /></span>
          <span class="es-title">还没有趣事</span>
          <span class="es-text">遇到开心、值得回味的小事，随手记下来</span>
        </div>
        <!-- 时间线：左侧竖线 + 圆点，日期用胶囊，读起来像一条轨迹而不是表格 -->
        <div v-if="funList.length" class="tl">
          <div v-for="e in funList" :key="e.id" class="tl-node">
            <span class="tl-dot"></span>
            <div class="tl-body">
              <div class="tl-head">
                <span class="tl-date-pill">{{ e.date }}</span>
                <button class="tl-del" title="删除" @click="removeFun(e.id)">✕</button>
              </div>
              <div class="tl-text">{{ e.content }}<template v-for="t in (e.tags || '').split(',')" :key="t"><span v-if="t.trim()" class="tag">{{ t.trim() }}</span></template></div>
            </div>
          </div>
        </div>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.today", ["ui.templates"], T.today);
})();

/* app-templates.js — 生活系统 v3.0 模板（从 app.js 拆出，按段落定义的 Vue 模板字符串）
 * 依赖：无；挂到 window.TPL，app.js 以 TPL.full 作为 template
 * 段落：head（布局/侧边栏/主区头）today goals review finance wealth shop tail（设置/收尾）
 */
(function () {
  "use strict";
  const T = {};

  T.head = `
<div class="layout">
  <aside class="sidebar" :class="{open: navOpen}">
    <div class="sb-brand">
      <div class="sb-mark">L</div>
      <div>
        <div class="sb-name">生活系统</div>
        <div class="sb-sub">把生活变成可回看的进展</div>
      </div>
    </div>
    <nav class="sb-nav">
      <div v-for="g in navGroups" :key="g.label" class="sb-group">
      <button v-for="it in g.items" :key="it.key"
                :class="['sb-item', {active: page===it.key}]"
                :aria-current="page===it.key ? 'page' : undefined"
                @click="goPage(it.key)">
          <span class="sb-ico"><ui-icon :name="it.icon" /></span>
          <span class="sb-text">{{ it.name }}</span>
        </button>
      </div>
    </nav>
    <button class="sb-backup" @click="doExport"><ui-icon name="download" />导出本地备份</button>
  </aside>
  <div v-if="navOpen" class="nav-mask" @click="navOpen=false"></div>

  <main class="main">
    <button class="nav-toggle" @click="navOpen=true" aria-label="打开导航"><ui-icon name="menu" /></button>

    <div v-if="msg" class="msg msg-ok" role="status" aria-live="polite">{{ msg }}</div>
    <div v-if="err" class="msg msg-err" role="alert">{{ err }}</div>
    <div class="save-state" :class="'save-' + saveState.state" role="status" aria-live="polite">
      <span v-if="saveState.state === 'saving'">保存中…</span>
      <span v-else-if="saveState.state === 'failed'">保存失败</span>
      <span v-else-if="saveState.state === 'local'">仅保存在当前浏览器</span>
      <span v-else>已保存</span>
      <button v-if="saveState.state === 'failed'" class="btn btn-sm btn-ghost" @click="retrySave">重试</button>
    </div>
    <div class="data-source-note" :title="storageHint">{{ storageHint }}</div>
    <div v-if="actionUndoRef" class="action-undo-toast" role="status">
      <span>已完成：{{ actionUndoRef.title }}</span>
      <button class="btn btn-sm btn-ghost" @click="undoAction(actionUndoRef)">撤销</button>
    </div>

    <div v-if="showBackupTip" class="backup-tip">
      <span class="bt-ico"><ui-icon name="package" /></span>
      <span class="grow">距上次备份{{ backupDays ? ' ' + backupDays + ' 天' : '' }}，建议导出备份以防数据丢失</span>
      <button class="btn btn-primary btn-sm" @click="doBackupNow">立即备份</button>
      <button class="btn btn-sm" @click="snoozeBackup">今天稍后</button>
      <button class="btn btn-sm btn-ghost" @click="offBackup">不再提醒</button>
    </div>

    <!-- 每月至少更新一次身体数据：本月一条都没有才出现。和备份提醒并存，但要能一眼区分 -->
    <div v-if="showHealthTip" class="backup-tip health-tip">
      <span class="bt-ico"><ui-icon name="heart" /></span>
      <span class="grow">本月还没更新过身体数据，抽一分钟记一条体重或三围</span>
      <button class="btn btn-primary btn-sm" @click="goHealthRecord">去记录</button>
      <button class="btn btn-sm" @click="snoozeHealthTip">本月不再提醒</button>
      <button class="btn btn-sm btn-ghost" @click="offHealthTip">关闭此提醒</button>
    </div>

    <div class="action-topbar" v-if="page==='action-center'">
      <div class="at-main">
        <!-- 顶部左区：本周训练 + 月评分 + 习惯打卡率 + 小月历（点格子直接选日期）；原日期文字块已移除 -->
        <div class="global-timebar" aria-label="本周训练、月评分、习惯打卡率与小月历">
          <div class="gt-cards">
            <div class="gt-card gt-train">
              <div class="gt-k"><span class="t-ico t-green"><ui-icon name="flame" /></span>本周训练</div>
              <div class="gt-v">{{ hWeek.count }}<span class="gt-u"> / {{ hTarget }} 次</span></div>
              <div class="gt-sub"><span class="gt-nw">{{ hWeek.minutes }} 分钟</span> <span v-if="hWeek.rpeAvg" class="gt-nw">· 平均 RPE {{ hWeek.rpeAvg }}</span></div>
              <div class="gt-next" :class="{'gt-next-ok': hWeek.met}">{{ hWeek.met ? '本周已达标' : '还差 ' + (hTarget - hWeek.count) + ' 次达标' }}</div>
            </div>
            <div class="gt-card gt-score">
              <div class="gt-score-l">
                <b>{{ dashEmpty ? '—' : dash.score.total.toFixed(1) }}</b>
                <span>月评分 / 10</span>
              </div>
              <div class="gt-score-r">
                <span>周评分 {{ scoreText(dash.score.week) }}</span>
                <span>目标 {{ dash.score.goal.toFixed(1) }}</span>
                <span>习惯 {{ dash.score.habit.toFixed(1) }}</span>
              </div>
            </div>
            <div class="gt-card gt-rate">
              <div class="gt-k"><span class="t-ico t-green"><ui-icon name="circle-check" /></span>习惯打卡率</div>
              <div class="gt-v">{{ pctText(dash.habits.rate) }}</div>
              <div class="progress gt-bar"><i class="bar-green" :style="{width:(dash.habits.rate===null?0:Math.round(dash.habits.rate*100))+'%'}"></i></div>
              <div class="gt-sub"><span class="gt-nw">打卡 {{ dash.habits.doneSlots }}/{{ dash.habits.totalSlots }} 格</span> <span class="gt-nw">· {{ dash.habits.activeCount }} 个习惯</span></div>
            </div>
          </div>
          <div class="mini-cal" aria-label="小月历，点日期直接切换">
            <div class="mc-head">
              <button class="mc-arrow" @click="shiftAnchorMonth(-1)" aria-label="上个月"><ui-icon name="chevron-left" /></button>
              <span class="mc-title">{{ miniCalendarTitle }}</span>
              <button class="mc-arrow" @click="shiftAnchorMonth(1)" aria-label="下个月"><ui-icon name="chevron-right" /></button>
            </div>
            <div class="mc-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
            <div class="mc-grid">
              <button v-for="d in miniCalendarDays" :key="d.date" class="mc-day" :class="{out: !d.inMonth, today: d.isToday, on: d.isAnchor, rest: d.isRestDay, holiday: d.isHoliday}" :title="d.title" :aria-label="d.date" @click="setAnchorDate(d.date)">{{ d.day }}</button>
            </div>
            <div class="mc-foot" aria-label="逐日切换与回到今天">
              <button class="mc-step" @click="shiftAnchorDays(-1)" aria-label="前一天" title="前一天"><ui-icon name="chevron-left" /></button>
              <button class="mc-today" :class="{off: anchorDate === todayStr}" @click="goTodayAnchor">{{ anchorDate === todayStr ? '今天' : '回到今天' }}</button>
              <button class="mc-step" @click="shiftAnchorDays(1)" aria-label="后一天" title="后一天"><ui-icon name="chevron-right" /></button>
            </div>
          </div>
        </div>
      </div>

      <div class="at-right">
        <button class="countdown-panel" @click="goPage('countdown')" aria-label="倒数日">
          <span class="cp-ico"><ui-icon name="hourglass" /></span>
          <span class="cp-body">
            <span class="cp-name">{{ countdownSummary ? countdownSummary.name : '倒数日' }}</span>
            <span v-if="countdownSummary" class="cp-days">{{ countdownSummary.days }} 天</span>
            <span v-if="countdownSummary" class="cp-hint">{{ countdownSummary.date }}</span>
            <span v-else class="cp-hint">添加一个值得记住的日子 ›</span>
          </span>
        </button>
        <div class="ac-view-switch" role="tablist" aria-label="行动中心视图">
          <button class="ac-view-btn" :class="{on:taskMode==='list'}" role="tab" :aria-selected="taskMode==='list'" @click="setTaskMode('list')"><ui-icon name="list-todo" />列表</button>
          <button class="ac-view-btn" :class="{on:taskMode==='board'}" role="tab" :aria-selected="taskMode==='board'" @click="setTaskMode('board')"><ui-icon name="columns-3" />看板</button>
          <button class="ac-view-btn" :class="{on:taskMode==='calendar'}" role="tab" :aria-selected="taskMode==='calendar'" @click="setTaskMode('calendar')"><ui-icon name="calendar-days" />日历</button>
        </div>
      </div>
    </div>
`;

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
            </select>
            <input v-if="actionDraft.schedType !== 'none' && actionDraft.schedType !== 'daily' && actionDraft.schedType !== 'weeklyOn'" v-model.number="actionDraft.schedN" type="number" min="1" max="365" style="width:72px" aria-label="排程参数" title="每 N 天：2 = 隔天（只在排程日出现）；每周 N 次：1–7；每月几号：每隔 N 个月，按起始日的日号，只在当天出现">
            <select v-if="actionDraft.schedType === 'weeklyOn'" v-model.number="actionDraft.schedN" aria-label="星期几" style="width:86px" title="每周固定星期几：只在当天出现"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
            <button class="btn btn-primary btn-sm" @click="addAction">保存</button>
            <button class="btn btn-sm btn-ghost" @click="actionFormOpen=false">取消</button>
          </div>
          <div v-if="todayActions.length" class="action-list">
            <div v-for="a in todayActions" :key="a.id" class="action-row">
              <button class="action-check" :aria-label="'完成：' + a.title" @click="completeAction(a)">○</button>
              <span class="type-badge type-task">{{ isRecurringTask(a) ? '周期' : '待办' }}</span>
              <div class="action-main">
                <b>{{ a.title }}</b>
                <span v-if="isRecurringTask(a)">周期 · {{ taskSchedLabel(a) }} · {{ taskRecurStateText(a) }}<template v-if="a.note"> · {{ a.note }}</template></span>
                <span v-else>{{ actionSourceLabel(a) }}<template v-if="a.dueDate"> · <i :class="{overdue:a.dueDate < todayStr}">{{ a.dueDate < todayStr ? '已过期 ' : '截止 ' }}{{ a.dueDate }}</i></template></span>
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
            <div v-if="moreActionCount" class="action-more">还有 {{ moreActionCount }} 个待办 · <button class="btn btn-sm btn-ghost" @click="goPage('action-center')">打开任务</button></div>
          </div>
          <div v-else class="action-empty">把目标或复盘里的下一步写在这里，今天只看最重要的三件事。</div>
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
            <span><span class="sw" style="background:#eef2f8"></span>无</span>
            <span><span class="sw" style="background:#cfe2f5"></span>部分</span>
            <span><span class="sw" style="background:#8fb8e0"></span>过半</span>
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
              <div class="tl-text">{{ e.content }}<template v-for="t in e.tags.split(',')" :key="t"><span v-if="t.trim()" class="tag">{{ t.trim() }}</span></template></div>
            </div>
          </div>
        </div>
      </div>
    </section>
`;

T.actionCenter = `
    <section v-if="page==='action-center'" class="action-center-page">

      <!-- ============ 列表视图：今日行动（任务 + 习惯同一张卡，统一纸卡样式；习惯行前置图标区分，不用颜色）→ 本月目标 → 年度目标 ============ -->
      <div v-if="taskMode==='list'" class="ac-view ac-list-view">
        <section class="ac-block ac-block-today" :class="{collapsed: !acTaskOpen}">
          <header class="ac-block-head">
            <button type="button" class="ac-block-toggle" :aria-expanded="acTaskOpen" @click="acTaskOpen = !acTaskOpen">
              <span class="ac-block-ico task"><ui-icon name="list-todo" /></span>
              <span class="ac-block-title">今日行动</span>
              <span class="ac-block-sub">今日任务 <b>{{ actionList.length }}</b><span class="ac-sub-sep">·</span>今日习惯 <b>{{ centerHabits.length }}</b></span>
              <span class="ac-block-caret" :class="{open: acTaskOpen}"><ui-icon name="chevron-right" /></span>
            </button>
            <div v-show="acTaskOpen" class="ac-block-tools">
              <button class="ac-text-link" @click="setTaskMode('board')">全部任务看板 <ui-icon name="arrow-right" /></button>
              <button v-if="!actionFormOpen" class="btn btn-sm btn-ghost ac-add-btn" @click="openActionForm"><ui-icon name="plus" /> 添加任务</button>
              <button v-if="!habitFormOpen" class="btn btn-sm btn-ghost ac-add-btn" @click="habitFormOpen=true"><ui-icon name="plus" /> 添加习惯</button>
            </div>
          </header>
          <template v-if="acTaskOpen">
            <div v-if="actionFormOpen" class="action-form ac-form">
              <input v-model="actionDraft.title" placeholder="写下要做的事，回车保存" @keyup.enter="addAction" @keyup.esc="actionFormOpen=false">
              <input v-model="actionDraft.dueDate" type="date" aria-label="截止日期 / 周期起始日">
              <select v-if="actionDraft.schedType === 'none'" v-model="actionDraft.status" aria-label="任务位置"><option value="next">待办</option><option value="inbox">收集箱</option></select>
              <select v-model="actionDraft.schedType" aria-label="重复排程" @change="onActionSchedTypeChange">
                <option value="none">单次</option>
                <option value="daily">每天</option>
                <option value="everyN">每 N 天</option>
                <option value="weekly">每周 N 次</option>
                <option value="weeklyOn">每周几</option>
                <option value="monthly">每月几号</option>
              </select>
              <input v-if="actionDraft.schedType !== 'none' && actionDraft.schedType !== 'daily' && actionDraft.schedType !== 'weeklyOn'" v-model.number="actionDraft.schedN" type="number" min="1" max="365" style="width:72px" aria-label="排程参数" title="每 N 天：2 = 隔天（只在排程日出现）；每周 N 次：1–7；每月几号：每隔 N 个月，按起始日的日号，只在当天出现">
              <select v-if="actionDraft.schedType === 'weeklyOn'" v-model.number="actionDraft.schedN" aria-label="星期几" style="width:86px" title="每周固定星期几：只在当天出现"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
              <button class="btn btn-primary btn-sm" @click="addAction">保存</button>
              <button class="btn btn-sm btn-ghost" @click="actionFormOpen=false">取消</button>
            </div>
            <div v-if="habitFormOpen" class="habit-form ac-form">
              <input v-model="hf.name" placeholder="习惯名称，如：每天阅读 20 分钟" style="flex:1;min-width:160px" @keyup.enter="addHabit">
              <select v-model="hf.group" style="width:104px"><option v-for="g in groups" :key="g" :value="g">{{ g }}</option></select>
              <select v-model="hf.schedType" style="width:104px" aria-label="排程" @change="onSchedTypeChange">
                <option value="daily">每天</option>
                <option value="everyN">每 N 天</option>
                <option value="weekly">每周 N 次</option>
              </select>
              <input v-if="hf.schedType !== 'daily'" v-model.number="hf.schedN" type="number" min="1" max="30" style="width:72px" aria-label="排程次数" title="每 N 天：2 = 隔天；每周 N 次：1–7">
              <button class="btn btn-primary btn-sm" @click="addHabit" :disabled="!canAddHabit">+ 添加习惯</button>
              <button class="btn btn-sm btn-ghost" @click="habitFormOpen=false">取消</button>
            </div>
            <div v-if="actionList.length || recurringRestTasks.length || centerHabits.length || doneTodayActions.length || idleRecurringTasks.length || archivedRecurringTasks.length" class="action-list ac-rows ac-cards">
              <div v-for="a in actionList" :key="a.id" class="ac-row ac-task-row" :class="{selected: selectedTaskId===a.id}" @click="selectedTaskId=a.id">
                <button class="ac-check" :aria-label="'完成：' + a.title" @click.stop="completeAction(a)"></button>
                <div class="ac-row-main">
                  <b>{{ a.title }}</b>
                  <div class="ac-row-meta">
                    <span class="ac-tag list">{{ taskListName(a) }}</span>
                    <template v-if="isRecurringTask(a)">
                      <span class="ac-tag recur">周期 · {{ taskSchedLabel(a) }}</span>
                      <span class="ac-tag date" :class="{overdue: taskRecurState(a).overdue}">{{ taskRecurStateText(a) }}</span>
                    </template>
                    <template v-else>
                      <span v-if="a.status==='doing'" class="ac-tag doing">进行中</span>
                      <span v-if="a.priority!=='none'" class="ac-tag" :class="'prio-' + a.priority">{{ a.priority==='high'?'高':a.priority==='medium'?'中':'低' }}优先</span>
                      <span v-if="a.dueDate" class="ac-tag date" :class="{overdue: a.dueDate < todayStr}"><ui-icon name="calendar-days" />{{ a.dueDate < todayStr ? '已过期 ' + a.dueDate : a.dueDate === todayStr ? '今天截止' : a.dueDate.slice(5) }}</span>
                    </template>
                    <span v-if="a.note" class="ac-row-note">{{ a.note }}</span>
                  </div>
                </div>
                <div class="ac-row-tools">
                  <template v-if="!isRecurringTask(a)">
                    <button class="ac-tool" title="延期到明天" @click.stop="postponeAction(a, 1)">明天</button>
                    <button class="ac-tool" title="延期到下周" @click.stop="postponeAction(a, 7)">下周</button>
                    <button v-if="a.dueDate" class="ac-tool" title="清除截止日期" @click.stop="clearActionDue(a)">清除</button>
                    <button class="ac-tool ghost" title="归档" @click.stop="archiveAction(a)">收起</button>
                  </template>
                  <template v-else>
                    <select class="hl-sched" :value="a.schedType || 'none'" aria-label="周期排程" @click.stop @change.stop="setTaskSchedule(a.id, $event.target.value, a.schedN)">
                      <option value="none">单次</option>
                      <option value="daily">每天</option>
                      <option value="everyN">每 N 天</option>
                      <option value="weekly">每周 N 次</option>
                      <option value="weeklyOn">每周几</option>
                      <option value="monthly">每月几号</option>
                    </select>
                    <select v-if="a.schedType === 'weeklyOn'" class="hl-sched-n" :value="a.schedN" aria-label="星期几" @click.stop @change.stop="setTaskSchedule(a.id, a.schedType, +$event.target.value)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
                    <input v-else-if="a.schedType && a.schedType !== 'none' && a.schedType !== 'daily'" class="hl-sched-n" type="number" min="1" max="365" :value="a.schedN" aria-label="排程参数" @click.stop @change.stop="setTaskSchedule(a.id, a.schedType, +$event.target.value)">
                    <button class="ac-tool" title="暂停这个周期任务（可在「已暂停」里启用）" @click.stop="pauseRecurringTask(a)">暂停</button>
                    <button class="ac-tool ghost" title="归档" @click.stop="archiveAction(a)">归档</button>
                  </template>
                </div>
              </div>
              <div v-for="t in recurringRestTasks" :key="'rest-' + t.id" class="ac-row ac-task-row rest" :class="{selected: selectedTaskId===t.id}" @click="selectedTaskId=t.id">
                <button class="ac-check" disabled aria-label="今日无需" title="今日无需"></button>
                <div class="ac-row-main">
                  <b>{{ t.title }}</b>
                  <div class="ac-row-meta">
                    <span class="ac-tag list">{{ taskListName(t) }}</span>
                    <span class="ac-tag recur">周期 · {{ taskSchedLabel(t) }}</span>
                    <span class="ac-meta-plain">{{ taskRecurStateText(t) }}</span>
                    <span v-if="t.note" class="ac-row-note">{{ t.note }}</span>
                  </div>
                </div>
                <div class="ac-row-tools">
                  <select class="hl-sched" :value="t.schedType || 'none'" aria-label="周期排程" @click.stop @change.stop="setTaskSchedule(t.id, $event.target.value, t.schedN)">
                    <option value="none">单次</option>
                    <option value="daily">每天</option>
                    <option value="everyN">每 N 天</option>
                    <option value="weekly">每周 N 次</option>
                    <option value="weeklyOn">每周几</option>
                    <option value="monthly">每月几号</option>
                  </select>
                  <select v-if="t.schedType === 'weeklyOn'" class="hl-sched-n" :value="t.schedN" aria-label="星期几" @click.stop @change.stop="setTaskSchedule(t.id, t.schedType, +$event.target.value)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
                  <input v-else-if="t.schedType && t.schedType !== 'none' && t.schedType !== 'daily'" class="hl-sched-n" type="number" min="1" max="365" :value="t.schedN" aria-label="排程参数" @click.stop @change.stop="setTaskSchedule(t.id, t.schedType, +$event.target.value)">
                  <button class="ac-tool" title="暂停这个周期任务" @click.stop="pauseRecurringTask(t)">暂停</button>
                  <button class="ac-tool ghost" title="归档" @click.stop="archiveAction(t)">归档</button>
                </div>
              </div>
              <div v-for="h in centerHabits" :key="h.id" class="ac-row ac-habit-row" :class="{rest: !habitDueOn(h.id)}">
                <button class="ac-check" :class="{on:isDone(h.id)}" :aria-label="isDone(h.id) ? '取消打卡' : '完成打卡'" @click="toggleHabit(h.id)"><ui-icon v-if="isDone(h.id)" name="check" /></button>
                <span class="ac-habit-ico" aria-hidden="true"><ui-icon name="sprout" /></span>
                <div class="ac-row-main">
                  <b>{{ h.name }}</b>
                  <div class="ac-row-meta">
                    <span class="type-badge type-habit">习惯</span>
                    <span class="ac-meta-plain">{{ h.group }} · 强度 {{ habitStrengthPct(h.id) }}% · {{ schedLabel(h) }}<template v-if="!habitDueOn(h.id)"> · 今日无需</template><template v-if="isMissHabit(h.id)"> · 已放弃</template></span>
                  </div>
                </div>
                <div class="ac-row-tools habit-tools">
                  <select class="hl-sched" :value="h.schedType || 'daily'" aria-label="排程" @change="setHabitSchedule(h.id, $event.target.value, h.schedN)">
                    <option value="daily">每天</option>
                    <option value="everyN">每 N 天</option>
                    <option value="weekly">每周 N 次</option>
                  </select>
                  <input v-if="(h.schedType || 'daily') !== 'daily'" class="hl-sched-n" type="number" min="1" max="30" :value="h.schedN" aria-label="排程次数" @change="setHabitSchedule(h.id, h.schedType, +$event.target.value)">
                  <button class="ac-tool ghost" title="归档（不再坚持；打卡记录与历史统计保留，可恢复）" @click="archiveHabit(h.id)">归档</button>
                </div>
              </div>
              <template v-if="doneTodayActions.length">
                <button class="ac-done-toggle" @click="actionDoneOpen = !actionDoneOpen">
                  <span class="ac-done-ico"><ui-icon name="check" /></span>
                  <span>今日已完成</span><b>{{ doneTodayActions.length }}</b>
                  <span class="ac-done-more">{{ actionDoneOpen ? '收起' : '展开' }}<span class="ac-caret" :class="{open: actionDoneOpen}"><ui-icon name="chevron-right" /></span></span>
                </button>
                <template v-if="actionDoneOpen">
                  <div v-for="a in doneTodayActions" :key="'d' + a.id" class="ac-row ac-task-row done" @click="selectedTaskId=a.id">
                    <button class="ac-check on" :aria-label="'恢复：' + a.title" @click.stop="undoAction(a)"><ui-icon name="check" /></button>
                    <div class="ac-row-main">
                      <b>{{ a.title }}</b>
                      <div class="ac-row-meta"><span class="ac-tag list">{{ taskListName(a) }}</span><span v-if="isRecurringTask(a)" class="ac-tag recur">周期 · {{ taskSchedLabel(a) }}</span><span class="ac-meta-plain">已完成</span></div>
                    </div>
                    <div class="ac-row-tools">
                      <button class="ac-tool" title="撤销完成，回到待办" @click.stop="undoAction(a)">恢复</button>
                    </div>
                  </div>
                </template>
              </template>
              <!-- 周期任务生命周期池：已暂停 / 已归档（与习惯的停用区 / 归档区同一套心智） -->
              <div v-if="idleRecurringTasks.length || archivedRecurringTasks.length" class="ac-recur-pools">
                <template v-if="idleRecurringTasks.length">
                  <button type="button" class="ac-pool-toggle" :aria-expanded="recurIdleOpen" @click="recurIdleOpen = !recurIdleOpen">
                    <span class="ac-pool-name">已暂停周期任务</span><b>{{ idleRecurringTasks.length }}</b>
                    <span class="ac-pool-note">不占今日任务 · 记录保留</span>
                    <span class="ac-caret" :class="{open: recurIdleOpen}"><ui-icon name="chevron-right" /></span>
                  </button>
                  <div v-if="recurIdleOpen" class="ac-pool-rows">
                    <div v-for="t in idleRecurringTasks" :key="'idle-' + t.id" class="ac-pool-row" @click="selectedTaskId=t.id">
                      <div class="ac-row-main">
                        <b>{{ t.title }}</b>
                        <div class="ac-row-meta"><span class="ac-tag recur">周期 · {{ taskSchedLabel(t) }}</span><span v-if="t.note" class="ac-row-note">{{ t.note }}</span></div>
                      </div>
                      <div class="ac-row-tools always">
                        <button class="ac-tool" @click.stop="toggleRecurringActive(t)">启用</button>
                        <button class="ac-tool ghost" @click.stop="archiveTask(t)">归档</button>
                      </div>
                    </div>
                  </div>
                </template>
                <template v-if="archivedRecurringTasks.length">
                  <button type="button" class="ac-pool-toggle" :aria-expanded="recurArchOpen" @click="recurArchOpen = !recurArchOpen">
                    <span class="ac-pool-name">已归档周期任务</span><b>{{ archivedRecurringTasks.length }}</b>
                    <span class="ac-pool-note">封存 · 完成记录保留 · 可恢复</span>
                    <span class="ac-caret" :class="{open: recurArchOpen}"><ui-icon name="chevron-right" /></span>
                  </button>
                  <div v-if="recurArchOpen" class="ac-pool-rows">
                    <div v-for="t in archivedRecurringTasks" :key="'arch-' + t.id" class="ac-pool-row dim" @click="selectedTaskId=t.id">
                      <div class="ac-row-main">
                        <b>{{ t.title }}</b>
                        <div class="ac-row-meta"><span class="ac-tag recur">周期 · {{ taskSchedLabel(t) }}</span><span v-if="t.note" class="ac-row-note">{{ t.note }}</span></div>
                      </div>
                      <div class="ac-row-tools always">
                        <button class="ac-tool" @click.stop="restoreRecurringTask(t)">恢复</button>
                        <button class="ac-tool" @click.stop="restoreAndEnableRecurringTask(t)">恢复并启用</button>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
            <div v-else class="ac-empty">今天还没有任务和习惯。写一件要做的事，或加第一个习惯，每天打卡会自动累计强度分。</div>
          </template>
        </section>
        <!-- ============ 列表视图目标区（今日行动下方）：本月目标 / 年度目标，可折叠 ============ -->
        <div class="ac-goal-stack">
          <section class="ac-block ac-block-goal month-goal-card" :class="{collapsed: !acGoalOpen}">
            <header class="ac-block-head">
              <button type="button" class="ac-block-toggle" :aria-expanded="acGoalOpen" @click="acGoalOpen = !acGoalOpen">
                <span class="ac-block-ico month"><ui-icon name="target" /></span>
                <span class="ac-block-title">本月目标</span>
                <span class="ac-block-sub">{{ goalSummary.done }}/{{ goalSummary.total }} 完成 · 平均 {{ goalSummary.avg }} 分</span>
                <span class="ac-block-caret" :class="{open: acGoalOpen}"><ui-icon name="chevron-right" /></span>
              </button>
              <div v-show="acGoalOpen" class="ac-block-tools">
                <button v-if="!goalAdding && canAddGoal" class="btn btn-sm btn-ghost ac-add-btn" @click="openGoalAdd"><ui-icon name="plus" /> 添加目标</button>
              </div>
            </header>
            <template v-if="acGoalOpen">
              <div v-if="goalSummary.items.length" class="goal-check-list">
                <div v-for="g in goalSummary.items" :key="g.id" class="goal-check-row" :class="{done: goalProgressPct(g)>=100}">
                  <button class="action-check" :class="{on: goalProgressPct(g)>=100}"
                          :title="goalProgressPct(g)>=100 ? '标记为未完成' : '标记完成'" @click="toggleGoal(g)">
                    <span v-if="goalProgressPct(g)>=100">✓</span>
                  </button>
                  <span class="gc-text" :class="{done: goalProgressPct(g)>=100}">{{ g.text }}</span>
                  <div class="gc-rating">
                    <button v-for="r in goalRatingOptions" :key="r.key" type="button"
                            class="gc-rat" :class="{on: g.rating===r.key && goalProgressPct(g)>=100, off: goalProgressPct(g)<100}"
                            @click="setGoalRating(g, r.key)">{{ r.label }}</button>
                  </div>
                  <button class="goal-del-x sm" title="删除目标" @click="removeGoal(g.id)">✕</button>
                </div>
              </div>
              <div v-else class="ac-empty">本月还没有目标，去立一个？</div>
              <div v-if="goalAdding" class="goal-add-form">
                <input v-model="gf.text" placeholder="想在本月完成什么？" style="flex:1;min-width:160px" @keyup.enter="addGoal">
                <select v-model="gf.prio" style="width:84px"><option value="高">高</option><option value="中">中</option><option value="低">低</option></select>
                <label class="goal-add-date">截止 <input v-model="gf.dueDate" type="date"></label>
                <button class="btn btn-primary btn-sm" @click="addGoal">添加</button>
                <button class="btn btn-sm btn-ghost" @click="cancelGoalAdd">取消</button>
              </div>
            </template>
          </section>

          <section class="ac-block ac-block-goal month-goal-card" :class="{collapsed: !acYearOpen}">
            <header class="ac-block-head">
              <button type="button" class="ac-block-toggle" :aria-expanded="acYearOpen" @click="acYearOpen = !acYearOpen">
                <span class="ac-block-ico year"><ui-icon name="sprout" /></span>
                <span class="ac-block-title">{{ yYM }} 年度目标</span>
                <span class="ac-block-sub">{{ yearGoalStats.done }}/{{ yearGoalStats.total }} 完成 · 平均 {{ yearGoalStats.avg }} 分</span>
                <span class="ac-block-caret" :class="{open: acYearOpen}"><ui-icon name="chevron-right" /></span>
              </button>
              <div v-show="acYearOpen" class="ac-block-tools">
                <button v-if="!yearAdding && canAddYear" class="btn btn-sm btn-ghost ac-add-btn" @click="openYearAdd"><ui-icon name="plus" /> 添加年度目标</button>
              </div>
            </header>
            <template v-if="acYearOpen">
              <div v-if="yearGoalsOfYear.length" class="goal-check-list">
                <div v-for="g in yearGoalsOfYear" :key="g.id" class="goal-check-row">
                  <span class="gc-text">{{ g.text }}</span>
                  <div class="gc-rating">
                    <button v-for="r in goalRatingOptions" :key="r.key" type="button"
                            class="gc-rat" :class="['r-' + r.key, { on: g.rating===r.key }]"
                            :title="r.label + ' · 记 ' + r.score + ' 分（再点一次取消评价）'"
                            @click="setYearGoalRating(g, r.key)">{{ r.label }}</button>
                  </div>
                  <button class="goal-arch" title="归档（保留记录，可恢复）" @click="archiveYearGoal(g.id)">归档</button>
                  <button class="goal-del-x sm" title="删除目标" @click="removeYearGoal(g.id)">✕</button>
                </div>
              </div>
              <div v-else class="ac-empty">还没有年度目标，添加今年想完成的大事</div>
              <div v-if="yearAdding" class="goal-add-form">
                <input v-model="ygf.text" placeholder="今年想完成的大事…" style="flex:1;min-width:160px" @keyup.enter="addYearGoal">
                <button class="btn btn-primary btn-sm" @click="addYearGoal">添加</button>
                <button class="btn btn-sm btn-ghost" @click="cancelYearAdd">取消</button>
              </div>
              <div v-if="yearGoalArchived.length" class="habit-pool archived">
                <button class="pool-head pool-toggle" @click="yArchOpen = !yArchOpen">
                  <span>已归档 ({{ yearGoalArchived.length }})</span>
                  <span class="pool-note">往年自动归档 · 记录保留 · 点击{{ yArchOpen ? '收起' : '展开' }}</span>
                  <span class="pool-caret" :class="{open: yArchOpen}">⌄</span>
                </button>
                <template v-if="yArchOpen">
                  <div v-for="g in yearGoalArchived" :key="g.id" class="pool-item dim">
                    <span class="pool-name">{{ g.yr }} · {{ g.text }}</span>
                    <span class="pool-sub">{{ g.done ? '已完成' : '未完成' }}</span>
                    <button v-if="g.archived" class="btn btn-sm" @click="restoreYearGoal(g.id)">恢复</button>
                  </div>
                </template>
              </div>
            </template>
          </section>
        </div>

      </div>

      <!-- ============ 看板视图：三列（任务 + 习惯卡片），不显示目标 ============ -->
      <div v-else-if="taskMode==='board'" class="ac-view ac-board-view">
        <div class="kb-board">
          <section v-for="col in boardCols" :key="col.key" class="kb-col" :class="['kb-col-' + col.key, {over: boardOverCol===col.key}]" @dragover.prevent="onBoardDragOver(col.key, $event)" @drop.prevent="onBoardDrop(col.key, $event)">
            <header class="kb-col-head">
              <i class="kb-col-dot" :class="col.key"></i>
              <span class="kb-col-name">{{ col.name }}</span>
              <span class="kb-col-count" :title="'任务 ' + col.taskTotal + ' · 习惯 ' + col.habits.length">{{ col.total }}</span>
            </header>
            <div class="kb-cards">
              <article v-for="h in col.habits" :key="'habit-' + h.id" class="kb-card kb-habit-card" :class="['hb-tone-' + h.tone, {done: h.done, rest: !h.due}]" :title="h.done ? '点击取消打卡' : '点击打卡'" @click="toggleHabit(h.id)">
                <div class="kb-card-top">
                  <button type="button" class="kb-habit-check" :class="{on: h.done}" :aria-label="h.done ? '取消今日打卡' : '完成今日打卡'" @click.stop="toggleHabit(h.id)"><ui-icon v-if="h.done" name="check" /></button>
                  <span class="kb-title">{{ h.name }}</span>
                  <span class="kb-habit-tag">{{ h.group || '习惯' }}</span>
                </div>
                <div class="kb-meta">
                  <span class="kb-chip">习惯</span>
                  <span class="kb-chip">{{ schedLabel(h) }}</span>
                  <span class="kb-chip">强度 {{ habitStrengthPct(h.id) }}%</span>
                  <span v-if="!h.due" class="kb-chip habit-rest">今日无需</span>
                  <span v-if="h.done" class="kb-chip habit-done">已打卡</span>
                </div>
              </article>
              <article v-for="task in col.tasks" :key="task.id" class="kb-card" :class="{selected:selectedTaskId===task.id, dragging:boardDragId===task.id, 'is-done':task.status==='done', 'recur-rest':isRecurringTask(task) && task.schedType==='weekly' && taskRecurState(task).state==='rest'}" :draggable="!isRecurringTask(task)" @dragstart="onBoardDragStart(task, $event)" @dragend="onBoardDragEnd" @click="selectedTaskId=task.id" @drop.stop.prevent="onBoardDropOnCard(col.key, task, $event)">
                <div class="kb-card-top">
                  <span v-if="task.status==='done' || (isRecurringTask(task) && taskRecurState(task).doneToday)" class="kb-checkmark"><ui-icon name="check" /></span>
                  <i v-else class="kb-prio" :class="task.priority!=='none' ? task.priority : ''"></i>
                  <span class="kb-title">{{ task.title }}</span>
                  <details class="kb-menu" @click.stop>
                    <summary aria-label="更多操作"><ui-icon name="ellipsis" /></summary>
                    <div class="kb-menu-pop">
                      <template v-if="isRecurringTask(task)">
                        <button v-if="taskRecurState(task).doneToday" @click.stop="undoAction(task)">取消今日完成</button>
                        <button v-else-if="taskRecurState(task).state !== 'rest'" @click.stop="completeAction(task)">标记今日完成</button>
                        <button v-else disabled>今日无需</button>
                        <button @click.stop="pauseRecurringTask(task)">暂停周期任务</button>
                        <button @click.stop="archiveTask(task)">归档</button>
                      </template>
                      <template v-else>
                        <button v-if="task.status!=='todo'&&task.status!=='inbox'" @click.stop="moveTaskToStatus(task,'todo')">移到待办</button>
                        <button v-if="task.status!=='doing'" @click.stop="moveTaskToStatus(task,'doing')">移到进行中</button>
                        <button v-if="task.status!=='done'" @click.stop="moveTaskToStatus(task,'done')">标记完成</button>
                        <button @click.stop="archiveTask(task)">归档</button>
                      </template>
                    </div>
                  </details>
                </div>
                <p v-if="task.note" class="kb-note">{{ task.note }}</p>
                <div class="kb-meta">
                  <template v-if="isRecurringTask(task)">
                    <span class="kb-chip recur">周期 · {{ taskSchedLabel(task) }}</span>
                    <span class="kb-chip" :class="{ 'habit-rest': taskRecurState(task).state==='rest' && task.schedType==='weekly', overdue: taskRecurState(task).overdue, 'due-today': taskRecurState(task).state==='due' }">{{ taskRecurStateText(task) }}</span>
                  </template>
                  <template v-else>
                    <span v-if="task.dueDate" class="kb-chip" :class="kbDueClass(task)"><ui-icon name="calendar-days" />{{ kbDueLabel(task) }}</span>
                    <span v-if="task.status==='inbox'" class="kb-chip">收集箱</span>
                  </template>
                  <span class="kb-chip list">{{ taskListName(task) }}</span>
                </div>
              </article>
              <div v-if="!col.tasks.length && !col.habits.length" class="kb-empty">暂无任务，拖到这里</div>
            </div>
            <button v-if="col.key==='done'&&col.taskTotal>col.tasks.length" class="kb-more-link" @click="boardDoneOpen=true">查看全部 {{ col.taskTotal }} 条 ›</button>
            <div v-if="boardAdding===col.key" class="kb-composer">
              <input class="kb-add-input" v-model="boardDraftTitle" placeholder="输入标题，回车添加" @keyup.enter="addBoardTask(col.key)" @keyup.esc="boardDraftTitle='';boardAdding=''" @blur="addBoardTask(col.key)">
            </div>
            <button v-else class="kb-add" @click="startBoardAdd(col.key)"><ui-icon name="plus" />添加卡片</button>
          </section>
        </div>
      </div>

      <!-- ============ 日历视图：月历（任务 / 习惯打卡 / 目标截止日） ============ -->
      <div v-else class="ac-view ac-cal-view">
        <section class="ac-block ac-cal-card">
          <header class="ac-cal-head">
            <div class="ac-cal-nav">
              <button class="ac-cal-arrow" @click="shiftCalendarMonth(-1)" aria-label="上个月"><ui-icon name="chevron-left" /></button>
              <h3 class="ac-cal-month">{{ calendarMonthTitle }}</h3>
              <button class="ac-cal-arrow" @click="shiftCalendarMonth(1)" aria-label="下个月"><ui-icon name="chevron-right" /></button>
              <button class="ac-cal-today btn btn-sm btn-ghost" @click="resetCalendar">今天</button>
            </div>
            <div class="ac-cal-legend">
              <span><i class="lg task"></i>任务</span>
              <span><i class="lg habit"></i>习惯</span>
              <span><i class="lg goal"></i>目标</span>
              <span><i class="lg anni"></i>倒数日</span>
              <span><b class="lg-badge rest">休</b>休息</span>
              <span><b class="lg-badge work">班</b>调休</span>
            </div>
          </header>
          <div class="ac-cal-addbar">
            <span class="ac-cal-addbar-label">添加任务</span>
            <input class="task-add-input" v-model="taskDraftTitle" :placeholder="taskCreateDate ? '任务标题，回车保存到 ' + taskCreateDate : '任务标题（先选右侧日期）'" @keyup.enter="addTask">
            <input type="date" v-model="taskCreateDate" aria-label="任务日期">
            <button class="btn btn-primary btn-sm" @click="addTask"><ui-icon name="plus" />添加</button>
          </div>
          <div class="ac-cal-weekdays">
            <span v-for="w in ['一','二','三','四','五','六','日']" :key="w">{{ w }}</span>
          </div>
          <div class="ac-cal-grid">
            <div v-for="day in calendarDays" :key="day.date" class="ac-cal-day" :class="{out: !day.inMonth, today: day.isToday, weekend: day.weekend, rest: day.isRestDay, holiday: day.isHoliday, workday: day.isMakeupWorkday}" :title="day.restTip">
              <div class="ac-cal-dayhead">
                <span class="ac-cal-daynum">{{ day.day }}</span>
                <span class="ac-cal-daystate">
                  <span v-if="day.inMonth && day.isRestDay" class="ac-cal-badge rest">休</span>
                  <span v-else-if="day.inMonth && day.isMakeupWorkday" class="ac-cal-badge work">班</span>
                  <button class="ac-cal-add" :aria-label="'在 ' + day.date + ' 添加任务'" @click="createTaskOnDate(day.date)"><ui-icon name="plus" /></button>
                </span>
              </div>
              <div v-if="day.inMonth && day.holidayFirst" class="ac-cal-holiday">{{ day.holiday }}</div>
              <div v-if="day.inMonth" class="ac-cal-items">
                <template v-if="day.annis.length">
                  <div v-for="a in day.annis.slice(0, 2)" :key="'a' + a.id" class="ac-cal-anni" :title="a.typeLabel + (a.lunar ? '（农历）' : '') + ' · ' + a.name">
                    <ui-icon :name="a.icon" /><span>{{ a.name }}</span>
                  </div>
                  <span v-if="day.annis.length > 2" class="ac-cal-more">+{{ day.annis.length - 2 }} 个倒数日</span>
                </template>
                <button v-for="t in day.tasks.slice(0, 3)" :key="t.id" class="ac-cal-task" :class="{done: taskDoneOn(t, day.date), doing: !isRecurringTask(t) && t.status==='doing', recur: isRecurringTask(t)}" :title="isRecurringTask(t) ? '周期 · ' + taskSchedLabel(t) + ' · ' + t.title : t.title" @click="selectedTaskId=t.id">{{ isRecurringTask(t) ? '↻ ' : '' }}{{ t.title }}</button>
                <span v-if="day.tasks.length > 3" class="ac-cal-more">+{{ day.tasks.length - 3 }} 项任务</span>
                <div v-for="g in day.goals.slice(0, 1)" :key="g.id" class="ac-cal-goal" :title="g.text"><i></i>{{ g.text }}</div>
                <span v-if="day.goals.length > 1" class="ac-cal-more">+{{ day.goals.length - 1 }} 个目标</span>
                <div v-if="day.habitDue" class="ac-cal-habits" :class="{full: day.habitDone >= day.habitDue}"><i></i>习惯 {{ day.habitDone }}/{{ day.habitDue }}</div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- 任务详情抽屉（列表 / 看板 / 日历共用，右侧滑出） -->
      <div v-if="selectedTask" class="ac-drawer-mask" @click="selectedTaskId=''"></div>
      <aside class="task-detail ac-drawer" :class="{open: !!selectedTask}">
        <template v-if="selectedTask">
          <div class="ac-drawer-head">
            <b>任务详情</b>
            <button class="ac-drawer-close" aria-label="关闭详情" @click="selectedTaskId=''">✕</button>
          </div>
          <label>任务名称<input v-model="selectedTask.title" @change="saveTasks"></label>
          <label v-if="!isRecurringTask(selectedTask)">状态<select v-model="selectedTask.status" @change="onTaskStatusChange(selectedTask)"><option value="inbox">收集箱</option><option value="todo">待办</option><option value="doing">进行中</option><option value="done">已完成</option></select></label>
          <label v-else>周期排程<span class="ac-detail-list">
            <select :value="selectedTask.schedType || 'none'" aria-label="周期排程" @change="setTaskSchedule(selectedTask.id, $event.target.value, selectedTask.schedN)">
              <option value="none">单次</option>
              <option value="daily">每天</option>
              <option value="everyN">每 N 天</option>
              <option value="weekly">每周 N 次</option>
              <option value="weeklyOn">每周几</option>
              <option value="monthly">每月几号</option>
            </select>
            <select v-if="selectedTask.schedType === 'weeklyOn'" :value="selectedTask.schedN" aria-label="星期几" style="width:80px" @change="setTaskSchedule(selectedTask.id, selectedTask.schedType, +$event.target.value)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
            <input v-else-if="selectedTask.schedType && selectedTask.schedType !== 'none' && selectedTask.schedType !== 'daily'" type="number" min="1" max="365" :value="selectedTask.schedN" aria-label="排程参数" style="width:72px" @change="setTaskSchedule(selectedTask.id, selectedTask.schedType, +$event.target.value)">
            <span class="ac-meta-plain">{{ taskRecurStateText(selectedTask) }}</span>
          </span></label>
          <label>清单<span class="ac-detail-list"><select v-model="selectedTask.listId" @change="saveTasks"><option v-for="list in taskListRows" :key="list.id" :value="list.id">{{ list.name }}</option></select><button class="btn btn-sm btn-ghost" title="新建清单" @click="newTaskList">＋ 新建</button></span></label>
          <label>{{ isRecurringTask(selectedTask) ? '周期起始日' : '日期' }}<input type="date" v-model="selectedTask.dueDate" @change="saveTasks"></label>
          <label>优先级<select v-model="selectedTask.priority" @change="saveTasks"><option value="none">无</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>
          <label>备注<textarea v-model="selectedTask.note" :placeholder="isRecurringTask(selectedTask) ? '固定地点 / 时间 / 注意事项（每个周期沿用）' : ''" rows="5" @change="saveTasks"></textarea></label>
          <div class="ac-drawer-actions">
            <button v-if="!isRecurringTask(selectedTask) || taskRecurState(selectedTask).state !== 'rest'" class="btn btn-sm" @click="toggleTask(selectedTask)">{{ isRecurringTask(selectedTask) ? (taskRecurState(selectedTask).doneToday ? '取消今日完成' : '标记今日完成') : (selectedTask.status==='done' ? '恢复待办' : '标记完成') }}</button>
            <span v-else class="btn btn-sm ac-drawer-today-off" aria-disabled="true">今日无需</span>
            <button v-if="isRecurringTask(selectedTask)" class="btn btn-sm btn-ghost" @click="toggleRecurringActive(selectedTask)">{{ (selectedTask.active === false || selectedTask.status === 'archived') ? '启用周期任务' : '暂停周期任务' }}</button>
            <button class="btn btn-sm btn-ghost" @click="archiveTask(selectedTask)">归档任务</button>
          </div>
          <small>来源：{{ actionSourceLabel(selectedTask) }}</small>
        </template>
        <div v-else class="task-detail-empty">选择一项任务查看详情</div>
      </aside>
    </section>
  `;

  T.countdown = `
    <section v-if="page==='countdown'" class="countdown-page">
      <div class="page-head countdown-head">
        <div><span class="page-kicker">重要的日子</span><h1>倒数日</h1><p>记住那些值得期待、值得庆祝的日子。</p></div>
        <div class="countdown-head-actions">
          <button v-if="!notifOn" class="btn btn-sm" @click="enableNotif"><ui-icon name="bell" /> 开启桌面提醒</button>
          <span v-else class="tag anni-on"><ui-icon name="bell" /> 已开启提醒</span>
          <button class="btn btn-primary" @click="openAddAnni"><ui-icon name="plus" /> 添加倒数日</button>
        </div>
      </div>

      <div class="countdown-hero card" v-if="anniNext">
        <div class="countdown-hero-icon">{{ anniNext.meta.ico }}</div>
        <div class="countdown-hero-copy"><span>下一个重要日子</span><h2>{{ anniNext.name }}</h2><p>{{ anniNext.dateLabel }} · {{ anniNext.occDate }}<template v-if="anniNext.note"> · {{ anniNext.note }}</template></p></div>
        <strong>{{ anniNext.days === 0 ? '今天' : '还有 ' + anniNext.days + ' 天' }}</strong>
      </div>
      <div v-else class="countdown-empty card"><div class="countdown-empty-icon"><ui-icon name="calendar-days" /></div><h2>还没有倒数日</h2><p>添加生日、纪念日或任何值得记住的日子。</p><button class="btn btn-primary" @click="openAddAnni"><ui-icon name="plus" /> 添加第一个倒数日</button></div>

      <div class="card anni-card">
        <div class="card-title"><h3><span class="t-ico t-rose"><ui-icon name="cake" /></span>近期提醒</h3><span class="muted small">提前 {{ anniLead }} 天显示</span></div>
        <div v-if="anniUpcoming.length" class="anni-up">
          <div v-for="d in anniUpcoming" :key="d.id" class="anni-row" :class="{today:d.isToday}">
            <span class="anni-ico">{{ d.meta.ico }}</span>
            <div class="anni-main"><div class="anni-name"><b>{{ d.name }}</b><span class="tag">{{ d.meta.label }}</span><span v-if="anniExtraText(d)" class="anni-age">{{ anniExtraText(d) }}</span></div><div class="anni-sub">{{ d.dateLabel }} · {{ d.occDate }}<span v-if="d.note"> · {{ d.note }}</span></div></div>
            <span class="anni-days" :class="{now:d.isToday}">{{ anniWhenText(d) }}</span>
          </div>
        </div>
        <div v-else class="anni-next muted">未来 {{ anniLead }} 天没有提醒</div>
      </div>

      <div class="card anni-card">
        <div class="card-title"><h3><span class="t-ico t-blue"><ui-icon name="calendar-days" /></span>全部日子</h3><button v-if="!anniFormOpen" class="btn btn-primary btn-sm" @click="openAddAnni"><ui-icon name="plus" /> 添加</button></div>
        <div v-if="anniFormOpen" class="anni-form">
          <div class="form-row"><input v-model="af.name" placeholder="称呼，如：妈妈 / 我们" style="flex:1;min-width:140px" @keyup.enter="submitAnni"><select v-model="af.type" style="width:112px"><option value="birthday">🎂 生日</option><option value="anniversary">💞 纪念日</option><option value="once">📌 特别的日子</option></select><div class="seg"><button type="button" :class="{on:!af.lunar}" @click="af.lunar=false;clampAfDay()">公历</button><button type="button" :class="{on:af.lunar}" @click="af.lunar=true;clampAfDay()">农历</button></div></div>
          <div class="form-row"><input v-model.number="af.year" type="number" min="1900" max="2100" :placeholder="af.type==='once'?'年份（必填）':'出生/起始年（可选）'" style="width:168px"><select v-model.number="af.month" @change="clampAfDay" style="width:104px"><option v-for="mo in afMonthOptions" :key="mo.value" :value="mo.value">{{ mo.label }}</option></select><select v-model.number="af.day" style="width:92px"><option v-for="dd in afDayOptions" :key="dd.value" :value="dd.value">{{ dd.label }}</option></select><label v-if="af.lunar" class="anni-leap" :class="{off:!afLeapPossible}" :title="afLeapPossible?'该农历年有此闰月':'闰月不是每年都有，需先填写出生/起始年且该年确有此闰月'"><input type="checkbox" v-model="af.leap" :disabled="!afLeapPossible" @change="clampAfDay"> 闰月</label><input v-model="af.note" placeholder="备注（可选）" style="flex:1;min-width:120px"></div>
          <div class="form-row"><button class="btn btn-primary btn-sm" @click="submitAnni">{{ editingAnniId ? '保存修改' : '+ 添加' }}</button><button class="btn btn-sm" @click="cancelAnniForm">取消</button><span v-if="af.lunar && af.leap && !afLeapPossible" class="small" style="color:var(--rose)">该农历年没有这个闰月</span></div>
        </div>
        <div v-if="!anniAll.length && !anniFormOpen" class="anni-next muted">还没有记录。添加家人生日或重要纪念日。</div>
        <div v-for="d in anniAll" :key="d.id" class="anni-row anni-all-row" :class="{passed:d.passed}"><span class="anni-ico">{{ d.meta.ico }}</span><div class="anni-main"><div class="anni-name"><b>{{ d.name }}</b><span class="tag">{{ d.meta.label }}</span><span v-if="d.lunar" class="tag">农历</span><span v-if="anniExtraText(d)" class="anni-age">{{ anniExtraText(d) }}</span></div><div class="anni-sub">{{ d.dateLabel }}<span v-if="d.occDate"> · 下次 {{ d.occDate }}</span><span v-if="d.note"> · {{ d.note }}</span></div></div><span class="anni-days" :class="{now:d.isToday}">{{ d.passed ? '已过' : anniWhenText(d) }}</span><button class="hl-x" title="编辑" @click="startEditAnni(d)">✎</button><button class="hl-del" title="删除" @click="removeAnni(d)">✕</button></div>
      </div>
    </section>
`;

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
                  <stop offset="0%" stop-color="#2f8f5b" stop-opacity="0.26"/>
                  <stop offset="100%" stop-color="#2f8f5b" stop-opacity="0.02"/>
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
                    <stop offset="0%" stop-color="#4a8fd6" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="#4a8fd6" stop-opacity="0.02"/>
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
                    <stop offset="0%" stop-color="#d29a3e" stop-opacity="0.30"/>
                    <stop offset="100%" stop-color="#d29a3e" stop-opacity="0.02"/>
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


  /* 理财页：内联组件挂载点（原 iframe 嵌入式方案已废弃） */
  T.wealth = `
    <section v-if="page==='wealth'" class="wd-page-host">
      <wealth-panel />
    </section>
`;

  /* 理财面板模板（结构对齐主壳卡片设计系统，根节点 .wd-page 作为样式作用域） */
  T.wealthPanel = `
<div class="wd-page">
  <header class="topbar">
    <div class="topbar-left">
      <span class="topbar-sub" v-if="dataTime">行情 {{ dataTime }}</span>
      <span class="badge badge-warn" v-if="staleCount > 0" title="行情数据需要更新">🔔 {{ staleCount }} 项数据待更新</span>
    </div>
    <div class="topbar-right">
      <span class="total-assets" v-if="totalAssets > 0">总资产 ¥{{ fmt(totalAssets) }}</span>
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

  T.tail = `
    <div v-if="quickOpen" class="overlay quick-overlay" @click.self="closeQuick">
      <div class="modal quick-modal" role="dialog" aria-modal="true" aria-label="快速捕捉">
        <div class="modal-head">
        <h3><ui-icon :name="quickType==='action' ? 'plus' : quickType==='goal' ? 'target' : quickType==='fun' ? 'heart' : 'wallet'" />{{ quickType==='action' ? '快速添加任务' : quickType==='goal' ? '快速添加目标' : quickType==='fun' ? '记录趣事' : '记一笔大笔收支' }}</h3>
          <button class="close-x" aria-label="关闭" @click="closeQuick">✕</button>
        </div>
        <p class="quick-help" v-if="quickType==='action'">先写下要做的下一步，截止日期可以稍后补。</p>
        <p class="quick-help" v-else-if="quickType==='goal'">提交后会打开目标页，你可以继续补充进度和优先级。</p>
        <p class="quick-help" v-else-if="quickType==='fun'">记录一个值得回看的瞬间，不需要写得完整。</p>
        <p class="quick-help" v-else>只记影响复盘的大笔收入或支出，日常小额账单不用逐笔录入。</p>

        <div v-if="quickType==='action'" class="quick-form">
          <input v-model="quickDraft.title" placeholder="用动词写，例如：预约体检" @keyup.enter="submitQuick">
          <div class="quick-form-row"><input v-model="quickDraft.dueDate" type="date" aria-label="截止日期"><select v-model="quickDraft.status" aria-label="行动状态"><option value="next">下一步</option><option value="inbox">稍后整理</option></select></div>
        </div>
        <div v-else-if="quickType==='goal'" class="quick-form"><input v-model="quickDraft.goalText" placeholder="想在本月完成什么？" @keyup.enter="submitQuick"></div>
        <div v-else-if="quickType==='fun'" class="quick-form"><textarea v-model="quickDraft.funContent" rows="4" placeholder="今天有什么值得记住？" @keyup.ctrl.enter="submitQuick"></textarea></div>
        <div v-else class="quick-form">
          <div class="quick-form-row"><select v-model="quickDraft.txType"><option value="out">支出</option><option value="in">收入</option></select><input v-model.number="quickDraft.txAmount" type="number" min="0" step="0.01" placeholder="金额"><select v-model="quickDraft.txCategory"><option v-for="c in (quickDraft.txType==='in' ? settings.inCats : settings.outCats)" :key="c">{{ c }}</option></select></div>
          <input v-model="quickDraft.txNote" placeholder="备注（可选）" @keyup.enter="submitQuick">
        </div>
        <div class="quick-actions"><button class="btn btn-ghost" @click="closeQuick">取消</button><button class="btn btn-primary" @click="submitQuick">保存</button></div>
      </div>
    </div>

    <section v-if="page==='mine'" class="settings-page">
      <header class="settings-hero">
        <span class="settings-hero-ico"><ui-icon name="settings" /></span>
        <div>
          <h1>设置</h1>
          <p>外观、评分规则、收支分类与数据管理</p>
        </div>
      </header>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>外观</h2>
          <p>亮色或暗色主题，切换后立即生效</p>
        </div>
        <div class="settings-sec-body">
          <div class="theme-choices" role="group" aria-label="选择外观主题">
            <button type="button" class="theme-choice" :class="{active: settings.theme === 'light'}" @click="setTheme('light')" :aria-pressed="settings.theme === 'light'">☀️ 浅色</button>
            <button type="button" class="theme-choice" :class="{active: settings.theme === 'dark'}" @click="setTheme('dark')" :aria-pressed="settings.theme === 'dark'">🌙 深色</button>
          </div>
        </div>
      </section>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>复盘评分</h2>
          <p>周评分维度与月评分权重</p>
        </div>
        <div class="settings-sec-body settings-cols">
          <div class="settings-field">
            <h3>周评分维度</h3>
            <div class="chip-list">
              <span v-for="(d,i) in settings.weekDims" :key="d" class="chip">{{ d }}<button class="x" @click="removeDim(i)">✕</button></span>
              <button class="btn btn-sm btn-ghost" @click="addDim">+ 添加</button>
            </div>
          </div>
          <div class="settings-field">
            <h3>月评分权重 <em>三项之和须为 100</em></h3>
            <div class="weight-grid">
              <label class="weight-item"><span>周评分平均</span><span class="weight-input"><input type="number" v-model.number="settings.weights.week"><i>%</i></span></label>
              <label class="weight-item"><span>目标完成度</span><span class="weight-input"><input type="number" v-model.number="settings.weights.goal"><i>%</i></span></label>
              <label class="weight-item"><span>习惯强度</span><span class="weight-input"><input type="number" v-model.number="settings.weights.habit"><i>%</i></span></label>
            </div>
            <button class="btn btn-primary btn-sm" @click="saveWeights">保存权重</button>
          </div>
        </div>
      </section>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>收支分类</h2>
          <p>记账可用的支出与收入分类</p>
        </div>
        <div class="settings-sec-body settings-cols">
          <div class="settings-field">
            <h3>支出分类</h3>
            <div class="chip-list">
              <span v-for="(c,i) in settings.outCats" :key="c" class="chip">{{ c }}<button class="x" @click="removeCat(i)">✕</button></span>
              <button class="btn btn-sm btn-ghost" @click="addCat">+ 添加</button>
            </div>
          </div>
          <div class="settings-field">
            <h3>收入分类</h3>
            <div class="chip-list">
              <span v-for="(c,i) in settings.inCats" :key="'in'+c" class="chip">{{ c }}<button class="x" @click="removeInCat(i)">✕</button></span>
              <button class="btn btn-sm btn-ghost" @click="addInCat">+ 添加</button>
            </div>
          </div>
        </div>
      </section>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>Obsidian 同步</h2>
          <p>月度收支与复盘报告的导出目录</p>
        </div>
        <div class="settings-sec-body">
          <div class="settings-inline">
            <input class="settings-path-input" v-model="obsDir" placeholder="例如 D:\Obsidian\月度收支" aria-label="Obsidian 财务目录">
            <button class="btn btn-primary btn-sm" @click="saveObsDir">保存</button>
          </div>
          <p class="settings-note">存放「YYYY-MM月度收支.md / 月度复盘报告.md」的文件夹；填你自己的 Obsidian 库路径，留空则不同步。</p>
        </div>
      </section>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>备份与迁移</h2>
          <p>导出备份，或导入旧数据</p>
        </div>
        <div class="settings-sec-body">
          <div class="settings-actions">
            <button class="btn btn-primary btn-sm" @click="doExport">导出备份 JSON</button>
            <label class="btn btn-sm" style="cursor:pointer">导入备份 <input type="file" accept=".json" style="display:none" @change="onImportFile"></label>
            <span class="settings-divider" aria-hidden="true"></span>
            <button class="btn btn-sm" @click="doMigrate">从旧网页版迁移</button>
            <span class="settings-hint">读取旧版 localStorage（lifeSystem_v1）</span>
          </div>
          <p class="settings-note">{{ dbMode === 'db' ? 'SQLite 是主存储，仍建议定期导出 JSON 备份。' : '数据保存在当前浏览器，换浏览器或清缓存前先导出备份。' }}</p>
        </div>
      </section>

      <section class="settings-sec">
        <div class="settings-sec-head">
          <h2>数据库</h2>
          <p>存储状态、数据量与备份恢复</p>
        </div>
        <div class="settings-sec-body">
          <div class="settings-status">
            <span class="settings-pill" :class="{ok: dbMode === 'db'}">{{ dbMode === 'db' ? 'SQLite 数据库' : 'localStorage（降级）' }}</span>
            <button v-if="dbMode === 'db'" class="btn btn-sm" @click="loadDbStats">刷新状态</button>
          </div>
          <p class="settings-note settings-path">{{ storageHint }}</p>
          <div v-if="dbMode === 'db'" class="db-stats">
            <div v-for="(s,k) in dbStats" :key="k" class="db-row">
              <span class="db-k">{{ k }}</span>
              <span class="db-n">{{ s.alive }}</span>
              <span class="db-d" v-if="s.deleted">已删 {{ s.deleted }}</span>
            </div>
          </div>
          <div v-if="dbMode === 'db'" class="settings-actions">
            <button class="btn btn-sm" @click="runDbDiagnosis">运行数据诊断</button>
            <button class="btn btn-sm" @click="backupDbNow">备份 SQLite</button>
            <button class="btn btn-sm" @click="purgeDb">清理 30 天前已删记录</button>
            <span class="settings-hint">删除走软删，可恢复；这里只清理长期躺在回收站里的旧数据。</span>
          </div>
          <p v-if="dbMode === 'db' && dbDiagnosis" class="settings-note">诊断：错误 {{ dbDiagnosis.errors.length }} 项，提醒 {{ dbDiagnosis.warnings.length }} 项</p>
          <p v-if="dbMode === 'db' && lastDbBackup" class="settings-note">最近 SQLite 备份：{{ lastDbBackup }}</p>
          <div v-if="dbMode === 'db'" class="backup-panel">
            <div class="settings-actions">
              <button class="btn btn-sm" @click="loadBackups">刷新备份列表</button>
              <span class="settings-hint">每天首次启动会自动存一份快照；恢复前会先给当前库留一份保护备份，恢复后页面重新载入。</span>
            </div>
            <p v-if="!backups.length" class="settings-note">还没有备份文件。点上面的「备份 SQLite」先存一份。</p>
            <ul v-else class="backup-list">
              <li v-for="b in backups" :key="b.file">
                <span class="bk-when">{{ b.mtime.replace('T', ' ').slice(0, 16) }}</span>
                <span class="bk-meta">{{ Math.round(b.size / 1024) }} KB · {{ b.kind === 'guard' ? '恢复前保护备份' : '快照' }} · {{ b.integrity === 'ok' ? '完整性正常' : '完整性异常' }}</span>
                <button class="btn btn-sm btn-danger" :disabled="b.integrity !== 'ok'" @click="restoreFromBackup(b)">恢复</button>
              </li>
            </ul>
          </div>
          <p v-if="dbMode !== 'db'" class="settings-note">用 启动生活系统.bat 启动本地服务即自动切到 SQLite 数据库模式。</p>
        </div>
      </section>
    </section>

    <div v-if="confirmDialog" class="overlay confirm-overlay" @click.self="resolveConfirm(false)">
      <div class="modal confirm-modal" role="dialog" aria-modal="true" :aria-label="confirmDialog.title">
        <div class="modal-head">
          <h3>{{ confirmDialog.title }}</h3>
          <button class="close-x" aria-label="取消" @click="resolveConfirm(false)">✕</button>
        </div>
        <p class="confirm-message">{{ confirmDialog.message }}</p>
        <div class="confirm-actions">
          <button class="btn btn-ghost" autofocus @click="resolveConfirm(false)">{{ confirmDialog.cancelText }}</button>
          <button class="btn" :class="confirmDialog.danger ? 'btn-danger' : 'btn-primary'" @click="resolveConfirm(true)">{{ confirmDialog.confirmText }}</button>
        </div>
      </div>
    </div>

    <div v-if="promptDialog" class="overlay confirm-overlay" @click.self="resolvePrompt(false)">
      <div class="modal confirm-modal prompt-modal" role="dialog" aria-modal="true" :aria-label="promptDialog.title">
        <div class="modal-head">
          <h3>{{ promptDialog.title }}</h3>
          <button class="close-x" aria-label="取消" @click="resolvePrompt(false)">✕</button>
        </div>
        <div class="confirm-message">
          <input class="prompt-input" v-model="promptDialog.value" :placeholder="promptDialog.placeholder" :aria-label="promptDialog.title" @keyup.enter="resolvePrompt(true)">
        </div>
        <div class="confirm-actions">
          <button class="btn btn-ghost" @click="resolvePrompt(false)">{{ promptDialog.cancelText }}</button>
          <button class="btn btn-primary" @click="resolvePrompt(true)">{{ promptDialog.confirmText }}</button>
        </div>
      </div>
    </div>

    <div class="footer-note">生活系统 v3.0 · 数据全部留在本机</div>
  </main>
</div>
`;

  /* 行动中心首屏已独立为「行动优先」模板（今日任务 + 习惯打卡 + 周期折叠），
   * 不再运行时复用月度仪表盘；月度仪表盘回归独立「复盘」页（dashboard）。 */

  T.full = [T.head, T.actionCenter, T.today, T.countdown, T.goals, T.dashboard, T.review, T.wealth, T.health, T.shop, T.tail].join("\n");
  window.TPL = T;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates", [], T);
})();

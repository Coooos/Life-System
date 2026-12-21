/* templates/head.js — 主壳布局：侧边栏 + 主区头部（含行动中心顶部三卡、小月历、倒数日、视图切换）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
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
    <button class="sb-theme" type="button" @click="setTheme(settings.theme === 'dark' ? 'light' : 'dark')" :aria-label="'切换主题，当前为' + (settings.theme === 'dark' ? '午夜终端' : '日间终端')" :title="'切换到' + (settings.theme === 'dark' ? '日间终端（浅色）' : '午夜终端（暗色）')">
      <ui-icon :name="settings.theme === 'dark' ? 'moon' : 'sun'" />
      <span class="sb-theme-name">{{ settings.theme === 'dark' ? '午夜终端' : '日间终端' }}</span>
      <span class="sb-theme-tag">切换</span>
    </button>
    <button class="sb-backup" @click="doExport"><ui-icon name="download" />导出本地备份</button>
    <div class="sb-status">
      <div class="save-state" :class="'save-' + saveState.state" role="status" aria-live="polite">
        <span v-if="saveState.state === 'saving'">保存中…</span>
        <span v-else-if="saveState.state === 'failed'">保存失败</span>
        <span v-else-if="saveState.state === 'local'">仅保存在当前浏览器</span>
        <span v-else>已保存</span>
        <button v-if="saveState.state === 'failed'" class="btn btn-sm btn-ghost" @click="retrySave">重试</button>
      </div>
      <div class="data-source-note" :title="storageHint">{{ storageHint }}</div>
    </div>
  </aside>
  <div v-if="navOpen" class="nav-mask" @click="navOpen=false"></div>

  <main class="main">
    <button class="nav-toggle" @click="navOpen=true" aria-label="打开导航"><ui-icon name="menu" /></button>

    <div v-if="msg" class="msg msg-ok" role="status" aria-live="polite">{{ msg }}</div>
    <div v-if="err" class="msg msg-err" role="alert">{{ err }}</div>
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
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.head", ["ui.templates"], T.head);
})();

/* templates/action-center.js — 行动中心（列表 / 看板 / 日历三视图共用）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
T.actionCenter = `
    <section v-if="page==='action-center'" class="action-center-page">

      <!-- ============ 列表视图（方案 A 今日主舱）：左 7 今日习惯（胶囊窄卡）+ 今日任务（大卡）｜右 5 周节奏 / 本月目标 / 倒数日；年度目标保留在右栏下方 ============ -->
      <div v-if="taskMode==='list'" class="ac-view ac-list-view">
       <div class="ac-deck-grid">
        <div class="ac-deck-col-left">
        <!-- ① 今日习惯：独立窄卡（2026-12-27 方案 A 上下分卡 · 习惯胶囊条）；排程 / 归档 / 子任务收进点开的详情面板 -->
        <section class="ac-block ac-habits-dock" aria-label="今日习惯">
          <header class="ac-block-head ac-habits-head">
            <span class="ac-block-ico habit"><ui-icon name="sprout" /></span>
            <span class="ac-deck-head-titles ac-habits-titles">
              <span class="ac-block-title">今日习惯</span>
              <span class="ac-deck-kicker-en">HABITS</span>
            </span>
            <span class="ac-deck-head-count">{{ deckHabitProgress.done }} / {{ deckHabitProgress.total }} 完成</span>
            <span class="ac-habits-streak">连续 {{ deckStreakDays }} 天</span>
            <div class="ac-block-tools">
              <button v-if="!habitFormOpen" class="btn btn-sm btn-ghost ac-add-btn" @click="habitFormOpen=true"><ui-icon name="plus" /> 添加习惯</button>
            </div>
          </header>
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
          <div v-if="centerHabits.length" class="ac-habit-chips">
            <div v-for="h in centerHabits" :key="h.id" class="ac-habit-chip" :class="{done: isDone(h.id), rest: !habitDueOn(h.id), open: habitDockOpen === h.id}" :data-habit-id="h.id">
              <button type="button" class="ac-hchip-check" :class="{on: isDone(h.id)}" :aria-label="(isDone(h.id) ? '取消打卡：' : '完成打卡：') + h.name" :aria-pressed="isDone(h.id)" @click="toggleHabit(h.id)"><ui-icon v-if="isDone(h.id)" name="check" /></button>
              <button type="button" class="ac-hchip-main" :aria-expanded="habitDockOpen === h.id ? 'true' : 'false'" :title="h.name + ' · 点开看排程 / 子任务'" @click="toggleHabitDock(h)">
                <b>{{ h.name }}</b>
                <span class="ac-hchip-meter" aria-hidden="true"><i :style="{width: habitStrengthPct(h.id) + '%'}"></i></span>
                <span class="ac-hchip-pct">{{ habitStrengthPct(h.id) }}%</span>
                <span v-if="habitChecklistSummary(h).total" class="ac-hchip-sub">{{ habitChecklistSummary(h).done }}/{{ habitChecklistSummary(h).total }}</span>
              </button>
            </div>
          </div>
          <div v-else-if="!habitFormOpen" class="ac-habits-empty">还没有进行中的习惯。点「添加习惯」加一个，每天打卡会自动累计强度分。</div>
          <template v-for="h in centerHabits">
            <div v-if="habitDockOpen === h.id" :key="'hd-' + h.id" class="ac-habit-detail">
              <div class="ac-hd-top">
                <span class="ac-hd-name">{{ h.name }}</span>
                <span class="ac-hd-meta"><span class="type-badge type-habit">习惯</span>{{ h.group }} · 强度 {{ habitStrengthPct(h.id) }}% · {{ schedLabel(h) }}<template v-if="!habitDueOn(h.id)"> · 今日无需</template><template v-if="isMissHabit(h.id)"> · 已放弃</template></span>
                <div class="ac-hd-tools habit-tools">
                  <select class="hl-sched" :value="h.schedType || 'daily'" aria-label="排程" @change="setHabitSchedule(h.id, $event.target.value, h.schedN)">
                    <option value="daily">每天</option>
                    <option value="everyN">每 N 天</option>
                    <option value="weekly">每周 N 次</option>
                  </select>
                  <input v-if="(h.schedType || 'daily') !== 'daily'" class="hl-sched-n" type="number" min="1" max="30" :value="h.schedN" aria-label="排程次数" @change="setHabitSchedule(h.id, h.schedType, +$event.target.value)">
                  <button type="button" class="ac-tool ghost" title="归档（不再坚持；打卡记录与历史统计保留，可恢复）" @click="archiveHabit(h.id)">归档</button>
                </div>
              </div>
              <div class="ac-habit-sub">
                <div v-if="habitChecklistSummary(h).total" class="ac-hsub-list">
                  <div v-for="it in habitChecklistItems(h)" :key="it.id" class="ac-hsub-row" :class="{done: it.done}">
                    <button type="button" class="ac-hsub-check" :class="{on: it.done}" :aria-label="(it.done ? '取消勾选子任务：' : '勾选子任务：') + it.text" :aria-pressed="it.done" @click="toggleHabitSubtask(h, it.id)"><ui-icon v-if="it.done" name="check" /></button>
                    <input class="ac-hsub-text" :value="it.text" :aria-label="'习惯子任务：' + it.text" @change="renameHabitSubtask(h, it.id, $event)" @keydown.enter.prevent="$event.target.blur()">
                    <button type="button" class="ac-hsub-del" :aria-label="'删除子任务：' + it.text" title="删除子任务" @click="removeHabitSubtask(h, it.id)">✕</button>
                  </div>
                </div>
                <div v-if="habitSubtaskFor === h.id" class="ac-hsub-addwrap">
                  <input class="ac-hsub-input" v-model="habitSubtaskDraft" placeholder="子任务内容，回车保存" :aria-label="'给习惯 ' + h.name + ' 添加子任务'" @keydown.enter.prevent="addHabitSubtask(h)" @keydown.esc.prevent="cancelHabitSubtask()">
                  <button type="button" class="btn btn-sm" :disabled="!habitSubtaskDraft || !habitSubtaskDraft.trim()" @click="addHabitSubtask(h)">添加</button>
                  <button type="button" class="btn btn-sm btn-ghost" @click="cancelHabitSubtask()">取消</button>
                </div>
                <button v-else type="button" class="ac-hsub-open" :aria-label="'添加子任务：' + h.name" @click="openHabitSubtask(h)"><ui-icon name="plus" /><span>添加子任务</span></button>
                <span v-if="habitChecklistSummary(h).total" class="ac-hsub-prog">{{ habitChecklistSummary(h).done }}/{{ habitChecklistSummary(h).total }}</span>
              </div>
            </div>
          </template>
        </section>

        <!-- ② 今日任务：独立大卡（列表内部滚动；习惯不再挤占它的空间） -->
        <section class="ac-block ac-block-today" :class="{collapsed: !acTaskOpen}">
          <header class="ac-block-head ac-deck-today-head">
            <button type="button" class="ac-block-toggle" :aria-expanded="acTaskOpen" @click="acTaskOpen = !acTaskOpen">
              <span class="ac-block-ico task"><ui-icon name="list-todo" /></span>
              <span class="ac-deck-head-titles">
                <span class="ac-block-title">今日任务</span>
                <span class="ac-deck-kicker-en">TASKS</span>
              </span>
              <span class="ac-block-caret" :class="{open: acTaskOpen}"><ui-icon name="chevron-right" /></span>
            </button>
            <span class="ac-deck-head-count">{{ deckTaskProgress.done }} / {{ deckTaskProgress.total }} 完成</span>
            <div v-show="acTaskOpen" class="ac-block-tools">
              <button class="ac-text-link" @click="setTaskMode('board')">全部任务看板 <ui-icon name="arrow-right" /></button>
              <button class="btn btn-sm btn-ghost rec-entry-btn" @click="goPage('recurring')"><ui-icon name="calendar-days" /> 周期总览</button>
              <button v-if="!actionFormOpen" class="btn btn-sm btn-ghost ac-add-btn" @click="openActionForm"><ui-icon name="plus" /> 添加任务</button>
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
            <div v-if="actionList.length || recurringRestTasks.length || doneTodayActions.length || endedRecurringTasks.length || idleRecurringTasks.length || archivedRecurringTasks.length || archivedOneOffTasks.length" class="action-list ac-rows ac-cards">
              <div v-for="a in actionList" :key="a.id" class="ac-row ac-task-row" :class="{selected: selectedTaskId===a.id}" tabindex="0" @click="selectedTaskId=a.id" @keydown.enter.space.self.prevent="selectedTaskId=a.id">
                <button class="ac-check" :aria-label="'完成：' + a.title" @click.stop="completeAction(a)"></button>
                <div class="ac-row-main">
                  <b>{{ a.title }}</b>
                  <div class="ac-row-meta">
                    <span class="ac-tag list">{{ taskListName(a) }}</span>
                    <span v-if="taskChecklistSummary(a).total" class="ac-tag subtask" :class="{done: taskChecklistSummary(a).allDone}"><ui-icon name="list-todo" />子任务 {{ taskChecklistSummary(a).done }}/{{ taskChecklistSummary(a).total }}</span>
                    <template v-if="isRecurringTask(a)">
                      <span class="ac-tag recur">周期 · {{ taskSchedLabel(a) }}</span>
                      <span class="ac-tag date" :class="{overdue: taskRecurState(a).overdue}">{{ taskRecurStateText(a) }}</span>
                    </template>
                    <template v-else>
                      <span v-if="a.status==='doing'" class="ac-tag doing">进行中</span>
                      <span v-if="a.priority!=='none'" class="ac-tag" :class="'prio-' + a.priority">{{ a.priority==='high'?'高':a.priority==='medium'?'中':'低' }}优先</span>
                      <span v-if="a.dueDate" class="ac-tag date" :class="{overdue: a.dueDate < todayStr}"><ui-icon name="calendar-days" />{{ a.dueDate < todayStr ? '已过期 ' + a.dueDate : a.dueDate === todayStr ? '今天截止' : a.dueDate.slice(5) }}</span>
                    </template>
                    <span v-if="taskRemindLabel(a)" class="ac-tag task-remind">⏰ {{ taskRemindLabel(a) }}</span>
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
                    <select class="hl-sched" :value="a.schedType || 'none'" aria-label="周期排程" @click.stop @change.stop="setTaskSchedule(a.id, $event.target.value, a.schedN, $event)">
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
                    <select v-if="a.schedType === 'weeklyOn'" class="hl-sched-n" :value="a.schedN" aria-label="星期几" @click.stop @change.stop="setTaskSchedule(a.id, a.schedType, +$event.target.value, $event)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
                    <input v-else-if="a.schedType === 'everyN' || a.schedType === 'weekly' || a.schedType === 'monthly'" class="hl-sched-n" type="number" :min="schedMin(a.schedType)" :max="schedMax(a.schedType)" :value="a.schedN" aria-label="排程参数" @click.stop @change.stop="setTaskSchedule(a.id, a.schedType, +$event.target.value, $event)">
                    <span v-else-if="a.schedType === 'weeklyDays' || a.schedType === 'monthlyWeekday' || a.schedType === 'yearly' || a.schedType === 'lunarYearly'" class="hl-sched-label" title="在抽屉里编辑详细参数">{{ taskSchedLabel(a) }}</span>
                    <button class="ac-tool" title="暂停这个周期任务（可在「已暂停」里启用）" @click.stop="pauseRecurringTask(a)">暂停</button>
                    <button class="ac-tool ghost" title="归档" @click.stop="archiveAction(a)">归档</button>
                  </template>
                </div>
              </div>
              <div v-for="t in recurringRestTasks" :key="'rest-' + t.id" class="ac-row ac-task-row rest" :class="{selected: selectedTaskId===t.id}" tabindex="0" @click="selectedTaskId=t.id" @keydown.enter.space.self.prevent="selectedTaskId=t.id">
                <button class="ac-check" disabled aria-label="今日无需" title="今日无需"></button>
                <div class="ac-row-main">
                  <b>{{ t.title }}</b>
                  <div class="ac-row-meta">
                    <span class="ac-tag list">{{ taskListName(t) }}</span>
                    <span class="ac-tag recur">周期 · {{ taskSchedLabel(t) }}</span>
                    <span v-if="taskChecklistSummary(t).total" class="ac-tag subtask" :class="{done: taskChecklistSummary(t).allDone}"><ui-icon name="list-todo" />子任务 {{ taskChecklistSummary(t).done }}/{{ taskChecklistSummary(t).total }}</span>
                    <span class="ac-meta-plain">{{ taskRecurStateText(t) }}</span>
                    <span v-if="t.note" class="ac-row-note">{{ t.note }}</span>
                  </div>
                </div>
                <div class="ac-row-tools">
                  <select class="hl-sched" :value="t.schedType || 'none'" aria-label="周期排程" @click.stop @change.stop="setTaskSchedule(t.id, $event.target.value, t.schedN, $event)">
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
                  <select v-if="t.schedType === 'weeklyOn'" class="hl-sched-n" :value="t.schedN" aria-label="星期几" @click.stop @change.stop="setTaskSchedule(t.id, t.schedType, +$event.target.value, $event)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
                  <input v-else-if="t.schedType === 'everyN' || t.schedType === 'weekly' || t.schedType === 'monthly'" class="hl-sched-n" type="number" :min="schedMin(t.schedType)" :max="schedMax(t.schedType)" :value="t.schedN" aria-label="排程参数" @click.stop @change.stop="setTaskSchedule(t.id, t.schedType, +$event.target.value, $event)">
                  <span v-else-if="t.schedType === 'weeklyDays' || t.schedType === 'monthlyWeekday' || t.schedType === 'yearly' || t.schedType === 'lunarYearly'" class="hl-sched-label" title="在抽屉里编辑详细参数">{{ taskSchedLabel(t) }}</span>
                  <button class="ac-tool" title="暂停这个周期任务" @click.stop="pauseRecurringTask(t)">暂停</button>
                  <button class="ac-tool ghost" title="归档" @click.stop="archiveAction(t)">归档</button>
                </div>
              </div>
              <!-- 习惯胶囊已上移至左栏顶部「今日习惯」独立卡，此处不再重复渲染 -->
              <template v-if="doneTodayActions.length">
                <button class="ac-done-toggle" @click="actionDoneOpen = !actionDoneOpen">
                  <span class="ac-done-ico"><ui-icon name="check" /></span>
                  <span>今日已完成</span><b>{{ doneTodayActions.length }}</b>
                  <span class="ac-done-more">{{ actionDoneOpen ? '收起' : '展开' }}<span class="ac-caret" :class="{open: actionDoneOpen}"><ui-icon name="chevron-right" /></span></span>
                </button>
                <template v-if="actionDoneOpen">
                  <div v-for="a in doneTodayActions" :key="'d' + a.id" class="ac-row ac-task-row done" tabindex="0" @click="selectedTaskId=a.id" @keydown.enter.space.self.prevent="selectedTaskId=a.id">
                    <button class="ac-check on" :aria-label="'恢复：' + a.title" @click.stop="undoAction(a)"><ui-icon name="check" /></button>
                    <div class="ac-row-main">
                      <b>{{ a.title }}</b>
                      <div class="ac-row-meta"><span class="ac-tag list">{{ taskListName(a) }}</span><span v-if="isRecurringTask(a)" class="ac-tag recur">周期 · {{ taskSchedLabel(a) }}</span><span v-if="taskChecklistSummary(a).total" class="ac-tag subtask" :class="{done: taskChecklistSummary(a).allDone}"><ui-icon name="list-todo" />子任务 {{ taskChecklistSummary(a).done }}/{{ taskChecklistSummary(a).total }}</span><span class="ac-meta-plain">已完成</span></div>
                    </div>
                    <div class="ac-row-tools">
                      <button class="ac-tool" title="撤销完成，回到待办" @click.stop="undoAction(a)">恢复</button>
                    </div>
                  </div>
                </template>
              </template>
              <!-- 周期任务生命周期池：已暂停 / 已归档（与习惯的停用区 / 归档区同一套心智） -->
              <div v-if="endedRecurringTasks.length || idleRecurringTasks.length || archivedRecurringTasks.length || archivedOneOffTasks.length" class="ac-recur-pools">
                <template v-if="endedRecurringTasks.length">
                  <button type="button" class="ac-pool-toggle" :aria-expanded="recurEndedOpen" @click="recurEndedOpen = !recurEndedOpen">
                    <span class="ac-pool-name">已结束重复</span><b>{{ endedRecurringTasks.length }}</b>
                    <span class="ac-pool-note">结束日期已过 · 不再生成 · 可恢复或归档</span>
                    <span class="ac-caret" :class="{open: recurEndedOpen}"><ui-icon name="chevron-right" /></span>
                  </button>
                  <div v-if="recurEndedOpen" class="ac-pool-rows">
                    <div v-for="t in endedRecurringTasks" :key="'ended-' + t.id" class="ac-pool-row dim" tabindex="0" @click="selectedTaskId=t.id" @keydown.enter.space.self.prevent="selectedTaskId=t.id">
                      <div class="ac-row-main">
                        <b>{{ t.title }}</b>
                        <div class="ac-row-meta"><span class="ac-tag recur">周期 · {{ taskSchedLabel(t) }}</span><span class="ac-tag date">{{ taskEndLabel(t) }}</span><span v-if="t.active === false" class="ac-meta-plain">已暂停</span><span v-if="t.note" class="ac-row-note">{{ t.note }}</span></div>
                      </div>
                      <div class="ac-row-tools always">
                        <button class="ac-tool" @click.stop="resumeEndedRecurring(t)">恢复重复</button>
                        <button class="ac-tool ghost" @click.stop="archiveTask(t)">归档</button>
                      </div>
                    </div>
                  </div>
                </template>
                <template v-if="idleRecurringTasks.length">
                  <button type="button" class="ac-pool-toggle" :aria-expanded="recurIdleOpen" @click="recurIdleOpen = !recurIdleOpen">
                    <span class="ac-pool-name">已暂停周期任务</span><b>{{ idleRecurringTasks.length }}</b>
                    <span class="ac-pool-note">不占今日任务 · 记录保留</span>
                    <span class="ac-caret" :class="{open: recurIdleOpen}"><ui-icon name="chevron-right" /></span>
                  </button>
                  <div v-if="recurIdleOpen" class="ac-pool-rows">
                    <div v-for="t in idleRecurringTasks" :key="'idle-' + t.id" class="ac-pool-row" tabindex="0" @click="selectedTaskId=t.id" @keydown.enter.space.self.prevent="selectedTaskId=t.id">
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
                    <div v-for="t in archivedRecurringTasks" :key="'arch-' + t.id" class="ac-pool-row dim" tabindex="0" @click="selectedTaskId=t.id" @keydown.enter.space.self.prevent="selectedTaskId=t.id">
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
                <!-- 单次任务归档池：归档后从今日任务卡消失，在这里恢复或彻底删除（P0③） -->
                <template v-if="archivedOneOffTasks.length">
                  <button type="button" class="ac-pool-toggle" :aria-expanded="oneOffArchOpen" @click="oneOffArchOpen = !oneOffArchOpen">
                    <span class="ac-pool-name">已归档任务</span><b>{{ archivedOneOffTasks.length }}</b>
                    <span class="ac-pool-note">封存 · 可恢复或删除</span>
                    <span class="ac-caret" :class="{open: oneOffArchOpen}"><ui-icon name="chevron-right" /></span>
                  </button>
                  <div v-if="oneOffArchOpen" class="ac-pool-rows">
                    <div v-for="t in archivedOneOffTasks" :key="'arch-one-' + t.id" class="ac-pool-row dim" tabindex="0" @click="selectedTaskId=t.id" @keydown.enter.space.self.prevent="selectedTaskId=t.id">
                      <div class="ac-row-main">
                        <b>{{ t.title }}</b>
                        <div class="ac-row-meta">
                          <span v-if="t.dueDate" class="ac-tag date" :class="{overdue: t.dueDate < todayStr}"><ui-icon name="calendar-days" />{{ t.dueDate < todayStr ? '已过期 ' + t.dueDate : t.dueDate === todayStr ? '今天截止' : t.dueDate.slice(5) }}</span>
                          <span v-else class="ac-meta-plain">无截止日期</span>
                          <span v-if="t.note" class="ac-row-note">{{ t.note }}</span>
                        </div>
                      </div>
                      <div class="ac-row-tools always">
                        <button class="ac-tool" @click.stop="restoreArchivedTask(t)">恢复</button>
                        <button class="ac-tool ghost" @click.stop="confirmRemoveAction(t)">删除</button>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
            <div v-else class="ac-empty">今天还没有任务。点上方「添加任务」写一件要做的事。</div>
            <div class="ac-deck-today-foot">
              <div class="ac-deck-foot-row">
                <span class="ac-deck-foot-label">今日进度 {{ deckTodayProgress.done }} / {{ deckTodayProgress.total }} 项</span>
                <span v-if="deckTodayProgress.remainingPoints > 0" class="ac-deck-foot-points">完成全部待办再 +{{ deckTodayProgress.remainingPoints }} 分</span>
              </div>
              <div class="progress ac-deck-progress"><i :style="{width: deckTodayProgress.pct + '%'}"></i></div>
            </div>
          </template>
        </section>
        </div><!-- /ac-deck-col-left -->

        <!-- ============ 右 5 列：本周节奏 / 本月目标 / 倒数日（方案 A 今日主舱） ============ -->
        <aside class="ac-deck-col-right">
          <section class="ac-block ac-deck-card ac-deck-week">
            <header class="ac-deck-card-head">
              <span class="ac-deck-card-title">本周节奏 <em>WEEK</em></span>
              <button type="button" class="ac-deck-mini-link" @click="goTodayAnchor">回到今天</button>
            </header>
            <div class="ac-deck-week-grid">
              <button type="button" v-for="d in deckWeekRhythm.days" :key="d.date" class="ac-deck-week-cell" :class="{today: d.isToday, anchor: d.isAnchor}" :title="d.date + ' · 完成 ' + d.done + '/' + d.total" @click="setAnchorDate(d.date)">
                <span class="ac-deck-week-wd">{{ d.weekday }}</span>
                <span class="ac-deck-week-date">{{ d.dayNum }}</span>
                <span class="ac-deck-week-count">{{ d.done }}/{{ d.total }}</span>
                <span class="ac-deck-week-bar"><i :style="{width: d.pct + '%'}"></i></span>
              </button>
            </div>
            <div class="ac-deck-week-stats">
              <div class="ac-deck-stat"><b>{{ deckWeekRhythm.done }}<i>/{{ deckWeekRhythm.total }}</i></b><span>本周完成</span></div>
              <div class="ac-deck-stat"><b>{{ deckStreakDays }}<i> 天</i></b><span>连续天数</span></div>
              <div class="ac-deck-stat"><b>{{ deckArchivedCount }}<i> 项</i></b><span>已归档</span></div>
            </div>
            <div class="progress ac-deck-progress"><i :style="{width: deckWeekRhythm.pct + '%'}"></i></div>
            <p class="ac-deck-card-foot">日均 {{ deckWeekRhythm.avg === null ? '—' : deckWeekRhythm.avg }} 项 · 比上周 {{ deckWeekRhythm.delta === null ? '—' : (deckWeekRhythm.delta >= 0 ? '+' : '') + deckWeekRhythm.delta }} · {{ deckWeekRhythm.rangeLabel }}</p>
          </section>

          <section class="ac-block ac-deck-card ac-deck-goals">
            <header class="ac-deck-card-head">
              <button type="button" class="ac-block-toggle ac-deck-card-toggle" :aria-expanded="!acGoalOpen" @click="acGoalOpen = !acGoalOpen">
                <span class="ac-deck-card-title">本月目标 <em>GOALS</em></span>
                <span class="ac-deck-card-count">{{ goalSummary.done }} / {{ goalSummary.total }} 进行中</span>
                <span class="ac-block-caret" :class="{open: !acGoalOpen}"><ui-icon name="chevron-right" /></span>
              </button>
              <button v-if="!goalAdding && canAddGoal" type="button" class="btn btn-sm btn-ghost ac-add-btn ac-deck-goal-add" @click="openGoalAdd"><ui-icon name="plus" /> 添加</button>
            </header>
            <div v-show="!acGoalOpen" class="ac-deck-goals-body">
              <div v-if="goalSummary.items.length" class="ac-deck-goal-list">
                <div v-for="g in goalSummary.items" :key="g.id" class="ac-deck-goal-row" :class="{done: goalProgressPct(g)>=100}">
                  <div class="ac-deck-goal-line">
                    <button class="action-check" :class="{on: goalProgressPct(g)>=100}" :title="goalProgressPct(g)>=100 ? '标记为未完成' : '标记完成'" @click="toggleGoal(g)"><span v-if="goalProgressPct(g)>=100">✓</span></button>
                    <span class="ac-deck-goal-name">{{ g.text }}</span>
                    <span class="ac-deck-goal-pct">{{ goalProgressPct(g) }}%</span>
                    <button class="goal-del-x sm" title="删除目标" @click="removeGoal(g.id)">✕</button>
                  </div>
                  <div class="ac-deck-goal-line2">
                    <div class="progress ac-deck-goal-bar"><i :style="{width: goalProgressPct(g) + '%'}"></i></div>
                    <div class="gc-rating ac-deck-goal-rating">
                      <button v-for="r in goalRatingOptions" :key="r.key" type="button" class="gc-rat" :class="{on: g.rating===r.key && goalProgressPct(g)>=100, off: goalProgressPct(g)<100}" :title="r.label + ' · 记 ' + r.score + ' 分（再点一次取消评价）'" @click="setGoalRating(g, r.key)">{{ r.label }}</button>
                    </div>
                  </div>
                </div>
              </div>
              <div v-else class="ac-empty">本月还没有目标，去立一个？</div>
              <div v-if="goalAdding" class="goal-add-form ac-deck-goal-form">
                <input v-model="gf.text" placeholder="想在本月完成什么？" @keyup.enter="addGoal">
                <select v-model="gf.prio" aria-label="优先级"><option value="高">高</option><option value="中">中</option><option value="低">低</option></select>
                <label class="goal-add-date">截止 <input v-model="gf.dueDate" type="date"></label>
                <button class="btn btn-primary btn-sm" @click="addGoal">添加</button>
                <button class="btn btn-sm btn-ghost" @click="cancelGoalAdd">取消</button>
              </div>
            </div>
          </section>

          <section class="ac-block ac-deck-card ac-deck-events">
            <header class="ac-deck-card-head">
              <span class="ac-deck-card-title">倒数日 <em>EVENTS</em></span>
              <button type="button" class="ac-deck-mini-link" @click="goPage('countdown')">全部 <ui-icon name="arrow-right" /></button>
            </header>
            <button v-if="deckEventHero" type="button" class="ac-deck-event-hero" @click="goPage('countdown')">
              <span class="ac-deck-event-ico"><ui-icon name="hourglass" /></span>
              <span class="ac-deck-event-body">
                <span class="ac-deck-event-name">{{ deckEventHero.name }}</span>
                <span class="ac-deck-event-meta">{{ deckEventHero.sub }}</span>
              </span>
              <span class="ac-deck-event-days">{{ deckEventHero.days }}<i>天</i></span>
            </button>
            <button v-else type="button" class="ac-deck-event-hero is-empty" @click="goPage('countdown')">
              <span class="ac-deck-event-ico"><ui-icon name="hourglass" /></span>
              <span class="ac-deck-event-body">
                <span class="ac-deck-event-name">添加一个值得记住的日子</span>
                <span class="ac-deck-event-meta">生日、纪念日、考试倒计时…</span>
              </span>
              <span class="ac-deck-event-days">+</span>
            </button>
            <div v-if="deckEventRest.length" class="ac-deck-event-list">
              <button v-for="e in deckEventRest" :key="e.id" type="button" class="ac-deck-event-row" @click="goPage('countdown')">
                <span class="ac-deck-event-row-name">{{ e.name }}</span>
                <span class="ac-deck-event-row-date">{{ e.dateLabel }}</span>
                <span class="ac-deck-event-row-days">{{ e.days }} 天</span>
              </button>
            </div>
          </section>

          <!-- ============ 年度目标：保留在列表视图下方，折叠 / 四档评分 / 归档 / 恢复 / 添加行为不动 ============ -->
          <div class="ac-goal-stack">
            <section class="ac-block ac-block-goal month-goal-card" :class="{collapsed: !acYearOpen}">
              <header class="ac-block-head">
                <button type="button" class="ac-block-toggle" :aria-expanded="acYearOpen" @click="toggleAcYear">
                  <span class="ac-block-ico year"><ui-icon name="sprout" /></span>
                  <span class="ac-block-title">年度目标</span>
                  <span class="ac-block-sub"><b v-if="ygYM !== thisYear">{{ ygYM }} 年 · </b>{{ yearGoalStats.done }}/{{ yearGoalStats.total }} 完成 · 平均 {{ yearGoalStats.avg }} 分</span>
                  <span class="ac-block-caret" :class="{open: acYearOpen}"><ui-icon name="chevron-right" /></span>
                </button>
                <div v-show="acYearOpen" class="ac-block-tools">
                  <button v-if="!yearAdding && canAddYear" class="btn btn-sm btn-ghost ac-add-btn" @click="openYearAdd"><ui-icon name="plus" /> 添加年度目标</button>
                </div>
              </header>
              <template v-if="acYearOpen">
                <!-- 年份切换条：默认今年，可切到明年提前编辑；上限每年 10 个 -->
                <div class="yg-year-bar">
                  <div class="yg-year-nav">
                    <button type="button" class="yg-year-btn" title="上一年" aria-label="上一年" :disabled="ygYM === thisYear" @click="shiftGoalYear(-1)"><ui-icon name="chevron-left" /></button>
                    <span class="yg-year-label">{{ ygYM }} 年</span>
                    <button type="button" class="yg-year-btn" title="下一年" aria-label="下一年" @click="shiftGoalYear(1)"><ui-icon name="chevron-right" /></button>
                  </div>
                  <span class="yg-year-count" :title="'每年最多 ' + MAX_YEAR_GOALS + ' 个年度目标'">{{ yearGoalsOfYear.length }}/{{ MAX_YEAR_GOALS }}</span>
                  <button v-if="ygYM !== thisYear" type="button" class="yg-year-back" @click="setGoalYear(thisYear)">回到今年</button>
                </div>
                <div v-if="yearGoalsOfYear.length" class="goal-check-list">
                  <div v-for="g in yearGoalsOfYear" :key="g.id" class="goal-check-row">
                    <span class="gc-text" :title="g.text">{{ g.text }}</span>
                    <div class="gc-rating">
                      <button v-for="r in goalRatingOptions" :key="r.key" type="button"
                              class="gc-rat" :class="['r-' + r.key, { on: g.rating===r.key }]"
                              :title="r.label + ' · 记 ' + r.score + ' 分（再点一次取消评价）'"
                              @click="setYearGoalRating(g, r.key)">{{ r.label }}</button>
                    </div>
                    <button class="goal-edit" title="修改内容" aria-label="修改内容" @click="editYearGoal(g.id)"><ui-icon name="pencil" /></button>
                    <button class="goal-arch" title="归档（保留记录，可恢复）" @click="archiveYearGoal(g.id)">归档</button>
                    <button class="goal-del-x sm" title="删除目标" @click="removeYearGoal(g.id)">✕</button>
                  </div>
                </div>
                <div v-else class="ac-empty">还没有 {{ ygYM }} 年的年度目标，添加想完成的大事</div>
                <div v-if="yearAdding" class="goal-add-form">
                  <input v-model="ygf.text" :placeholder="ygYM + ' 年想完成的大事…'" style="flex:1;min-width:160px" @keyup.enter="addYearGoal">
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
        </aside>
       </div><!-- /ac-deck-grid -->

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
              <article v-for="h in col.habits" :key="'habit-' + h.id" class="kb-card kb-habit-card" :class="['hb-tone-' + h.tone, {done: h.done, rest: !h.due}]" :title="h.done ? '点击取消打卡' : '点击打卡'" tabindex="0" @click="toggleHabit(h.id)" @keydown.enter.space.self.prevent="toggleHabit(h.id)" :data-habit-id="h.id">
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
                <div v-if="habitChecklistSummary(h).total" class="kb-subtasks kb-habit-subtasks" :title="'子任务 ' + habitChecklistSummary(h).done + '/' + habitChecklistSummary(h).total" @click.stop>
                  <span class="kb-subtask-label">子任务 {{ habitChecklistSummary(h).done }}/{{ habitChecklistSummary(h).total }}</span>
                  <span class="kb-subtask-bar"><i :style="{width: habitChecklistPct(h) + '%'}"></i></span>
                </div>
              </article>
              <article v-for="task in col.tasks" :key="task.id" class="kb-card" :class="{selected:selectedTaskId===task.id, dragging:boardDragId===task.id, 'is-done':task.status==='done', 'recur-rest':isRecurringTask(task) && task.schedType==='weekly' && taskRecurState(task).state==='rest'}" :draggable="!isRecurringTask(task)" @dragstart="onBoardDragStart(task, $event)" @dragend="onBoardDragEnd" @click="selectedTaskId=task.id" tabindex="0" @keydown.enter.space.self.prevent="selectedTaskId=task.id" @drop.stop.prevent="onBoardDropOnCard(col.key, task, $event)">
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
                <div v-if="taskChecklistSummary(task).total" class="kb-subtasks" :title="'子任务 ' + taskChecklistSummary(task).done + '/' + taskChecklistSummary(task).total">
                  <span class="kb-subtask-label">子任务 {{ taskChecklistSummary(task).done }}/{{ taskChecklistSummary(task).total }}</span>
                  <span class="kb-subtask-bar"><i :style="{width: taskChecklistPct(task) + '%'}"></i></span>
                </div>
                <div class="kb-meta">
                  <template v-if="isRecurringTask(task)">
                    <span class="kb-chip recur">周期 · {{ taskSchedLabel(task) }}</span>
                    <span class="kb-chip" :class="{ 'habit-rest': taskRecurState(task).state==='rest' && task.schedType==='weekly', overdue: taskRecurState(task).overdue, 'due-today': taskRecurState(task).state==='due' }">{{ taskRecurStateText(task) }}</span>
                    <span v-if="taskEndLabel(task)" class="kb-chip">{{ taskEndLabel(task) }}</span>
                  </template>
                  <template v-else>
                    <span v-if="task.dueDate" class="kb-chip" :class="kbDueClass(task)"><ui-icon name="calendar-days" />{{ kbDueLabel(task) }}</span>
                    <span v-if="task.status==='inbox'" class="kb-chip">收集箱</span>
                  </template>
                  <span v-if="taskRemindLabel(task)" class="kb-chip task-remind">⏰ {{ taskRemindLabel(task) }}</span>
                  <span class="kb-chip list">{{ taskListName(task) }}</span>
                </div>
              </article>
              <div v-if="!col.tasks.length && !col.habits.length" class="kb-empty">暂无任务，拖到这里</div>
            </div>
            <button v-if="col.key==='done'&&col.taskTotal>col.tasks.length" class="kb-more-link" @click="boardDoneOpen=true">查看全部 {{ col.taskTotal }} 条 ›</button>
            <button v-if="col.key==='done'&&boardDoneOpen&&col.taskTotal>col.tasks.length" class="kb-more-link" @click="boardDoneOpen=false">收起 ‹</button>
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
          <div class="ac-cal-grid" :style="{ '--cal-weeks': calendarWeeks }">
            <div v-for="day in calendarDays" :key="day.date" class="ac-cal-day" :class="{out: !day.inMonth, today: day.isToday, weekend: day.weekend, rest: day.isRestDay, holiday: day.isHoliday, workday: day.isMakeupWorkday}" :title="day.restTip" @click="day.inMonth && createTaskOnDate(day.date)">
              <div class="ac-cal-dayhead">
                <span class="ac-cal-daynum">{{ day.day }}</span>
                <span class="ac-cal-daystate">
                  <span v-if="day.inMonth && day.isRestDay" class="ac-cal-badge rest">休</span>
                  <span v-else-if="day.inMonth && day.isMakeupWorkday" class="ac-cal-badge work">班</span>
                  <button class="ac-cal-add" :aria-label="'在 ' + day.date + ' 添加任务'" @click.stop="createTaskOnDate(day.date)"><ui-icon name="plus" /></button>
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
                <button v-for="t in day.tasks.slice(0, 3)" :key="t.id" class="ac-cal-task" :class="{done: taskDoneOn(t, day.date), doing: !isRecurringTask(t) && t.status==='doing', recur: isRecurringTask(t), skip: isRecurringTask(t) && taskDayMark(t, day.date)==='skip', moved: isRecurringTask(t) && taskDayMark(t, day.date)==='moved', missed: isRecurringTask(t) && taskDayMark(t, day.date)==='missed'}" :title="isRecurringTask(t) ? '周期 · ' + taskSchedLabel(t) + ' · ' + t.title + (taskDayMark(t, day.date)==='done' ? ' · 已完成' : taskDayMark(t, day.date)==='skip' ? ' · 已跳过这次' : taskDayMark(t, day.date)==='moved' ? ' · 已改期' : taskDayMark(t, day.date)==='missed' ? ' · 已错过' : '') : t.title" @click.stop="selectedTaskId=t.id">{{ isRecurringTask(t) ? '↻ ' : '' }}{{ t.title }}</button>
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
      <aside class="task-detail ac-drawer" :class="{open: !!selectedTask}" role="dialog" aria-modal="true" :aria-hidden="!selectedTask" aria-label="任务详情" tabindex="-1">
        <template v-if="selectedTask">
          <div class="ac-drawer-head">
            <b>任务详情</b>
            <button class="ac-drawer-close" aria-label="关闭详情" @click="selectedTaskId=''">✕</button>
          </div>
          <label>任务名称<input v-model="selectedTask.title" @change="saveTasks"></label>
          <label v-if="!isRecurringTask(selectedTask)">状态<select v-model="selectedTask.status" @change="onTaskStatusChange(selectedTask)"><option value="inbox">收集箱</option><option value="todo">待办</option><option value="doing">进行中</option><option value="done">已完成</option><option value="archived">已归档</option></select></label>
          <label v-else>周期排程<span class="ac-detail-list">
            <select :value="selectedTask.schedType || 'none'" aria-label="周期排程" @change="setTaskSchedule(selectedTask.id, $event.target.value, selectedTask.schedN, $event)">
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
            <select v-if="selectedTask.schedType === 'weeklyOn'" :value="selectedTask.schedN" aria-label="星期几" style="width:80px" @change="setTaskSchedule(selectedTask.id, selectedTask.schedType, +$event.target.value, $event)"><option v-for="d in 7" :key="d" :value="d">{{ weekdayName(d) }}</option></select>
            <input v-else-if="selectedTask.schedType === 'everyN' || selectedTask.schedType === 'weekly' || selectedTask.schedType === 'monthly'" type="number" :min="schedMin(selectedTask.schedType)" :max="schedMax(selectedTask.schedType)" :value="selectedTask.schedN" aria-label="排程参数" style="width:72px" @change="setTaskSchedule(selectedTask.id, selectedTask.schedType, +$event.target.value, $event)">
            <span v-else-if="selectedTask.schedType === 'weeklyDays'" class="ac-wd-group" role="group" aria-label="每周多选星期">
              <button type="button" v-for="d in 7" :key="d" class="ac-wd-btn" :class="{on: (selectedTask.schedExtra || '').split(',').map(Number).includes(d)}" @click="toggleTaskWeekday(selectedTask, d)">{{ weekdayName(d).slice(1) }}</button>
            </span>
            <span v-else-if="selectedTask.schedType === 'monthlyWeekday'" class="ac-mw-group">
              <select :value="selectedTask.schedN" aria-label="第几个周几" style="width:92px" @change="setTaskSchedule(selectedTask.id, 'monthlyWeekday', +$event.target.value, $event)">
                <option :value="1">第一个</option><option :value="2">第二个</option><option :value="3">第三个</option><option :value="4">第四个</option><option :value="5">最后一个</option>
              </select>
              <select :value="selectedTask.schedExtra" aria-label="星期" style="width:80px" @change="setTaskScheduleExtra(selectedTask.id, $event.target.value, $event)"><option v-for="d in 7" :key="d" :value="String(d)">{{ weekdayName(d) }}</option></select>
            </span>
            <span v-else-if="selectedTask.schedType === 'yearly'" class="ac-meta-plain">按起始日的月-日每年重复（2/29 在非闰年落 2/28）</span>
            <span v-else-if="selectedTask.schedType === 'lunarYearly'" class="ac-lu-group">
              <select :value="(selectedTask.schedExtra || '').split('-')[0] || '1'" aria-label="农历月" style="width:84px" @change="setTaskLunarPart(selectedTask, 'm', +$event.target.value, $event)"><option v-for="m in 12" :key="m" :value="m">{{ lunarMonthName(m) }}</option></select>
              <select :value="(selectedTask.schedExtra || '').split('-')[1] || '1'" aria-label="农历日" style="width:80px" @change="setTaskLunarPart(selectedTask, 'd', +$event.target.value, $event)"><option v-for="d in 30" :key="d" :value="d">{{ lunarDayName(d) }}</option></select>
            </span>
            <span class="ac-meta-plain">{{ taskRecurStateText(selectedTask) }}</span>
          </span></label>
          <label>清单<span class="ac-detail-list"><select v-model="selectedTask.listId" @change="saveTasks"><option v-for="list in taskListRows" :key="list.id" :value="list.id">{{ list.name }}</option></select><button class="btn btn-sm btn-ghost" title="新建清单" @click="newTaskList">＋ 新建</button></span></label>
          <label>{{ isRecurringTask(selectedTask) ? '周期起始日' : '日期' }}<input type="date" :value="selectedTask.dueDate" @change="setTaskAnchor(selectedTask, $event)"></label>
          <label v-if="isRecurringTask(selectedTask)">结束重复<span class="ac-detail-list">
            <input type="date" :value="selectedTask.endDate || ''" aria-label="结束重复" @change="setTaskEnd(selectedTask, $event)">
            <button v-if="selectedTask.endDate" type="button" class="btn btn-sm btn-ghost" @click="clearTaskEnd(selectedTask)">永不结束</button>
            <span class="ac-meta-plain">{{ taskEndLabel(selectedTask) || '永不结束' }}</span>
          </span></label>
          <label>提醒<span class="ac-detail-list">
            <input type="time" :value="selectedTask.remindTime || ''" aria-label="提醒时间" @change="setTaskRemindTime(selectedTask, $event)">
            <button v-if="selectedTask.remindTime" type="button" class="btn btn-sm btn-ghost" @click="clearTaskRemindTime(selectedTask)">清除</button>
          </span><small class="ac-drawer-remind-hint">当天到点提醒（由本机服务弹 Windows 通知）</small></label>
          <label>优先级<select v-model="selectedTask.priority" @change="saveTasks"><option value="none">无</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>
          <label>备注<textarea v-model="selectedTask.note" :placeholder="isRecurringTask(selectedTask) ? '固定地点 / 时间 / 注意事项（每个周期沿用）' : ''" rows="5" @change="saveTasks"></textarea></label>
          <!-- P3 子任务：轻量勾选项（不是独立任务）；勾完最后一项自动完成父任务；周期任务每次出现重新勾 -->
          <div class="ac-subtask-box">
            <div class="ac-subtask-head">
              <span>子任务 <b v-if="taskChecklistSummary(selectedTask).total">{{ taskChecklistSummary(selectedTask).done }}/{{ taskChecklistSummary(selectedTask).total }}</b></span>
              <span v-if="isRecurringTask(selectedTask)" class="ac-subtask-hint">每次出现重新勾</span>
            </div>
            <div v-if="taskChecklistItems(selectedTask).length" class="ac-subtask-list">
              <div v-for="it in taskChecklistItems(selectedTask)" :key="it.id" class="ac-subtask-row" :class="{done: it.done}">
                <button type="button" class="ac-subtask-check" :class="{on: it.done}" :aria-label="(it.done ? '取消勾选子任务：' : '勾选子任务：') + it.text" :aria-pressed="it.done" @click="toggleSubtask(selectedTask, it.id)"><ui-icon v-if="it.done" name="check" /></button>
                <input class="ac-subtask-text" :value="it.text" :aria-label="'子任务：' + it.text" @change="renameSubtask(selectedTask, it.id, $event)" @keydown.enter.prevent="$event.target.blur()">
                <button type="button" class="ac-subtask-del" :aria-label="'删除子任务：' + it.text" title="删除子任务" @click="removeSubtask(selectedTask, it.id)">✕</button>
              </div>
            </div>
            <div class="ac-subtask-add">
              <input class="ac-subtask-input" v-model="subtaskDraft" placeholder="添加子任务，回车保存" aria-label="添加子任务" @keydown.enter.prevent="addSubtask(selectedTask)">
              <button type="button" class="btn btn-sm" :disabled="!subtaskDraft || !subtaskDraft.trim()" @click="addSubtask(selectedTask)">添加</button>
            </div>
          </div>
          <!-- P1① 单次例外与错过留痕：仅周期任务；未来排程可跳过 / 改期，已设例外可取消，固定日排程展示近 30 天错过 -->
          <div v-if="isRecurringTask(selectedTask)" class="ac-recur-ex">
            <div class="ac-recur-ex-sec">
              <div class="ac-recur-ex-title">未来排程</div>
              <template v-if="taskUpcoming(selectedTask, 4).length">
                <div v-for="d in taskUpcoming(selectedTask, 4)" :key="'up-' + d" class="ac-recur-ex-row">
                  <span class="ac-recur-ex-date">{{ taskDateLabel(d) }}</span>
                  <span class="ac-recur-ex-actions">
                    <button type="button" class="ac-tool" :disabled="taskCompleteBlock(selectedTask) && (taskCompleteBlock(selectedTask).code === 'archived' || taskCompleteBlock(selectedTask).code === 'paused')" @click="skipTaskOccurrence(selectedTask, d)">跳过这次</button>
                    <button type="button" class="ac-tool ghost" :disabled="taskCompleteBlock(selectedTask) && (taskCompleteBlock(selectedTask).code === 'archived' || taskCompleteBlock(selectedTask).code === 'paused')" @click="moveTaskOccurrence(selectedTask, d)">改期…</button>
                  </span>
                </div>
              </template>
              <div v-else class="ac-meta-plain">暂无待执行的排程</div>
            </div>
            <div class="ac-recur-ex-sec">
              <div class="ac-recur-ex-title">已设例外</div>
              <template v-if="taskExceptions(selectedTask).length">
                <div v-for="ex in taskExceptions(selectedTask)" :key="'ex-' + ex.date" class="ac-recur-ex-row">
                  <span class="ac-recur-ex-date">{{ taskDateLabel(ex.date) }}</span>
                  <span class="ac-recur-ex-kind">{{ ex.kind === 'skip' ? '跳过' : '改期 → ' + ex.to }}</span>
                  <span class="ac-recur-ex-actions"><button type="button" class="ac-tool ghost" @click="clearTaskOccurrenceException(selectedTask, ex.date)">取消</button></span>
                </div>
              </template>
              <div v-else class="ac-meta-plain">暂无例外</div>
            </div>
            <div class="ac-recur-ex-sec">
              <div class="ac-recur-ex-title">错过留痕</div>
              <template v-if="isFixedDayTask(selectedTask)">
                <div v-if="taskMissed(selectedTask).length" class="ac-meta-plain">近 30 天错过 {{ taskMissed(selectedTask).length }} 次：{{ taskMissed(selectedTask).slice(0, 8).map(d => d.slice(5)).join('、') }}<template v-if="taskMissed(selectedTask).length > 8"> …</template></div>
                <div v-else class="ac-meta-plain">近 30 天没有错过</div>
              </template>
              <div v-else class="ac-meta-plain">此排程不记录错过（仅固定日排程留痕）</div>
            </div>
            <div class="ac-recur-ex-sec">
              <div class="ac-recur-ex-title">完成历史</div>
              <template v-if="taskHistory(selectedTask).length">
                <div class="ac-meta-plain">共 {{ taskHistory(selectedTask, 9999).length }} 次完成 · 最近 {{ taskHistory(selectedTask).length }} 次：</div>
                <div v-for="d in taskHistory(selectedTask)" :key="'hist-' + d" class="ac-recur-ex-row">
                  <span class="ac-recur-ex-date">{{ taskDateLabel(d) }}</span>
                  <span class="ac-recur-ex-kind">已完成</span>
                </div>
                <div v-if="taskHistory(selectedTask, 9999).length > 12" class="ac-meta-plain">… 仅展示最近 12 次</div>
              </template>
              <div v-else class="ac-meta-plain">暂无完成记录</div>
            </div>
          </div>
          <div class="ac-drawer-actions">
            <template v-if="isRecurringTask(selectedTask)">
              <button v-if="taskRecurState(selectedTask).doneToday" class="btn btn-sm" @click="toggleTask(selectedTask)">取消今日完成</button>
              <button v-else-if="!taskCompleteBlock(selectedTask)" class="btn btn-sm" @click="toggleTask(selectedTask)">标记今日完成</button>
              <span v-else class="btn btn-sm ac-drawer-today-off" aria-disabled="true">{{ taskCompleteBlock(selectedTask).code === 'archived' ? '已归档' : taskCompleteBlock(selectedTask).code === 'paused' ? '已暂停' : taskCompleteBlock(selectedTask).code === 'ended' ? '已结束重复' : taskCompleteBlock(selectedTask).code === 'skipped' ? '本次已跳过' : '今日无需' }}</span>
            </template>
            <template v-else>
              <button v-if="selectedTask.status==='archived'" class="btn btn-sm" @click="restoreArchivedTask(selectedTask)">恢复任务</button>
              <button v-else class="btn btn-sm" @click="toggleTask(selectedTask)">{{ selectedTask.status==='done' ? '恢复待办' : '标记完成' }}</button>
            </template>
            <button v-if="isRecurringTask(selectedTask)" class="btn btn-sm btn-ghost" @click="toggleRecurringActive(selectedTask)">{{ (selectedTask.active === false || selectedTask.status === 'archived') ? '启用周期任务' : '暂停周期任务' }}</button>
            <button class="btn btn-sm btn-ghost" @click="archiveTask(selectedTask)">归档任务</button>
            <button class="btn btn-sm btn-danger" @click="confirmRemoveAction(selectedTask)">删除任务</button>
          </div>
          <small>来源：{{ actionSourceLabel(selectedTask) }}</small>
        </template>
        <div v-else class="task-detail-empty">选择一项任务查看详情</div>
      </aside>
    </section>
  `;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.actionCenter", ["ui.templates"], T.actionCenter);
})();

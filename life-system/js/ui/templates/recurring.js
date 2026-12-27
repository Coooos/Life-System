/* templates/recurring.js — 周期任务总览页（P2-C，page='recurring'）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 数据：app.js 的 recurringOverview computed（汇总 + 四分组）；
 *       行操作全部包装既有周期生命周期方法（暂停 / 启用 / 归档 / 恢复 / 恢复重复），不重复造逻辑。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.recurring = `
    <section v-if="page==='recurring'" class="recurring-page">
      <div class="page-head rec-page-head">
        <div class="rec-head-main">
          <button class="btn btn-sm btn-ghost rec-back" @click="goPage('action-center')"><ui-icon name="chevron-left" /> 返回行动中心</button>
          <div class="rec-title-row">
            <h1>周期任务总览</h1>
            <span class="rec-sub">全部重复任务的排程、完成次数与生命周期一览</span>
          </div>
        </div>
      </div>

      <div v-if="recurringOverview.summary.total" class="rec-stats">
        <div class="rec-stat"><b>{{ recurringOverview.summary.active }}</b><span>启用中</span></div>
        <div class="rec-stat"><b>{{ recurringOverview.summary.paused }}</b><span>已暂停</span></div>
        <div class="rec-stat"><b>{{ recurringOverview.summary.ended }}</b><span>已结束重复</span></div>
        <div class="rec-stat"><b>{{ recurringOverview.summary.archived }}</b><span>已归档</span></div>
        <div class="rec-stat rec-stat-due"><b>{{ recurringOverview.summary.dueToday }}</b><span>今日应做</span></div>
      </div>

      <div v-if="recurringOverview.summary.total" class="rec-groups">
        <section v-for="g in recurringOverview.groups" :key="g.key" class="rec-group" :class="'rec-group-' + g.key">
          <header class="rec-group-head">
            <h3><span class="rec-group-dot"></span>{{ g.name }}</h3>
            <span class="rec-group-count">{{ g.tasks.length }}</span>
          </header>
          <div class="rec-group-rows">
            <div v-for="item in g.tasks" :key="item.task.id" class="rec-row" :class="'rec-row-' + g.key">
              <div class="rec-row-main" role="button" tabindex="0" :aria-label="'打开任务：' + item.task.title" @click="openTaskFromOverview(item.task)" @keydown.enter.space.self.prevent="openTaskFromOverview(item.task)">
                <div class="rec-row-title">
                  <b class="rec-row-name">{{ item.task.title }}</b>
                  <span class="rec-state-tag" :class="'st-' + g.key">{{ item.stateText }}</span>
                </div>
                <div class="rec-row-meta">
                  <span class="ac-tag recur">周期 · {{ item.label }}</span>
                  <span v-if="taskChecklistSummary(item.task).total" class="ac-tag subtask" :class="{done: taskChecklistSummary(item.task).allDone}"><ui-icon name="list-todo" />子任务 {{ taskChecklistSummary(item.task).done }}/{{ taskChecklistSummary(item.task).total }}</span>
                  <span v-if="item.nextText" class="ac-tag date">下次 {{ item.nextText }}</span>
                  <span v-if="item.endLabel" class="ac-tag date">{{ item.endLabel }}</span>
                  <span class="rec-meta-item">完成 {{ item.doneCount }} 次</span>
                  <span v-if="item.missedCount > 0" class="rec-meta-item rec-missed">错过 {{ item.missedCount }}</span>
                  <span v-if="item.exceptionCount > 0" class="rec-meta-item rec-ex">例外 {{ item.exceptionCount }}</span>
                </div>
              </div>
              <div class="rec-row-tools">
                <button class="btn btn-sm btn-ghost" @click="openTaskFromOverview(item.task)">详情</button>
                <template v-if="g.key === 'active'">
                  <button class="btn btn-sm btn-ghost" @click="pauseRecurringFromOverview(item.task)">暂停</button>
                  <button class="btn btn-sm btn-ghost" @click="archiveRecurringFromOverview(item.task)">归档</button>
                </template>
                <template v-else-if="g.key === 'paused'">
                  <button class="btn btn-sm btn-primary" @click="resumeRecurringFromOverview(item.task)">启用</button>
                  <button class="btn btn-sm btn-ghost" @click="archiveRecurringFromOverview(item.task)">归档</button>
                </template>
                <template v-else-if="g.key === 'ended'">
                  <button class="btn btn-sm btn-primary" @click="resumeRecurringFromOverview(item.task)">恢复重复</button>
                  <button class="btn btn-sm btn-ghost" @click="archiveRecurringFromOverview(item.task)">归档</button>
                </template>
                <template v-else-if="g.key === 'archived'">
                  <button class="btn btn-sm btn-primary" @click="restoreRecurringFromOverview(item.task)">恢复</button>
                </template>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div v-else class="rec-empty card">
        <div class="rec-empty-icon"><ui-icon name="calendar-days" /></div>
        <h2>还没有周期任务</h2>
        <p>在行动中心添加任务时选择每天、每周几、每月等重复排程，即可在这里统一管理。</p>
        <button class="btn btn-primary" @click="goPage('action-center')">返回行动中心</button>
      </div>
    </section>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.recurring", ["ui.templates"], T.recurring);
})();

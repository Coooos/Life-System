/* templates/head.js — 主壳布局：侧边栏 + 主区头部（含行动中心顶部三卡、小月历、倒数日、视图切换）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
  T.head = `
<div class="layout" :class="{'page-action-center': page==='action-center'}">
  <aside class="sidebar" :class="{open: navOpen}">
    <div class="sb-brand">
      <div class="sb-mark">L</div>
      <div>
        <div class="sb-name">生活系统</div>
        <div class="sb-sub">把生活变成可回看的进展</div>
      </div>
      <button class="sb-close" type="button" @click="navOpen=false" aria-label="关闭导航" title="关闭导航"><span aria-hidden="true">✕</span></button>
    </div>
    <nav class="sb-nav">
      <div v-for="g in navGroups" :key="g.label" class="sb-group">
      <button v-for="it in g.items" :key="it.key"
                :class="['sb-item', {active: page===it.key}]"
                :aria-current="page===it.key ? 'page' : undefined"
                :title="it.name"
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
    <button class="sb-backup" @click="doExport" title="导出本地备份" aria-label="导出本地备份"><ui-icon name="download" /><span class="sb-backup-text">导出本地备份</span></button>
    <div class="sb-status">
      <div class="save-state" :class="'save-' + saveState.state" role="status" aria-live="polite" :title="storageHint">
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
    <button class="nav-toggle" :class="{ 'is-open': navOpen }" @click="navOpen=true" :aria-label="navOpen ? '关闭导航' : '打开导航'" :aria-expanded="navOpen ? 'true' : 'false'"><ui-icon name="menu" /></button>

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

    <!-- 行动中心「今日主舱」方案 A 页头：kicker + 大标题 + 真实摘要；右侧视图切换 + 快捷添加（2026-12-22） -->
    <div class="action-topbar ac-deck-topbar" v-if="page==='action-center'">
      <div class="ac-deck-top-main">
        <div class="ac-deck-kicker">{{ deckKicker }}</div>
        <h1 class="ac-deck-title">行动中心<span class="ac-deck-title-caret" aria-hidden="true"></span></h1>
        <p class="ac-deck-subtitle">{{ deckHeadSummary }}</p>
      </div>
      <div class="ac-deck-top-actions">
        <div class="ac-view-switch" role="tablist" aria-label="行动中心视图切换">
          <button type="button" class="ac-view-btn" :class="{on:taskMode==='list'}" role="tab" :aria-selected="taskMode==='list'" @click="setTaskMode('list')"><ui-icon name="list-todo" />列表</button>
          <button type="button" class="ac-view-btn" :class="{on:taskMode==='board'}" role="tab" :aria-selected="taskMode==='board'" @click="setTaskMode('board')"><ui-icon name="columns-3" />看板</button>
          <button type="button" class="ac-view-btn" :class="{on:taskMode==='calendar'}" role="tab" :aria-selected="taskMode==='calendar'" @click="setTaskMode('calendar')"><ui-icon name="calendar-days" />日历</button>
        </div>
        <div class="ac-deck-top-btns">
          <button type="button" class="btn btn-primary btn-sm ac-deck-add" @click="openActionForm()"><ui-icon name="plus" />+ 任务</button>
          <button type="button" class="btn btn-ghost btn-sm ac-deck-add" @click="habitFormOpen=true"><ui-icon name="sprout" />+ 记习惯</button>
        </div>
      </div>
    </div>
`;
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.head", ["ui.templates"], T.head);
})();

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
      </div>
    </div>
    <nav class="sb-nav">
      <div v-for="g in navGroups" :key="g.label" class="sb-group">
        <div class="sb-group-label">{{ g.label }}</div>
        <button v-for="it in g.items" :key="it.key"
                :class="['sb-item', {active: page===it.key}]"
                @click="it.key==='mine' ? openSettings() : goPage(it.key)">
          <span class="sb-ico">{{ it.icon }}</span>
          <span class="sb-text">{{ it.name }}</span>
        </button>
      </div>
    </nav>
    <button class="sb-backup" @click="doExport">↓ 导出本地备份</button>
  </aside>
  <div v-if="navOpen" class="nav-mask" @click="navOpen=false"></div>

  <main class="main">
    <button class="nav-toggle" @click="navOpen=true">☰</button>

    <div v-if="msg" class="msg msg-ok" role="status" aria-live="polite">{{ msg }}</div>
    <div v-if="err" class="msg msg-err" role="alert">{{ err }}</div>

    <div v-if="showBackupTip" class="backup-tip">
      <span class="bt-ico">📦</span>
      <span class="grow">距上次备份{{ backupDays ? ' ' + backupDays + ' 天' : '' }}，建议导出备份以防数据丢失</span>
      <button class="btn btn-primary btn-sm" @click="doBackupNow">立即备份</button>
      <button class="btn btn-sm" @click="snoozeBackup">今天稍后</button>
      <button class="btn btn-sm btn-ghost" @click="offBackup">不再提醒</button>
    </div>
`;

  T.today = `
    <section v-if="page==='today'">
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
          <button v-else-if="nextTodayAction" class="btn btn-primary today-primary-action" @click="goPage('goals')">{{ nextTodayAction.label }}</button>
          <button v-else class="btn btn-primary" @click="focusFun">记录一件趣事</button>
          <button class="today-more" @click="goPage('dashboard')">查看本月状态 →</button>
        </div>
      </div>

      <!-- 生日与纪念日：提前 5 天 + 当天提醒（纯本地，打开页面时检查） -->
      <div class="card anni-card">
        <div class="card-title">
          <h3><span class="t-ico t-rose">🎂</span>生日与纪念日</h3>
          <button v-if="!notifOn" class="btn btn-sm" @click="enableNotif">🔔 开启桌面提醒</button>
          <span v-else class="tag anni-on">🔔 已开启提醒</span>
        </div>

        <div v-if="anniUpcoming.length" class="anni-up">
          <div v-for="d in anniUpcoming" :key="d.id" class="anni-row" :class="{today:d.isToday}">
            <span class="anni-ico">{{ d.meta.ico }}</span>
            <div class="anni-main">
              <div class="anni-name"><b>{{ d.name }}</b><span class="tag">{{ d.meta.label }}</span><span v-if="anniExtraText(d)" class="anni-age">{{ anniExtraText(d) }}</span></div>
              <div class="anni-sub">{{ d.dateLabel }} · {{ d.occDate }}<span v-if="d.note"> · {{ d.note }}</span></div>
            </div>
            <span class="anni-days" :class="{now:d.isToday}">{{ anniWhenText(d) }}</span>
          </div>
        </div>
        <div v-else-if="anniNext" class="anni-next">
          <span>{{ anniNext.meta.ico }} 下一个：<b>{{ anniNext.name }}</b>（{{ anniNext.dateLabel }}），还有 {{ anniNext.days }} 天</span>
        </div>
        <div v-else class="anni-next muted">还没有记录。添加家人生日或重要纪念日，提前 {{ anniLead }} 天提醒你</div>

        <div v-if="anniFormOpen" class="anni-form">
          <div class="form-row">
            <input v-model="af.name" placeholder="称呼，如：妈妈 / 我们" style="flex:1;min-width:140px" @keyup.enter="submitAnni">
            <select v-model="af.type" style="width:112px">
              <option value="birthday">🎂 生日</option>
              <option value="anniversary">💞 纪念日</option>
              <option value="once">📌 特别的日子</option>
            </select>
            <div class="seg">
              <button type="button" :class="{on:!af.lunar}" @click="af.lunar=false;clampAfDay()">公历</button>
              <button type="button" :class="{on:af.lunar}" @click="af.lunar=true;clampAfDay()">农历</button>
            </div>
          </div>
          <div class="form-row">
            <input v-model.number="af.year" type="number" min="1900" max="2100" :placeholder="af.type==='once'?'年份（必填）':'出生/起始年（可选）'" style="width:168px">
            <select v-model.number="af.month" @change="clampAfDay" style="width:104px">
              <option v-for="mo in afMonthOptions" :key="mo.value" :value="mo.value">{{ mo.label }}</option>
            </select>
            <select v-model.number="af.day" style="width:92px">
              <option v-for="dd in afDayOptions" :key="dd.value" :value="dd.value">{{ dd.label }}</option>
            </select>
            <label v-if="af.lunar" class="anni-leap" :class="{off:!afLeapPossible}" :title="afLeapPossible?'该农历年有此闰月':'闰月不是每年都有，需先填写出生/起始年且该年确有此闰月'">
              <input type="checkbox" v-model="af.leap" :disabled="!afLeapPossible" @change="clampAfDay"> 闰月
            </label>
            <input v-model="af.note" placeholder="备注（可选）" style="flex:1;min-width:120px">
          </div>
          <div class="form-row">
            <button class="btn btn-primary btn-sm" @click="submitAnni">{{ editingAnniId ? '保存修改' : '+ 添加' }}</button>
            <button class="btn btn-sm" @click="cancelAnniForm">取消</button>
            <span v-if="af.lunar && af.leap && !afLeapPossible" class="small" style="color:var(--rose)">该农历年没有这个闰月</span>
          </div>
        </div>
        <div v-else class="form-row" style="margin-top:12px">
          <button class="btn btn-primary btn-sm" @click="openAddAnni">+ 添加生日 / 纪念日</button>
          <button class="btn btn-sm" @click="anniManageOpen=!anniManageOpen">{{ anniManageOpen ? '收起全部' : '全部日子 (' + anniversaries.length + ')' }}</button>
        </div>

        <div v-if="anniManageOpen" class="anni-all">
          <div v-if="!anniAll.length" class="small muted">还没有记录</div>
          <div v-for="d in anniAll" :key="d.id" class="anni-row anni-all-row" :class="{passed:d.passed}">
            <span class="anni-ico">{{ d.meta.ico }}</span>
            <div class="anni-main">
              <div class="anni-name"><b>{{ d.name }}</b><span class="tag">{{ d.meta.label }}</span><span v-if="d.lunar" class="tag">农历</span><span v-if="anniExtraText(d)" class="anni-age">{{ anniExtraText(d) }}</span></div>
              <div class="anni-sub">{{ d.dateLabel }}<span v-if="d.occDate"> · 下次 {{ d.occDate }}</span><span v-if="d.note"> · {{ d.note }}</span></div>
            </div>
            <span class="anni-days" :class="{now:d.isToday}">{{ d.passed ? '已过' : anniWhenText(d) }}</span>
            <button class="hl-x" title="编辑" @click="startEditAnni(d)">✎</button>
            <button class="hl-del" title="删除" @click="removeAnni(d)">✕</button>
          </div>
        </div>
      </div>

      <div class="hero hero-bar" :class="{empty: monthEmpty}">
        <template v-if="monthEmpty">
          <span class="hb-empty-emoji">🌙</span>
          <div class="hb-empty-txt">
            <b>本月还没有评分</b>
            <span>添加习惯或目标、开始打卡后，这里会自动汇总本月表现</span>
          </div>
          <span class="hb-empty-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯培养度×权重">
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
            <div class="hb-item"><b>{{ overview.h.toFixed(1) }}</b><span>习惯培养度</span></div>
            <div class="hb-item"><b>{{ overview.streak }}</b><span>🔥 连续天数</span></div>
          </div>
          <div class="hb-meta">
            <span class="m-pill">{{ mYM }}</span>
            <span class="hb-goal">目标 {{ overview.goalDone }}/{{ overview.goalTotal }}</span>
            <span class="hb-w" title="月评分 = 周评分平均×权重 + 目标完成度×权重 + 习惯培养度×权重">权重 {{ overview.w.week }}:{{ overview.w.goal }}:{{ overview.w.habit }}</span>
          </div>
        </template>
      </div>

      <div class="today-week-brief">
        <div><span>本周进展</span><b>{{ weekSavedScore === null ? '待填写' : weekSavedScore.toFixed(1) + ' / 5' }}</b></div>
        <div><span>待填写维度</span><b>{{ reviewMissingDims }}</b></div>
        <div><span>连续打卡</span><b>{{ streak }} 天</b></div>
        <button class="btn btn-sm btn-ghost" @click="goPage('review')">去复盘 →</button>
      </div>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-green">✅</span>每日习惯打卡</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftC(-1)">‹</button>
            <span class="switch-label">{{ cYM }}</span>
            <button class="btn btn-sm" @click="shiftC(1)">›</button>
          </div>
        </div>

        <div v-if="activeHabits.length" class="habit-lines">
          <div v-for="h in activeHabits" :key="h.id" class="habit-line">
            <span class="hl-ico">{{ activeHabits.indexOf(h) + 1 }}</span>
            <div class="hl-main">
              <div class="hl-name">{{ h.name }} <span class="habit-group">{{ h.group }}</span></div>
              <div class="hl-sub">连续 {{ habitStreak(h.id) }} 天 · 每次 +1 分</div>
            </div>
            <button class="hl-go" :class="{on:isDone(h.id)}" @click="toggleHabit(h.id)">
              {{ isDone(h.id) ? '今日已打 ✓' : '去打卡' }}
            </button>
            <button class="hl-x" title="标记未完成 ×" @click="toggleMissHabit(h.id)">{{ isMissHabit(h.id) ? '×' : '∘' }}</button>
            <button class="hl-arch" title="归档（保留打卡数据，可恢复）" @click="archiveHabit(h.id)">📥</button>
            <button class="hl-del" title="彻底删除" @click="removeHabit(h.id)">✕</button>
          </div>
        </div>
        <div v-else class="empty-state">
          <span class="es-emoji">🌱</span>
          <span class="es-title">还没有启用习惯</span>
          <span class="es-text">在下面添加第一个习惯，每天坚持打卡，连续天数和积分会自动累计</span>
        </div>

        <div class="form-row" style="margin-top:12px">
          <input v-model="hf.name" placeholder="习惯名称，如：每天阅读 20 分钟" style="flex:1;min-width:160px" @keyup.enter="addHabit">
          <select v-model="hf.group" style="width:104px">
            <option v-for="g in groups" :key="g" :value="g">{{ g }}</option>
          </select>
          <button class="btn btn-primary btn-sm" @click="addHabit" :disabled="!canAddHabit">+ 添加习惯</button>
        </div>
        <div v-if="!canAddHabit" class="hint-inline">最多同时启用 {{ MAX_HABITS }} 个习惯，先停用或归档一个（停用与归档不占名额）</div>

        <!-- 已停用：不占名额，但历史统计仍然算它（删掉或归档会丢历史，所以放这里） -->
        <div v-if="idleHabits.length" class="habit-pool">
          <div class="pool-head">已停用 ({{ idleHabits.length }})<span class="pool-note">不占名额 · 历史统计仍计入</span></div>
          <div v-for="h in idleHabits" :key="h.id" class="pool-item">
            <span class="habit-group">{{ h.group }}</span>
            <span class="pool-name">{{ h.name }}</span>
            <span class="pool-sub">历史完成 {{ habitDays(h.id) }} 天</span>
            <button class="btn btn-sm" :disabled="!canAddHabit" @click="toggleActive(h.id)">启用</button>
            <button class="btn btn-sm btn-ghost" @click="archiveHabit(h.id)">📥 归档</button>
            <button class="btn btn-sm btn-ghost btn-x" @click="removeHabit(h.id)">✕</button>
          </div>
        </div>

        <!-- 已归档：封存。不进列表、不占名额、不计入统计，但打卡记录还在，可恢复 -->
        <div v-if="archivedHabits.length" class="habit-pool archived">
          <button class="pool-head pool-toggle" @click="archiveOpen = !archiveOpen">
            <span>已归档 ({{ archivedHabits.length }})</span>
            <span class="pool-note">已封存 · 不计入评分与热力图 · 点击{{ archiveOpen ? '收起' : '展开' }}</span>
            <span class="pool-caret" :class="{open: archiveOpen}">⌄</span>
          </button>
          <template v-if="archiveOpen">
            <div v-for="h in archivedHabits" :key="h.id" class="pool-item dim">
              <span class="habit-group">{{ h.group }}</span>
              <span class="pool-name">{{ h.name }}</span>
              <span class="pool-sub">封存前完成 {{ habitDays(h.id) }} 天</span>
              <button class="btn btn-sm" @click="restoreHabit(h.id)">恢复</button>
              <button class="btn btn-sm btn-ghost" :disabled="!canAddHabit" @click="restoreAndActivateHabit(h.id)">恢复并启用</button>
              <button class="btn btn-sm btn-ghost btn-x" @click="removeHabit(h.id)">✕</button>
            </div>
          </template>
        </div>


        <div class="heatmap-scroll">
          <div class="hm-head" style="margin-top:18px"><span v-for="w in weekDays" :key="w">{{ w }}</span></div>
          <div class="heatmap-wrap">
          <div v-for="c in heatmapCells" :key="c.blank ? 'b'+c.i : c.date"
               :class="['hm-cell', c.blank ? 'blank' : 'd' + Math.min(c.done,3), {today:c.isToday, sel:c.date===selDate}]"
               :title="!c.blank ? cellTip(c) : ''"
               @click="!c.blank && selectDate(c.date)">
            <template v-if="!c.blank">
              <span class="hm-day">{{ c.day }}</span>
              <span v-if="c.marks && c.marks.length" class="hm-marks">
                <b v-for="m in c.marks" :key="m.idx"
                   :class="['hm-mark', {on:m.done, x:m.miss && !m.done, auto:m.auto}]"
                   :title="m.idx + ' ' + m.name + (m.done?' ✓':m.miss?' ×':'')"
                   @click="setHabitDay(m.id, c.date, $event)">{{ m.miss && !m.done ? '×' : m.idx }}</b>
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
          <span class="tip">点格子里的 1/2/3 循环 ✓→×→空 · 过期没打自动显示 ×</span>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky">💖</span>生活趣事</h3>
          <div class="form-row" style="margin:0;gap:6px">
            <input class="fun-input" v-model="ff.content" placeholder="记一件今天值得记住的事…" style="width:260px;max-width:40vw" @keyup.enter="addFun">
            <input v-model="ff.tags" placeholder="标签" style="width:100px">
            <button class="btn btn-primary btn-sm" @click="addFun">记下</button>
          </div>
        </div>
        <div v-if="!funList.length" class="empty-state">
          <span class="es-emoji es-rose">💖</span>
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

  T.goals = `
    <section v-if="page==='goals'">
      <!-- 本月目标 -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky">🎯</span>本月目标</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftG(-1)">‹</button>
            <span class="switch-label">{{ gYM }}</span>
            <button class="btn btn-sm" @click="shiftG(1)">›</button>
          </div>
        </div>

        <!-- 进度横幅（全部完成时切换为庆祝态） -->
        <div v-if="goalsOfMonth.length" class="goal-hero" :class="{'all-done': goalStats.total && goalStats.pct>=1}">
          <div class="gh-ring">
            <svg class="ring" :class="{'ring-on-dark': goalStats.total && goalStats.done===goalStats.total}" viewBox="0 0 80 80">
              <circle class="ring-bg" cx="40" cy="40" r="34.5"></circle>
              <circle class="ring-fg" cx="40" cy="40" r="34.5"
                :stroke-dasharray="(goalStats.pct*216.8).toFixed(1) + ' 216.8'"></circle>
            </svg>
            <div class="gh-ring-txt"><b>{{ Math.round(goalStats.pct*100) }}%</b></div>
          </div>
          <div class="gh-info">
            <div class="gh-title">{{ goalEncourage }}</div>
            <div class="gh-sub">已完成 <b>{{ goalStats.done }}</b> / {{ goalStats.total }} · 还有 {{ goalStats.total - goalStats.done }} 个待完成</div>
          </div>
            <div v-if="goalStats.total && goalStats.pct>=1" class="gh-celebrate">🎉</div>
        </div>

        <!-- 空态 -->
        <div v-if="!goalsOfMonth.length && !goalAdding" class="empty-state">
          <span class="es-emoji es-blue">🎯</span>
          <span class="es-title">本月还没有目标</span>
          <span class="es-text">设定 1-3 个本月想完成的目标，完成后自动计入月度评分与积分</span>
        </div>
        <!-- 目标卡片 -->
        <div v-if="goalsOfMonth.length" class="goal-list">
          <div v-for="g in goalsOfMonth" :key="g.id" class="goal-item" :class="{done: goalProgressPct(g)>=100}">
            <button class="goal-radio" :class="{on: goalProgressPct(g)>=100}"
                    :title="goalProgressPct(g)>=100 ? '标记为未完成' : '标记完成'" @click="toggleGoal(g)">
              <span v-if="goalProgressPct(g)>=100">✓</span>
            </button>
            <div class="goal-body">
              <div class="goal-top">
                <span class="prio-badge" :class="'p-' + g.prio">{{ g.prio }}</span>
                <span class="goal-text" :class="{done: goalProgressPct(g)>=100}">{{ g.text }}</span>
              </div>
              <div class="goal-progress-row">
                <input class="goal-progress-current" type="number" min="0" :max="g.progress.target" v-model.number="g.progress.current" @change="updateGoalProgress(g, g.progress.current)">
                <span>/</span>
                <input class="goal-progress-target" type="number" min="1" v-model.number="g.progress.target" @change="updateGoalProgress(g, g.progress.current)">
                <span class="goal-progress-pct">{{ goalProgressPct(g) }}%</span>
              </div>
              <div class="progress goal-progress-bar"><i :style="{width: goalProgressPct(g) + '%'}"></i></div>
              <div v-if="g.dueDate" class="goal-due">截止 {{ g.dueDate }}</div>
              <div class="goal-states">
                <span v-if="goalProgressPct(g)>0 && goalProgressPct(g)<100" class="goal-state st-partial">进行中</span>
                <span v-else-if="goalProgressPct(g)===0" class="goal-state st-undone">未开始</span>
              </div>
              <div v-if="goalProgressPct(g)>=100" class="goal-result">
                <input v-model="g.note" placeholder="记录完成说明：结果与收获…" @change="saveGoals" @blur="saveGoals">
              </div>
            </div>
            <button class="goal-del-x" title="删除目标" @click="removeGoal(g.id)">✕</button>
          </div>
        </div>

        <!-- 添加目标 -->
        <div v-if="canAddGoal && !goalAdding" class="goal-add" @click="openGoalAdd">
          ＋ 添加本月目标<span class="goal-add-sub">（还可加 {{ MAX_GOALS - goalsOfMonth.length }} 个）</span>
        </div>
        <div v-if="goalAdding" class="goal-add-form">
          <input v-model="gf.text" placeholder="想在本月完成什么？" style="flex:1;min-width:160px" @keyup.enter="addGoal">
          <label class="goal-add-number">当前 <input v-model.number="gf.current" type="number" min="0" style="width:62px"></label>
          <label class="goal-add-number">目标 <input v-model.number="gf.target" type="number" min="1" style="width:62px"></label>
          <label class="goal-add-date">截止 <input v-model="gf.dueDate" type="date"></label>
          <select v-model="gf.prio" style="width:84px"><option value="高">高</option><option value="中">中</option><option value="低">低</option></select>
          <button class="btn btn-primary btn-sm" @click="addGoal">添加</button>
          <button class="btn btn-sm btn-ghost" @click="cancelGoalAdd">取消</button>
        </div>
        <div v-if="!canAddGoal" class="hint-inline">本月目标已满 {{ goalsOfMonth.length }}/{{ MAX_GOALS }}，完成或删除一个后可再添加</div>
      </div>

      <!-- 年度目标 -->
      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky">🌱</span>{{ yYM }} 年度目标</h3>
          <span class="badge badge-active">{{ Math.round(yearGoalStats.pct*100) }}% · {{ yearGoalStats.done }}/{{ yearGoalStats.total }} 已完成</span>
        </div>
        <div v-if="yearGoals.length" class="year-progress"><i :style="{width: (yearGoalStats.pct*100) + '%'}"></i></div>

        <div v-if="!yearGoals.length && !yearAdding" class="empty-state">
          <span class="es-emoji es-blue">🌱</span>
          <span class="es-title">还没有年度目标</span>
          <span class="es-text">添加 1-{{ MAX_YEAR_GOALS }} 条今年想完成的大事，月度复盘会把它们作为评判基准</span>
        </div>

        <div class="yg-grid">
          <div v-for="g in yearGoals" :key="g.id" class="yg-item" :class="{done: g.done}">
            <button class="goal-radio sm" :class="{on: g.done}"
                    :title="g.done ? '标记为未完成' : '标记完成'" @click="toggleYearGoal(g)">
              <span v-if="g.done">✓</span>
            </button>
            <span class="yg-text">{{ g.text }}</span>
            <span v-if="g.done" class="yg-badge">已达成</span>
            <button class="goal-del-x sm" title="删除" @click="removeYearGoal(g.id)">✕</button>
          </div>
          <div v-if="canAddYear && !yearAdding" class="yg-add" @click="openYearAdd">＋ 添加年度目标</div>
        </div>

        <div v-if="yearAdding" class="goal-add-form">
          <input v-model="ygf.text" placeholder="今年想完成的大事…" style="flex:1;min-width:160px" @keyup.enter="addYearGoal">
          <button class="btn btn-primary btn-sm" @click="addYearGoal">添加</button>
          <button class="btn btn-sm btn-ghost" @click="cancelYearAdd">取消</button>
        </div>
      </div>
    </section>
`;

  T.dashboard = `
    <section v-if="page==='dashboard'">
      <div class="card dash-card">
        <div class="card-title">
          <h3><span class="t-ico dash-title-ico">📊</span>月度仪表盘</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftDash(-1)" aria-label="上一月">‹</button>
            <span class="switch-label">{{ dashYM }}</span>
            <button class="btn btn-sm" @click="shiftDash(1)" aria-label="下一月">›</button>
          </div>
        </div>

        <div v-if="dashEmpty" class="empty-state">
          <span class="es-emoji">📊</span>
          <span class="es-title">这个月还没有数据</span>
          <span class="es-text">添加习惯、目标并开始打卡后，这里会自动汇总完成率、连续天数和积分</span>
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
                <span>周评分 {{ scoreText(dash.score.week) }}</span>
                <span>目标 {{ dash.score.goal.toFixed(1) }}</span>
                <span>习惯 {{ dash.score.habit.toFixed(1) }}</span>
              </div>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-blue">🎯</span>
              <b>{{ pctText(dash.goals.rate) }}</b>
              <span class="dk-k">目标完成率</span>
              <div class="progress dk-bar"><i :style="{width:(dash.goals.rate===null?0:Math.round(dash.goals.rate*100))+'%'}"></i></div>
              <span class="dk-sub">已完成 {{ dash.goals.done }}/{{ dash.goals.total }}<template v-if="dash.goals.partial"> · 进行中 {{ dash.goals.partial }}</template></span>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-green">✅</span>
              <b>{{ pctText(dash.habits.rate) }}</b>
              <span class="dk-k">习惯打卡率</span>
              <div class="progress dk-bar"><i class="bar-green" :style="{width:(dash.habits.rate===null?0:Math.round(dash.habits.rate*100))+'%'}"></i></div>
              <span class="dk-sub">打卡 {{ dash.habits.doneSlots }}/{{ dash.habits.totalSlots }} 格 · {{ dash.habits.activeCount }} 个习惯</span>
            </div>

            <div class="dk-card">
              <span class="dk-ico dk-amber">⭐</span>
              <b>{{ dash.points.earned }}</b>
              <span class="dk-k">当月积分</span>
              <div class="dk-pt"><span class="v-green">+{{ dash.points.earned }}</span><span class="v-red">−{{ dash.points.spent }}</span></div>
              <span class="dk-sub">余额 {{ dash.points.balance }} 分</span>
            </div>
          </div>

          <!-- 坚持 + 评分构成 -->
          <div class="dash-cols">
            <div class="dash-box">
              <div class="db-title">🔥 坚持情况</div>
              <div class="ds-hero"><b>{{ dash.streak.current }}</b><span>天 · 当前连续</span></div>
              <div class="ds-grid">
                <div><b>{{ dash.habits.bestStreak }}</b><span>本月最长连续</span></div>
                <div><b>{{ dash.habits.checkinDays }}<i>/{{ dash.elapsed }}</i></b><span>打卡天数</span></div>
                <div><b>{{ dash.habits.fullDays }}</b><span>全勤天数</span></div>
              </div>
            </div>

            <div class="dash-box">
              <div class="db-title">月评分构成 <span class="db-note">权重 {{ dash.score.weights.week }}:{{ dash.score.weights.goal }}:{{ dash.score.weights.habit }}</span></div>
              <div class="bar-row"><span class="lbl">周评分平均</span><div class="progress"><i :style="{width:(dash.score.week===null?0:dash.score.week*10)+'%'}"></i></div><span class="val">{{ scoreText(dash.score.week) }}</span></div>
              <div class="bar-row"><span class="lbl">目标完成度</span><div class="progress"><i :style="{width:dash.score.goal*10+'%'}"></i></div><span class="val">{{ dash.score.goal.toFixed(1) }}</span></div>
              <div class="bar-row"><span class="lbl">习惯培养度</span><div class="progress"><i class="bar-green" :style="{width:dash.score.habit*10+'%'}"></i></div><span class="val">{{ dash.score.habit.toFixed(1) }}</span></div>
              <div class="db-note" style="margin-top:8px">当前月按截至今天统计，历史月按整月统计；周评分未填时计 0</div>
            </div>
          </div>

          <!-- 本月每日打卡柱 -->
          <div class="dash-box">
            <div class="db-title">本月每日打卡 <span class="db-note">柱高＝当天完成习惯的比例</span></div>
            <div class="dash-bars">
              <div v-for="d in dash.habits.daily" :key="d.date" class="dbar-col" :class="{future:d.isFuture,today:d.isToday}" :title="d.date+' 完成 '+d.done+'/'+d.total">
                <i class="dbar" :class="{full:d.pct===1&&d.total>0,part:d.pct>0&&d.pct<1}" :style="{height:dashH(d)+'%'}"></i>
                <span class="dbar-day" v-if="d.day===1||d.day%5===0||d.isToday">{{ d.day }}</span>
              </div>
            </div>
            <div class="dash-legend">
              <span class="lg lg-full"></span>全勤<span class="lg lg-part"></span>部分<span class="lg lg-none"></span>未打<span class="lg lg-future"></span>未到
            </div>
          </div>

          <!-- 目标明细 + 近6月积分 -->
          <div class="dash-cols">
            <div class="dash-box">
              <div class="db-title">本月目标 <button class="btn btn-sm btn-ghost db-more" @click="goPage('goals')">去目标页 ›</button></div>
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
      </div>
    </section>
`;

  T.review = `
    <section v-if="page==='review'">
      <div v-if="weekDraft" class="review-brief">
        <div class="review-brief-main">
          <span class="review-kicker">{{ wKey }} · {{ weekRange }} 起</span>
          <b>{{ weekSavedScore === null ? '还没有保存本周评分' : '本周已记录 ' + weekSavedScore.toFixed(1) + ' / 5' }}</b>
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
          <h3><span class="t-ico t-sky">📋</span>本周复盘</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftW(-1)">‹</button>
            <span class="switch-label">{{ wKey }}</span>
            <button class="btn btn-sm" @click="shiftW(1)">›</button>
          </div>
        </div>
        <div class="small" style="margin-bottom:8px">{{ weekRange }} 起 · 自动得分 <b style="color:var(--accent-deep)">{{ weekAuto === null ? '—' : '★ ' + weekAuto + ' / 5' }}</b></div>
        <div v-for="d in weekDims" :key="d" class="form-row" style="margin-bottom:8px">
          <label style="width:84px">{{ d }}</label>
          <div class="stars">
            <span v-for="n in 5" :key="n" class="star" :class="{on: (+weekDraft.dims[d]||0) >= n}" @click="setDim(d, n)">★</span>
          </div>
          <span class="small" style="width:26px;text-align:right;color:var(--muted)">{{ +weekDraft.dims[d] || '—' }}</span>
        </div>
        <div class="form-row"><label>亮点</label><textarea v-model="weekDraft.highlights" placeholder="本周亮点" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>不足</label><textarea v-model="weekDraft.shortcomings" placeholder="本周不足" style="min-height:38px"></textarea></div>
        <div class="form-row"><label>下周</label><textarea v-model="weekDraft.nextPlan" placeholder="下周计划" style="min-height:38px"></textarea></div>
        <div class="form-row">
          <label>总结分</label>
          <input type="checkbox" v-model="weekDraft.override" style="width:auto">
          <span class="small">手动覆盖</span>
          <input v-if="weekDraft.override" type="number" min="0" max="5" step="0.1" v-model.number="weekDraft.total" style="width:70px">
          <button v-if="weekDraft.override" class="btn btn-sm btn-ghost" @click="clearOverride">清除</button>
          <button class="btn btn-primary btn-sm" style="margin-left:auto" @click="saveWeek">保存</button>
        </div>
        <!-- 周评分趋势：纯 CSS 迷你柱状图，柱高 = 分数，本周高亮（不引任何图表库） -->
        <div v-if="recentWeeks.length" class="trend">
          <div class="trend-title">近 {{ recentWeeks.length }} 周评分趋势</div>
          <div class="trend-bars">
            <div v-for="r in recentWeeks" :key="r.wk" class="trend-col" :class="{cur: r.wk === wKey}">
              <span class="trend-val">★{{ (r.score / 2).toFixed(1) }}</span>
              <div class="trend-track"><i :style="{height: Math.min(100, r.score * 10) + '%'}"></i></div>
              <span class="trend-wk">{{ r.wk }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky">📝</span>本月总结</h3>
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
          <button class="btn btn-primary" @click="saveMonthSummary">保存月总结</button>
          <button class="btn btn-ghost" @click="genMonthReport" :disabled="reportBusy">
            {{ reportBusy ? '生成中…' : '生成月度复盘报告（给 AI 评判）' }}
          </button>
          <span class="sum-hint">当月评分：<b style="color:var(--accent-deep)">{{ overview.score.toFixed(1) }}</b> / 10</span>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <h3><span class="t-ico t-sky">📅</span>年度打卡总览</h3>
          <div style="display:flex;align-items:center;gap:6px">
            <div v-show="yearOpen" class="month-switch">
              <button class="btn btn-sm" @click="shiftY(-1)">‹</button>
              <span class="switch-label">{{ yYM }}</span>
              <button class="btn btn-sm" @click="shiftY(1)">›</button>
            </div>
            <button class="btn btn-sm" @click="yearOpen=!yearOpen">{{ yearOpen ? '收起 ▴' : '展开 ▾' }}</button>
          </div>
        </div>
        <div v-if="!yearOpen" class="year-collapsed" @click="yearOpen=true">
          <span>📊 展开查看 {{ yYM }} 全年打卡热力图与连续天数</span>
        </div>
        <div v-show="yearOpen">
          <div class="y-stats">
            <div class="y-stat"><b>{{ yearData.stats.doneDays }}</b><span>打卡天数</span></div>
            <div class="y-stat"><b>{{ yearData.stats.totalDone }}</b><span>完成次数</span></div>
            <div class="y-stat"><b>{{ yearData.stats.rate }}%</b><span>完成率</span></div>
            <div class="y-stat"><b>{{ yearData.stats.curStreak }}</b><span>当前连续</span></div>
            <div class="y-stat"><b>{{ yearData.stats.bestStreak }}</b><span>最长连续</span></div>
          </div>
          <div class="yheat">
            <div class="yh-months">
              <span v-for="p in yearData.monthPos" :key="p.m" :style="{left: (15 + p.i * 16) + 'px'}">{{ p.m }}月</span>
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
            <span class="yheat-hint">全年 {{ yearData.y }} · 颜色按当日完成习惯数着色 · 悬停看明细</span>
          </div>
        </div>
      </div>
    </section>
`;

  T.finance = `
    <section v-if="page==='finance'">
      <div class="card" style="padding:14px 18px">
        <div class="card-title">
          <h3><span class="t-ico t-sky">💰</span>{{ fYM }} 财务</h3>
          <div class="month-switch">
            <button class="btn btn-sm" @click="shiftF(-1)">‹ 上月</button>
            <span class="switch-label">{{ fYM }}</span>
            <button class="btn btn-sm" @click="shiftF(1)">下月 ›</button>
          </div>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-card s-in"><div class="k">收入</div><div class="v v-green">¥{{ finStats.inc.toFixed(2) }}</div></div>
        <div class="stat-card s-out"><div class="k">支出</div><div class="v v-red">¥{{ finStats.out.toFixed(2) }}</div></div>
        <div class="stat-card s-bal"><div class="k">结余</div><div class="v" :class="finStats.bal>=0?'v-accent':'v-red'">¥{{ finStats.bal.toFixed(2) }}</div></div>
        <div class="stat-card s-bud"><div class="k">预算剩余</div><div class="v v-amber">{{ budgetLeft === null ? '未设' : '¥' + budgetLeft.toFixed(2) }}</div></div>
      </div>

      <div class="finance-insight" :class="'insight-' + financeInsight.tone" role="status">
        <span class="insight-mark">{{ financeInsight.tone === 'danger' ? '!' : financeInsight.tone === 'warning' ? '△' : financeInsight.tone === 'positive' ? '✓' : 'i' }}</span>
        <div><b>{{ financeInsight.title }}</b><span>{{ financeInsight.text }}</span></div>
      </div>

      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-sky">➕</span>记一笔</h3></div>
        <div class="form-row">
          <input v-model="tf.date" placeholder="YYYY-MM-DD" style="width:120px">
          <select v-model="tf.type" style="width:76px" @change="onTxTypeChange"><option value="out">支出</option><option value="in">收入</option></select>
          <select v-model="tf.category" style="width:110px">
            <option v-for="c in txCats()" :key="c" :value="c">{{ c }}</option>
          </select>
          <input id="amountInput" v-model.number="tf.amount" type="number" step="0.01" placeholder="金额" style="width:90px">
          <input v-model="tf.note" placeholder="备注" style="width:150px">
          <button class="btn btn-primary" @click="addTx">记一笔</button>
        </div>
        <div class="small">日常零散支出可不记，只记录大额消费（聚餐 / 礼物 / 旅行等）与收入。</div>
      </div>

      <div class="card">
        <div class="card-title"><h3><span class="t-ico t-sky">🧾</span>本月明细</h3><span class="small">{{ txList.length }} 笔</span></div>
        <div v-if="!txList.length" class="empty-state">
          <span class="es-emoji es-green">🧾</span>
          <span class="es-title">本月还没有大额记录</span>
          <span class="es-text">只记录大额消费（聚餐、礼物、旅行等）和收入，日常零散支出可忽略</span>
          <button class="btn btn-primary btn-sm es-btn" @click="focusAdd">＋ 记第一笔</button>
        </div>
        <div v-for="t in txList" :key="t.id" class="tx-row">
          <span class="tx-date">{{ t.date }}</span>
          <span class="badge" :class="t.type==='in'?'badge-done':'badge-undone'">{{ t.type==='in'?'收':'支' }}</span>
          <span class="grow">{{ t.category }} <span class="small">{{ t.note }}</span></span>
          <span class="tx-amt" :class="t.type==='in'?'in':'out'">{{ t.type==='in'?'+':'-' }}¥{{ t.amount.toFixed(2) }}</span>
          <button class="btn btn-sm btn-danger" @click="removeTx(t.id)">✕</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title"><h3><span class="t-ico t-amber">🍽️</span>支出分类</h3></div>
          <div v-if="!outCatRows.length" class="empty-state">
            <span class="es-emoji es-warm">🍜</span>
            <span class="es-title">本月还没有支出</span>
            <span class="es-text">记一笔大额消费后，这里会按金额排出占比</span>
          </div>
          <div v-for="(r,i) in outCatRows" :key="r.k" class="bar-row">
            <span class="lbl">{{ r.k }}</span>
            <div class="progress"><i :class="{'bar-top': i===0}" :style="{width:(finStats.out?r.v/finStats.out*100:0)+'%'}"></i></div>
            <span class="val">¥{{ r.v.toFixed(2) }}</span>
          </div>
        </div>
        <div class="card">
          <div class="card-title"><h3><span class="t-ico t-sky">💵</span>收入来源</h3></div>
          <div v-if="!inCatRows.length" class="empty-state">
            <span class="es-emoji es-green">💰</span>
            <span class="es-title">本月还没有收入</span>
            <span class="es-text">记一笔收入后，这里会按金额排出占比</span>
          </div>
          <div v-for="(r,i) in inCatRows" :key="r.k" class="bar-row">
            <span class="lbl">{{ r.k }}</span>
            <div class="progress"><i :class="{'bar-top': i===0}" :style="{width:(finStats.inc?r.v/finStats.inc*100:0)+'%'}"></i></div>
            <span class="val">¥{{ r.v.toFixed(2) }}</span>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title"><h3><span class="t-ico t-sky">💹</span>月预算</h3></div>
          <div class="form-row">
            <input v-model="budgetInput" type="number" step="0.01" placeholder="预算金额" style="width:120px">
            <button class="btn btn-primary btn-sm" @click="setBudget">设置</button>
            <span class="small">当前预算 ¥{{ (budgets[fYM] !== undefined ? budgets[fYM] : '未设') }}</span>
          </div>
          <div class="small">输入 0 清除预算</div>
        </div>

        <div class="card">
          <div class="card-title"><h3><span class="t-ico t-sky">🔄</span>同步到 Obsidian</h3></div>
          <div class="sync-box">
            <div class="sync-row">
              <span class="sync-path">📁 {{ obsDir }}</span>
              <button class="btn btn-primary btn-sm" @click="syncToObsidian" :disabled="syncBusy || !hasServer">
                {{ syncBusy ? '同步中…' : '一键同步本月' }}
              </button>
            </div>
            <div class="sync-meta"><span>本次写入：{{ syncTarget }}</span><span v-if="syncLastAt">最近同步：{{ syncLastAt }}</span></div>
            <div v-if="!hasServer" class="sync-state" style="color:var(--rose)">以文件方式打开时无法同步：请用 run.bat 启动（会打开本地服务）。</div>
            <div v-else-if="syncState" class="sync-state" :style="{color: syncState.ok===false ? 'var(--rose)' : 'var(--accent-deep)'}">
              {{ syncState.msg }}
            </div>
            <div class="small" style="margin-top:8px">
              只把当月「收入」和「大额消费」明细追加到「月度记录/{{ fYM }}月度收支.md」文末，供你月度总结；<b>不自动改动</b>正文合计、结余与储蓄率（你自己月底填）。原文件先备份到「.备份」文件夹。
            </div>
          </div>
        </div>
      </div>
    </section>
`;

  T.wealth = `
    <section v-if="page==='wealth'" class="wd-page">
      <!-- 外层浅色容器：让「理财」这块独立世界与主壳视觉上分区，避免红绿语义与主壳混淆 -->
      <div class="wd-shell">
        <div class="wd-context" role="region" aria-label="理财模块说明">
          <div class="wd-context-copy">
            <span class="wd-context-mark">📈</span>
            <div>
              <strong>理财决策台</strong>
              <span>行情、仓位、评分和交易台账集中维护</span>
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" type="button" @click="goPage('today')">返回今日</button>
        </div>
        <iframe v-if="wealthLoaded" ref="wdFrame" src="wealth/index.html"
                title="理财模块" scrolling="no"
                style="width:100%;border:0;display:block"
                :style="{height: wdH + 'px'}"></iframe>
        <div v-else class="empty">加载理财模块…</div>
      </div>
    </section>
`;

  T.shop = `
    <section v-if="page==='shop'">
      <div class="point-stats">
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-gold">💰</span>可兑换积分</div>
          <div class="ps-v">{{ pointTotals.balance }} <span class="ps-u">分</span></div>
          <div class="ps-sub">当前可用余额</div>
          <div v-if="nextReward" class="ps-next">距离「{{ nextReward.name }}」还差 {{ nextReward.cost - pointTotals.balance }} 分</div>
          <div v-else class="ps-next ps-next-ok">已可兑换全部奖励</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-sky">✨</span>今日积分</div>
          <div class="ps-v">{{ pointTotals.todayEarned }} <span class="ps-u">分</span></div>
          <div class="ps-sub">今天获得</div>
        </div>
        <div class="ps-card">
          <div class="ps-k"><span class="t-ico t-green">🏆</span>总积分</div>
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
          <h3><span class="t-ico t-gold">🎁</span>积分商城</h3>
          <div class="shop-tools">
            <span class="small">1 分 ≈ ¥1 · 余额 {{ pointTotals.balance }}</span>
            <span class="shop-count" :class="{full: !canAddItem}">{{ shopItems.length }} / {{ shopLimit }}</span>
            <button class="btn btn-sm" :disabled="!canAddItem" @click="openAddItem"
                    :title="canAddItem ? '添加一个自定义奖励' : '已达上限 ' + shopLimit + ' 个'">＋ 新增奖励</button>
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
              <button class="btn btn-primary btn-sm" @click="addShopItem">＋ 添加</button>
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
              <button class="goods-del" title="删除这个奖励" @click="removeShopItem(it)">🗑</button>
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
                <button class="btn btn-sm btn-ghost" @click="startEditItem(it)">✏️ 编辑</button>
              </div>
            </template>
            <!-- 编辑态 -->
            <template v-else>
              <div class="goods-edit-head">
                <span class="goods-edit-title">编辑奖励</span>
                <button class="btn btn-sm btn-ghost btn-x" title="删除这个奖励" @click="removeShopItem(it)">🗑 删除</button>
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
                <button class="btn btn-primary btn-sm" @click="saveEditItem">💾 保存</button>
                <button class="btn btn-sm btn-ghost" @click="cancelEdit">取消</button>
              </div>
            </template>
          </div>
        </div>
      </div>

      <div v-if="shopTab==='feed'" class="card">
        <div class="card-title"><h3><span class="t-ico t-sky">📒</span>积分流水（含兑换）</h3><span class="small">最近 {{ feedList.length }} 条 · 兑换可撤销</span></div>
        <div v-if="!feedList.length" class="empty-state">
          <span class="es-emoji es-warm">🪙</span>
          <span class="es-title">还没有积分记录</span>
          <span class="es-text">去打卡或完成目标，积分会自动记在这里</span>
        </div>
        <div v-for="l in feedList" :key="l.id" class="tx-row">
          <span class="tx-date">{{ l.date }}</span>
          <span class="badge" :class="l.kind==='spend'?'badge-undone':'badge-done'">{{ l.kind==='spend'?'兑换':'获得' }}</span>
          <span class="grow">{{ l.note }}</span>
          <span class="tx-amt" :class="l.kind==='spend'?'out':'in'">{{ l.kind==='spend'?'-':'+' }}{{ l.points }}</span>
          <button v-if="l.kind==='spend' && l.source==='redeem'" class="btn btn-xs btn-ghost" @click="revokeRedeem(l)">撤销</button>
        </div>
      </div>

      <!-- 积分获取规则：默认收起，点击整行展开 -->
      <div class="card rules-card">
        <button class="rules-head" @click="rulesOpen=!rulesOpen" :aria-expanded="rulesOpen">
          <span class="rh-left"><span class="t-ico t-amber">📜</span><b>积分获取规则</b></span>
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
    <div v-if="showSettings" class="overlay" @click.self="showSettings=false">
      <div class="modal">
        <div class="modal-head">
          <h3>⚙ 设置</h3>
          <button class="close-x" @click="showSettings=false">✕</button>
        </div>

        <div class="setting-block">
          <h4>周评分维度</h4>
          <div class="chip-list">
            <span v-for="(d,i) in settings.weekDims" :key="d" class="chip">{{ d }}<button class="x" @click="removeDim(i)">✕</button></span>
            <button class="btn btn-sm btn-ghost" @click="addDim">+ 添加</button>
          </div>
        </div>

        <div class="setting-block">
          <h4>支出分类（与 Obsidian 月度收支模板对齐）</h4>
          <div class="chip-list">
            <span v-for="(c,i) in settings.outCats" :key="c" class="chip">{{ c }}<button class="x" @click="removeCat(i)">✕</button></span>
            <button class="btn btn-sm btn-ghost" @click="addCat">+ 添加</button>
          </div>
        </div>

        <div class="setting-block">
          <h4>收入分类</h4>
          <div class="chip-list">
            <span v-for="(c,i) in settings.inCats" :key="'in'+c" class="chip">{{ c }}<button class="x" @click="removeInCat(i)">✕</button></span>
            <button class="btn btn-sm btn-ghost" @click="addInCat">+ 添加</button>
          </div>
        </div>

        <div class="setting-block">
          <h4>月评分权重（和须为 100）</h4>
          <div class="form-row"><label>周评分平均 %</label><input type="number" v-model.number="settings.weights.week" style="width:80px"></div>
          <div class="form-row"><label>目标完成度 %</label><input type="number" v-model.number="settings.weights.goal" style="width:80px"></div>
          <div class="form-row"><label>习惯培养度 %</label><input type="number" v-model.number="settings.weights.habit" style="width:80px"></div>
          <button class="btn btn-primary btn-sm" @click="saveWeights">保存权重</button>
        </div>

        <div class="setting-block">
          <h4>Obsidian 财务目录</h4>
          <div class="form-row">
            <input v-model="obsDir" style="flex:1;min-width:200px;font-family:var(--mono);font-size:12px">
            <button class="btn btn-primary btn-sm" @click="saveObsDir">保存</button>
          </div>
          <div class="small">存放「YYYY-MM月度收支.md / 月度复盘报告.md」的文件夹，默认指向你的 Obsidian 库。</div>
        </div>

        <div class="setting-block">
          <h4>数据备份</h4>
          <div class="form-row">
            <button class="btn btn-primary btn-sm" @click="doExport">导出备份 JSON</button>
            <label class="btn btn-sm" style="cursor:pointer">导入备份 <input type="file" accept=".json" style="display:none" @change="onImportFile"></label>
          </div>
          <div class="form-row">
            <button class="btn btn-sm" @click="doMigrate">从旧网页版迁移</button>
            <span class="small">读取旧版 localStorage（lifeSystem_v1）</span>
          </div>
          <div class="small">数据保存在浏览器本地，换浏览器/清缓存前先导出备份。</div>
        </div>

        <div class="setting-block">
          <h4>数据库（对象生命周期）</h4>
          <div class="form-row">
            <span class="small">存储模式：<b>{{ dbMode === 'db' ? 'SQLite 数据库' : 'localStorage（降级）' }}</b></span>
            <button v-if="dbMode === 'db'" class="btn btn-sm" @click="loadDbStats">刷新状态</button>
          </div>
          <div v-if="dbMode === 'db'" class="db-stats">
            <div v-for="(s,k) in dbStats" :key="k" class="db-row">
              <span class="db-k">{{ k }}</span>
              <span class="db-n">{{ s.alive }}</span>
              <span class="db-d" v-if="s.deleted">已删 {{ s.deleted }}</span>
            </div>
          </div>
          <div v-if="dbMode === 'db'" class="form-row">
            <button class="btn btn-sm" @click="purgeDb">清理 30 天前已删记录</button>
            <span class="small">删除走软删，可恢复；这里只清理长期躺在回收站里的旧数据。</span>
          </div>
          <div v-else class="small">用 run.bat 启动本地服务即自动切到 SQLite 数据库模式。</div>
        </div>
      </div>
    </div>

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

    <div class="footer-note">生活系统 v3.0 · 数据全部留在本机</div>
  </main>
</div>
`;

  T.full = [T.head, T.today, T.goals, T.dashboard, T.review, T.finance, T.wealth, T.shop, T.tail].join("\n");
  window.TPL = T;
})();

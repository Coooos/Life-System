/* templates/countdown.js — 倒数日面板
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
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
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.countdown", ["ui.templates"], T.countdown);
})();

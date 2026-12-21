/* templates/tail.js — 设置页与收尾（弹层、页脚）
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
 * 段落内容逐字来自拆分前的 app-templates.js。
 */
(function () {
  "use strict";
  const T = window.TPL;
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
          <p>两套终端主题：日间终端（冷灰绿浅色，白天用）与午夜终端（冷黑蓝暗色，晚上用）。点选即时切换并记住选择，侧栏底部也有一键切换。</p>
        </div>
        <div class="settings-sec-body">
          <div class="theme-choices" role="group" aria-label="选择外观主题">
            <button type="button" class="theme-choice t-light" :class="{active: settings.theme === 'light'}" @click="setTheme('light')" :aria-pressed="settings.theme === 'light'">
              <span class="tc-thumb" aria-hidden="true">
                <span class="tc-side"><i class="tc-logo"></i><i class="tc-nav on"></i><i class="tc-nav"></i><i class="tc-nav"></i></span>
                <span class="tc-main">
                  <span class="tc-bar"></span>
                  <span class="tc-row"><span class="tc-panel"></span><span class="tc-panel"></span></span>
                  <span class="tc-btn"></span>
                </span>
              </span>
              <span class="tc-meta">
                <span class="tc-name">日间终端</span>
                <span class="tc-en">Daylight Terminal</span>
                <span class="tc-desc">冷灰绿浅色画布 · 白天使用</span>
              </span>
              <span class="tc-radio" aria-hidden="true"><ui-icon name="check" /></span>
            </button>
            <button type="button" class="theme-choice t-dark" :class="{active: settings.theme === 'dark'}" @click="setTheme('dark')" :aria-pressed="settings.theme === 'dark'">
              <span class="tc-thumb" aria-hidden="true">
                <span class="tc-side"><i class="tc-logo"></i><i class="tc-nav on"></i><i class="tc-nav"></i><i class="tc-nav"></i></span>
                <span class="tc-main">
                  <span class="tc-bar"></span>
                  <span class="tc-row"><span class="tc-panel"></span><span class="tc-panel"></span></span>
                  <span class="tc-btn"></span>
                </span>
              </span>
              <span class="tc-meta">
                <span class="tc-name">午夜终端</span>
                <span class="tc-en">Night Terminal</span>
                <span class="tc-desc">冷黑蓝暗色画布 · 晚上使用</span>
              </span>
              <span class="tc-radio" aria-hidden="true"><ui-icon name="check" /></span>
            </button>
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
  if (typeof LS !== "undefined" && LS.register) LS.register("ui.templates.tail", ["ui.templates"], T.tail);
})();

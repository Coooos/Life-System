/* templates/tail.js — 设置页与收尾（弹层、页脚）
 * 2026-12-22 方案 C「运维终端 OPS TERMINAL」：页头 → 三张窄卡（外观 / 复盘评分 / 收支分类）→ 命令行（Obsidian / 备份迁移）
 * → 数据库主区（集合统计表 + 诊断清理 + 备份时间线）。原有全部绑定逐一保留；
 * 布局样式在 css/14-settings-ops.css（作用域 .settings-page.ops-page）。
 * 依赖：js/ui/templates/_base.js（提供 window.TPL）。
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

    <section v-if="page==='mine'" class="settings-page ops-page">
      <!-- ========== 页头 ========== -->
      <header class="ops-top">
        <div class="ops-top-copy">
          <span class="ops-kick">SETTINGS · OPS TERMINAL · {{ dbMode === 'db' ? (dbFileName ? 'db/' + dbFileName : 'SQLite') : 'LOCALSTORAGE' }}<template v-if="dbMode === 'db'"> · schema v{{ dbVersion || '—' }}</template></span>
          <h1 class="ops-title">设置<span class="ops-cur">_</span></h1>
          <p class="ops-sub">
            <template v-if="dbMode === 'db' && dbOverview.ready">存储 <b>SQLite</b> · <b>{{ dbOverview.count }}</b> 集合 · <b>{{ dbOverview.totalAlive.toLocaleString() }}</b> 行 · 已删 <b>{{ dbOverview.totalDeleted }}</b> · 诊断 <b>{{ dbDiagnosis ? dbDiagnosis.errors.length + ' 错 ' + dbDiagnosis.warnings.length + ' 提醒' : '未运行' }}</b> · 最近备份 <b>{{ lastDbBackup ? fmtStamp(lastDbBackup) : '—' }}</b></template>
            <template v-else-if="dbMode === 'db'">存储 <b>SQLite</b> · 正在读取数据库状态…</template>
            <template v-else>存储 <b>localStorage（降级）</b> · 未连接本地 SQLite 服务</template>
          </p>
        </div>
        <div class="ops-top-act" v-if="dbMode === 'db'">
          <button type="button" class="btn btn-sm" @click="runDbDiagnosis"><ui-icon name="shield" /> 运行数据诊断</button>
          <button type="button" class="btn btn-sm btn-primary" @click="backupDbNow"><ui-icon name="database" /> 备份 SQLite</button>
        </div>
      </header>

      <div class="ops-grid">
        <!-- ========== ① 外观 ========== -->
        <div class="ops-card ops-c4">
          <div class="ops-ph">
            <div class="ops-pht"><b>外观</b><em>APPEARANCE</em></div>
            <span class="ops-phr">{{ settings.theme === 'dark' ? '午夜 ✓' : '日间 ✓' }}</span>
          </div>
          <div class="ops-thc" role="group" aria-label="选择外观主题">
            <button type="button" class="ops-th ops-th-light" :class="{on: settings.theme === 'light'}" :aria-pressed="settings.theme === 'light'" @click="setTheme('light')">
              <span class="ops-sw" aria-hidden="true"><span class="ops-sw-sd"><i></i><i></i><i></i></span><span class="ops-sw-mn"><i class="b1"></i><i class="b2"></i><i class="b3"></i></span></span>
              <span class="ops-thm"><b>日间终端</b><em>Daylight Terminal</em><small>冷灰绿浅色画布</small></span>
              <span class="ops-rd" aria-hidden="true"><ui-icon name="check" /></span>
            </button>
            <button type="button" class="ops-th ops-th-dark" :class="{on: settings.theme === 'dark'}" :aria-pressed="settings.theme === 'dark'" @click="setTheme('dark')">
              <span class="ops-sw" aria-hidden="true"><span class="ops-sw-sd"><i></i><i></i><i></i></span><span class="ops-sw-mn"><i class="b1"></i><i class="b2"></i><i class="b3"></i></span></span>
              <span class="ops-thm"><b>午夜终端</b><em>Night Terminal</em><small>冷黑蓝暗色画布</small></span>
              <span class="ops-rd" aria-hidden="true"><ui-icon name="check" /></span>
            </button>
          </div>
          <p class="ops-note">点选即时切换并记住选择，侧栏底部也有一键切换。</p>
        </div>

        <!-- ========== ② 复盘评分 ========== -->
        <div class="ops-card ops-c4">
          <div class="ops-ph">
            <div class="ops-pht"><b>复盘评分</b><em>SCORING</em></div>
            <span class="ops-phr">{{ settings.weekDims.length }} 维 · {{ settings.weights.week }} / {{ settings.weights.goal }} / {{ settings.weights.habit }}</span>
          </div>
          <div class="ops-h5">周评分维度<em>WEEK DIMS</em></div>
          <div class="ops-chips">
            <span v-for="(d,i) in settings.weekDims" :key="d" class="ops-chip">{{ d }}<button type="button" class="ops-x" :aria-label="'删除维度 ' + d" @click="removeDim(i)">✕</button></span>
            <button type="button" class="ops-chip ops-chip-add" @click="addDim">＋ 添加</button>
          </div>
          <div class="ops-h5">月评分权重<em>WEIGHTS</em></div>
          <div class="ops-wts">
            <label class="ops-wt"><span>周评分</span><span class="ops-inp"><input type="number" min="0" max="100" step="1" v-model.number="settings.weights.week" aria-label="周评分平均权重"><b>%</b></span></label>
            <label class="ops-wt"><span>目标完成</span><span class="ops-inp"><input type="number" min="0" max="100" step="1" v-model.number="settings.weights.goal" aria-label="目标完成度权重"><b>%</b></span></label>
            <label class="ops-wt"><span>习惯强度</span><span class="ops-inp"><input type="number" min="0" max="100" step="1" v-model.number="settings.weights.habit" aria-label="习惯强度权重"><b>%</b></span></label>
            <span class="ops-wsum" :class="{bad: opsWeightSum !== 100}">{{ opsWeightSum }}% {{ opsWeightSum === 100 ? '✓' : '≠ 100' }}</span>
          </div>
          <div class="ops-wrow">
            <span class="ops-prev">= {{ opsMonthScore }} 月评分</span>
            <button type="button" class="btn btn-primary btn-sm" @click="saveWeights">保存权重</button>
          </div>
        </div>

        <!-- ========== ③ 收支分类 ========== -->
        <div class="ops-card ops-c4">
          <div class="ops-ph">
            <div class="ops-pht"><b>收支分类</b><em>CATEGORIES</em></div>
            <span class="ops-phr">支出 {{ settings.outCats.length }} · 收入 {{ settings.inCats.length }}</span>
          </div>
          <div class="ops-h5">支出<em>EXPENSE</em></div>
          <div class="ops-chips">
            <span v-for="(c,i) in settings.outCats" :key="c" class="ops-chip">{{ c }}<button type="button" class="ops-x" :aria-label="'删除支出分类 ' + c" @click="removeCat(i)">✕</button></span>
            <button type="button" class="ops-chip ops-chip-add" @click="addCat">＋ 添加</button>
          </div>
          <div class="ops-h5">收入<em>INCOME</em></div>
          <div class="ops-chips">
            <span v-for="(c,i) in settings.inCats" :key="'in' + c" class="ops-chip">{{ c }}<button type="button" class="ops-x" :aria-label="'删除收入分类 ' + c" @click="removeInCat(i)">✕</button></span>
            <button type="button" class="ops-chip ops-chip-add" @click="addInCat">＋ 添加</button>
          </div>
        </div>

        <!-- ========== ④ 两条命令行：Obsidian 同步 / 备份与迁移 ========== -->
        <div class="ops-card ops-c12 ops-cmd">
          <div class="ops-cmdbar">
            <span class="ops-lab">› SYNC · OBSIDIAN</span>
            <input class="ops-cmdinp" v-model="obsDir" placeholder="例如 D:\Obsidian\月度收支" aria-label="Obsidian 财务目录">
            <button type="button" class="btn btn-sm btn-primary" @click="saveObsDir">保存</button>
            <span class="ops-cmdhint">留空则不同步 · 写入 YYYY-MM月度收支.md / 月度复盘报告.md</span>
          </div>
          <div class="ops-cmdbar">
            <span class="ops-lab">› BACKUP · MIGRATE</span>
            <button type="button" class="btn btn-sm" @click="doExport"><ui-icon name="download" /> 导出备份 JSON</button>
            <label class="btn btn-sm ops-filebtn"><ui-icon name="upload" /> 导入备份<input type="file" accept=".json" style="display:none" @change="onImportFile"></label>
            <button type="button" class="btn btn-sm" @click="doMigrate">从旧网页版迁移</button>
            <span class="ops-cmdhint">读旧版 localStorage（lifeSystem_v1）· {{ dbMode === 'db' ? 'SQLite 是主存储，仍建议定期导出 JSON 备份' : '数据保存在当前浏览器，换浏览器或清缓存前先导出备份' }}</span>
          </div>
        </div>

        <!-- ========== ⑤ 数据库主区 ========== -->
        <div class="ops-card ops-c12 ops-db">
          <div class="ops-ph">
            <div class="ops-pht"><b>数据库</b><em>DATABASE · SQLITE</em></div>
            <span class="ops-phr">{{ dbMode === 'db' ? (dbFileName ? 'db/' + dbFileName : 'SQLite') + ' · schema v' + (dbVersion || '—') + (dbLoadedAt ? ' · 已读取 ' + dbLoadedAt : '') : 'localStorage 降级' }}</span>
          </div>

          <!-- 降级态：浏览器 localStorage -->
          <div v-if="dbMode !== 'db'" class="ops-degrade">
            <p class="ops-note">用 启动生活系统.bat 启动本地服务即自动切到 SQLite 数据库模式。</p>
            <p class="ops-note ops-path">{{ storageHint }}</p>
          </div>

          <div v-else class="ops-dbgrid">
            <div class="ops-dbmain">
              <div class="ops-dbhead">
                <div class="ops-dbchips">
                  <span class="ops-chip ops-chip-on">● SQLite 数据库</span>
                  <template v-if="dbOverview.ready">
                    <span class="ops-chip">{{ dbOverview.count }} 集合</span>
                    <span class="ops-chip">{{ dbOverview.totalAlive.toLocaleString() }} 行</span>
                    <span v-if="dbOverview.totalDeleted" class="ops-chip ops-chip-warn">已删 {{ dbOverview.totalDeleted }}</span>
                  </template>
                </div>
                <button type="button" class="btn btn-sm" @click="loadDbStats"><ui-icon name="refresh" /> 刷新状态</button>
              </div>
              <p class="ops-note ops-path">{{ storageHint }}</p>

              <div v-if="!dbOverview.ready" class="ops-note ops-wait">正在读取数据库状态…</div>
              <template v-else>
                <div class="ops-dbcols">
                  <table class="ops-dbt">
                    <tbody>
                      <tr v-for="r in dbOverview.left" :key="r.k">
                        <td class="ops-k2">{{ r.k }}</td>
                        <td class="ops-n">{{ r.alive.toLocaleString() }}</td>
                        <td class="ops-dd" :class="{has: r.deleted > 0}">{{ r.deleted > 0 ? '删 ' + r.deleted : '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="ops-dbt">
                    <tbody>
                      <tr v-for="r in dbOverview.right" :key="r.k">
                        <td class="ops-k2">{{ r.k }}</td>
                        <td class="ops-n">{{ r.alive.toLocaleString() }}</td>
                        <td class="ops-dd" :class="{has: r.deleted > 0}">{{ r.deleted > 0 ? '删 ' + r.deleted : '—' }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div class="ops-dbsum">
                  <span>以上 {{ dbOverview.topCount }} 个 · 其余 {{ dbOverview.restCount }} 个集合共 {{ dbOverview.restAlive.toLocaleString() }} 行 · 合计 {{ dbOverview.count }} 集合 / {{ dbOverview.totalAlive.toLocaleString() }} 行 / 已删 {{ dbOverview.totalDeleted }} 行</span>
                  <span>诊断：{{ dbDiagnosis ? dbDiagnosis.errors.length + ' 错 · ' + dbDiagnosis.warnings.length + ' 提醒' : '未运行' }}{{ dbDiagnosisAt ? '（' + dbDiagnosisAt + '）' : '' }}</span>
                </div>
              </template>

              <div class="ops-actions">
                <button type="button" class="btn btn-sm" @click="runDbDiagnosis"><ui-icon name="shield" /> 运行数据诊断</button>
                <button type="button" class="btn btn-sm" @click="backupDbNow"><ui-icon name="database" /> 备份 SQLite</button>
                <button type="button" class="btn btn-sm" @click="purgeDb"><ui-icon name="trash-2" /> 清理 30 天前已删记录</button>
                <span class="ops-hint">软删可恢复；清理只动 30 天前的旧数据</span>
              </div>
              <p v-if="lastDbBackup" class="ops-note">最近 SQLite 备份：{{ fmtStamp(lastDbBackup) }}</p>

              <!-- 诊断明细：只在跑了诊断且有错 / 提醒时出现 -->
              <div v-if="dbDiagnosis && (dbDiagnosis.errors.length || dbDiagnosis.warnings.length)" class="ops-diag">
                <div v-for="(e,i) in dbDiagnosis.errors" :key="'e' + i" class="ops-diagrow err">
                  <span class="ops-diagt">错误</span><span class="ops-diagm">{{ e.message }}<template v-if="e.details"> · {{ e.details }}</template></span>
                </div>
                <div v-for="(w,i) in dbDiagnosis.warnings" :key="'w' + i" class="ops-diagrow warn">
                  <span class="ops-diagt">提醒</span><span class="ops-diagm">{{ w.message }}<template v-if="w.details"> · {{ w.details }}</template></span>
                </div>
              </div>
            </div>

            <!-- 备份时间线 -->
            <div class="ops-dbside">
              <div class="ops-sidehead">
                <div class="ops-h5">备份<em>BACKUPS · {{ backups.length }} 份</em></div>
                <button type="button" class="btn btn-xs btn-ghost ops-bkrefresh" @click="loadBackups"><ui-icon name="refresh" /> 刷新</button>
              </div>
              <p v-if="!backups.length" class="ops-note">还没有备份文件。点「备份 SQLite」先存一份。</p>
              <ul v-else class="ops-bkl">
                <li v-for="b in backups" :key="b.file" class="ops-bl">
                  <span class="ops-w">{{ fmtStamp(b.mtime) }}</span>
                  <span class="ops-m">{{ Math.round((b.size || 0) / 1024) }} KB · {{ b.kind === 'guard' ? '恢复前保护备份' : '快照' }} · <span :class="b.integrity === 'ok' ? 'ops-ok' : 'ops-bad'">{{ b.integrity === 'ok' ? '完整性正常' : '完整性异常' }}</span></span>
                  <button type="button" class="btn btn-sm ops-dng" :disabled="b.integrity !== 'ok'" @click="restoreFromBackup(b)">恢复</button>
                </li>
              </ul>
              <p class="ops-note">每天首次启动自动存一份快照；恢复前先给当前库留一份「恢复前保护备份」，恢复后页面重新载入。</p>
            </div>
          </div>
        </div>
      </div>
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
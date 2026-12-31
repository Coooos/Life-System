<#
.SYNOPSIS
    life-system 文档体检（只读，不修改任何文件）。

.DESCRIPTION
    对 AGENTS.md 与 .agent 文档体系做结构一致性检查，对齐 Version10 脚手架并把 LifeOS 已有规则保留下来：
    - 断链：AGENTS.md / README.md / CONTRIBUTING.md / .agent 下 markdown 的相对链接能否解析
    - statues：current.md（≤MaxCurrentLines，不得放 done 任务，检查更新日期）与 index.md（append-only、收录所有日期记录、状态一致）
    - 任务记录：YYYY-MM-DD-*.md 必填字段（状态/更新/目标与验收范围/阻塞与未验证项/下一步）、状态值、行数
    - knowledge：00-索引.md 存在、册清单无重复、每册有「最后核对」、单册 ≤MaxKnowledgeKB；变更日志 ≤MaxChangelogKB 且单行 ≤MaxChangelogLineChars
    - skills：每个 skills/<name>/ 下有 SKILL.md；skills.md（SOP 总纲）存在
    - experience：experience/experience.md 存在
    - AGENTS.md 行数/体量预算、遗留占位符 {{...}}、.agent 下的临时日志/备份文件
    - 旧目录 .agent/status 不再使用（迁移后应删除）

    退出码：0 无 error（-Strict 时警告也算）；1 有 error；2 参数或路径错误。

.EXAMPLE
    pwsh -File tools/agent-lint.ps1
    pwsh -File tools/agent-lint.ps1 -Strict
#>
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$AgentDir = '.agent',
    [string]$StatusDir = 'statues',
    [int]$MaxAgentsLines = 80,
    [int]$MaxAgentsKB = 8,
    [int]$MaxCurrentLines = 25,
    [int]$MaxStatueLines = 120,
    [int]$MaxCurrentAgeDays = 14,
    [int]$MaxKnowledgeKB = 30,
    [int]$MaxChangelogKB = 40,
    [int]$MaxChangelogLineChars = 600,
    [switch]$Strict
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
$agentsFile = Join-Path $RepoRoot 'AGENTS.md'
if (-not (Test-Path -LiteralPath $agentsFile)) { Write-Output "ERROR 未找到 AGENTS.md：$agentsFile"; exit 2 }

$errors = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
$notes = New-Object System.Collections.Generic.List[string]
function Add-Error([string]$m) { $errors.Add($m) }
function Add-Warn([string]$m) { $warnings.Add($m) }
# Windows PowerShell 5.1 没有 [System.IO.Path]::GetRelativePath，这里自己算
function Get-RelPath([string]$full) {
    $full = [System.IO.Path]::GetFullPath($full)
    $root = $RepoRoot.TrimEnd('\') + '\'
    if ($full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) { return $full.Substring($root.Length).Replace('\', '/') }
    return $full.Replace('\', '/')
}

# git 可用时用于知识册「最后核对」的新鲜度检查；不可用就跳过（不报错）
$gitExe = Get-Command -Name git -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty Source
$gitTop = ''
function GitAt([string]$dir, [string[]]$gitArgs) {
    if (-not $gitExe) { return $null }
    try { return (& $gitExe -C $dir @gitArgs 2>$null) } catch { return $null }
}
if ($gitExe) {
    $topOut = GitAt $RepoRoot @('rev-parse', '--show-toplevel')
    if ($topOut) { $gitTop = ([string]::Join('', @($topOut))).Trim().Replace('\', '/') }
}
$today = Get-Date -Format 'yyyy-MM-dd'

# ---------- 收集文档 ----------
$docs = New-Object System.Collections.Generic.List[string]
$docs.Add($agentsFile)
foreach ($extra in @('README.md', 'CONTRIBUTING.md')) {
    $p = Join-Path $RepoRoot $extra
    if (Test-Path -LiteralPath $p) { $docs.Add($p) }
}
$agentDir = Join-Path $RepoRoot $AgentDir
if (Test-Path -LiteralPath $agentDir) {
    Get-ChildItem -LiteralPath $agentDir -Recurse -Filter '*.md' -File | ForEach-Object { $docs.Add($_.FullName) }
} else {
    Add-Error "未找到 $AgentDir 目录"
}
if (Test-Path -LiteralPath (Join-Path $agentDir 'status')) {
    Add-Error "$AgentDir/status 旧目录仍存在：状态已迁到 $AgentDir/$StatusDir，旧 track 目录应删除"
}

# ---------- 1. 断链 ----------
foreach ($file in $docs) {
    $dir = Split-Path -Parent $file
    $rel = Get-RelPath $file
    $text = Get-Content -LiteralPath $file -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    # 跳过 fenced code block 与行内代码里的链接样例，避免把示例当真实断链误报
    $scan = [regex]::Replace($text, '(?s)```.*?```', '')
    $scan = [regex]::Replace($scan, '(?s)~~~.*?~~~', '')
    $scan = [regex]::Replace($scan, '`[^`]*`', '')
    foreach ($m in [regex]::Matches($scan, '\[[^\]]*\]\(([^)\s]+)\)')) {
        $target = $m.Groups[1].Value
        if ($target -match '^(https?:|mailto:|#)') { continue }
        if ($target.Contains('{{')) { continue }
        $target = $target.Split('#')[0]
        if (-not $target) { continue }
        if ($target -match '^[A-Za-z]:' -or $target.StartsWith('/')) { continue }
        $resolved = Join-Path $dir ($target -replace '/', '\')
        if (-not (Test-Path -LiteralPath $resolved)) { Add-Error "断链 $rel -> $target" }
    }
}

# ---------- 2. statues 任务记录 / current / index ----------
$statusPath = Join-Path $agentDir $StatusDir
$required = @('状态', '更新', '目标与验收范围', '阻塞与未验证项', '下一步')
if (-not (Test-Path -LiteralPath $statusPath)) {
    Add-Error "未找到 $AgentDir/$StatusDir 目录"
} else {
    foreach ($f in @('README.md', 'current.md', 'index.md')) {
        if (-not (Test-Path -LiteralPath (Join-Path $statusPath $f))) { Add-Error "$AgentDir/$StatusDir/$f 不存在" }
    }
    $statueRecords = @(Get-ChildItem -LiteralPath $statusPath -Filter '*.md' -File |
        Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}-' } | Sort-Object Name)
    foreach ($rec in $statueRecords) {
        $rel = Get-RelPath $rec.FullName
        $lines = @(Get-Content -Encoding UTF8 -LiteralPath $rec.FullName)
        $text = $lines -join "`n"
        foreach ($field in $required) {
            if ($text -notmatch "(?m)^-\s*$field[：:]") { Add-Error "缺字段 $rel ：$field" }
        }
        $sm = [regex]::Match($text, '(?m)^-\s*状态[：:]\s*([A-Za-z]+)')
        if ($sm.Success -and $sm.Groups[1].Value -notin @('planned', 'running', 'blocked', 'done')) {
            Add-Warn "状态值 $rel ：$($sm.Groups[1].Value) 不在约定集合（planned/running/blocked/done）"
        }
        if ($lines.Count -gt $MaxStatueLines) { Add-Warn "行数 $rel = $($lines.Count) > $MaxStatueLines" }
    }

    $currentFile = Join-Path $statusPath 'current.md'
    if (Test-Path -LiteralPath $currentFile) {
        $curLines = @(Get-Content -Encoding UTF8 -LiteralPath $currentFile)
        if ($curLines.Count -gt $MaxCurrentLines) { Add-Error "$AgentDir/$StatusDir/current.md = $($curLines.Count) 行 > $MaxCurrentLines（需归档到 index.md）" }
        $currentText = $curLines -join "`n"
        if ($currentText -match '前一完成任务') { Add-Warn "$AgentDir/$StatusDir/current.md 含「前一完成任务」段落，应改为一行并归档" }
        $smCur = [regex]::Match($currentText, '(?m)^\s*-\s*状态\s*[：:]\s*(.+?)\s*$')
        if (-not $smCur.Success) {
            Add-Warn "$AgentDir/$StatusDir/current.md 缺「- 状态：」行"
        } else {
            $sv = $smCur.Groups[1].Value.Trim()
            $tok = [regex]::Match($sv, '^[A-Za-z]+').Value
            if ($tok -eq 'done') {
                Add-Error "$AgentDir/$StatusDir/current.md 的任务状态是 done：已完成任务应移出 current.md，在 index.md 追加结论行（append-only）"
            } elseif ($tok -notin @('planned', 'running', 'blocked')) {
                Add-Warn "$AgentDir/$StatusDir/current.md 状态值不合约定：$($sv.Substring(0, [Math]::Min(24, $sv.Length)))"
            }
        }
        $um = [regex]::Match($currentText, '(?m)^\s*-\s*更新\s*[：:]\s*(.+?)\s*$')
        if (-not $um.Success) {
            Add-Warn "$AgentDir/$StatusDir/current.md 缺「- 更新：YYYY-MM-DD HH:mm」行，无法判断入口是否过期"
        } else {
            $rawDate = ($um.Groups[1].Value -replace '[（(].*$', '').Trim()
            $dt = [datetime]::MinValue
            $ok = [datetime]::TryParseExact($rawDate, 'yyyy-MM-dd HH:mm', [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$dt)
            if (-not $ok) {
                Add-Warn "$AgentDir/$StatusDir/current.md 更新日期无法解析：$rawDate（应为 YYYY-MM-DD HH:mm）"
            } else {
                $age = [int][math]::Floor(((Get-Date) - $dt).TotalDays)
                if ($age -gt $MaxCurrentAgeDays) { Add-Warn "$AgentDir/$StatusDir/current.md 上次更新 $rawDate，已 $age 天（> $MaxCurrentAgeDays），确认任务是否仍在进行" }
            }
        }
    }

    $indexFile = Join-Path $statusPath 'index.md'
    if (Test-Path -LiteralPath $indexFile) {
        $indexLines = @(Get-Content -Encoding UTF8 -LiteralPath $indexFile)
        $indexText = $indexLines -join "`n"
        if ($indexText -notmatch 'append-only') { Add-Warn "$AgentDir/$StatusDir/index.md 未声明 append-only" }
        $indexStatus = @{}
        foreach ($l in $indexLines) {
            if ($l -notmatch '^\s*\|') { continue }
            $cells = @($l.Split('|') | ForEach-Object { $_.Trim() })
            if ($cells.Count -lt 6) { continue }
            $st = $cells[3]
            if ($cells[5] -match '\(([^)#]+\.md)\)') {
                $name = $Matches[1]
                if ($st -match '^(planned|running|blocked|done)$') { $indexStatus[$name] = $st }
            }
        }
        foreach ($rec in $statueRecords) {
            if ($indexText -notmatch [regex]::Escape($rec.Name)) {
                Add-Warn "$AgentDir/$StatusDir/index.md 未收录任务记录：$($rec.Name)"
                continue
            }
            $t = Get-Content -Encoding UTF8 -LiteralPath $rec.FullName -Raw
            $rs = [regex]::Match($t, '(?m)^-\s*状态[：:]\s*([A-Za-z]+)')
            if ($rs.Success -and $indexStatus.ContainsKey($rec.Name)) {
                $recordStatus = $rs.Groups[1].Value
                if ($recordStatus -ne $indexStatus[$rec.Name]) {
                    Add-Warn "状态不一致 $($rec.Name)：记录=$recordStatus，index.md 最新行=$($indexStatus[$rec.Name])"
                }
            }
        }
    }
}

# ---------- 3. knowledge ----------
$kdir = Join-Path $agentDir 'knowledge'
if (-not (Test-Path -LiteralPath $kdir)) {
    Add-Error "$AgentDir/knowledge/ 不存在"
} else {
    $index = Join-Path $kdir '00-索引.md'
    if (-not (Test-Path -LiteralPath $index)) { Add-Error "$AgentDir/knowledge/00-索引.md 不存在" }
    else {
        $idxText = Get-Content -LiteralPath $index -Raw -Encoding UTF8
        foreach ($f in (Get-ChildItem -LiteralPath $kdir -Filter '*.md' -File)) {
            if ($f.Name -eq '00-索引.md') { continue }
            if ($idxText -notmatch [regex]::Escape($f.Name)) { Add-Warn "knowledge/$($f.Name) 未被 00-索引.md 引用" }
        }
        $inBookList = $false
        $seenBooks = @{}
        foreach ($line in ($idxText -split "`r?`n")) {
            if ($line -match '^##\s+') { $inBookList = ($line -match '^##\s+二、册清单') ; continue }
            if (-not $inBookList) { continue }
            $bm = [regex]::Match($line, '^\|\s*\[[^\]]+\]\(([^)]+\.md)\)\s*\|')
            if ($bm.Success) {
                $book = $bm.Groups[1].Value
                if ($seenBooks.ContainsKey($book)) { Add-Warn "knowledge/00-索引.md 册清单里 $book 重复出现（同一册只留一行）" }
                $seenBooks[$book] = $true
            }
        }
    }
    foreach ($f in (Get-ChildItem -LiteralPath $kdir -Filter '*.md' -File)) {
        $kb = [math]::Round($f.Length / 1KB, 1)
        if ($f.Name -match '^(08|09)-') {
            if ($kb -gt $MaxChangelogKB) { Add-Warn "knowledge/$($f.Name) 体量 $kb KB，超过变更日志 $MaxChangelogKB KB 预算（再按月拆周或压摘要）" }
            $overlong = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8 | Where-Object { $_.Length -gt $MaxChangelogLineChars }).Count
            if ($overlong -gt 0) { Add-Warn "knowledge/$($f.Name) 有 $overlong 条超过 $MaxChangelogLineChars 字符（只留一行摘要，细节去 commit 日志）" }
            continue
        }
        if ($kb -gt $MaxKnowledgeKB) { Add-Warn "knowledge/$($f.Name) 体量 $kb KB，超过 $MaxKnowledgeKB KB 预算" }
        if ($f.Name -ne '00-索引.md') {
            $raw = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
            $dm = [regex]::Match($raw, '最后核对[：:]\s*(\d{4}-\d{2}-\d{2})')
            if (-not $dm.Success) { Add-Warn "knowledge/$($f.Name) 缺「> 最后核对：YYYY-MM-DD」" }
            elseif ($gitTop -and $gitExe) {
                # 新鲜度：这册最后一次提交的日期不能晚于「最后核对」；有未提交修改时必须是今天
                $full = $f.FullName.Replace('\', '/')
                $gt = $gitTop.Replace('\', '/')
                if ($full.StartsWith($gt, [System.StringComparison]::OrdinalIgnoreCase)) {
                    $relTop = $full.Substring($gt.Length).TrimStart('/')
                    # 用 --follow 跟进目录重命名；--diff-filter=M 排除纯改名提交，只有正文被改过才要求更新「最后核对」
                    $cd = ([string]::Join('', @(GitAt $gitTop @('log', '-1', '--format=%cs', '--follow', '--diff-filter=M', '--', $relTop)))).Trim()
                    if ($cd -and $cd -gt $dm.Groups[1].Value) {
                        Add-Error "knowledge/$($f.Name) 最后核对($($dm.Groups[1].Value)) 早于该册最后一次提交($cd)——改过这册就要把日期改成当天（顺带复核内容）"
                    }
                    $dirty = @(GitAt $gitTop @('status', '--porcelain', '--', $relTop)) | Where-Object { $_ -and $_.Trim() }
                    if ($dirty.Count -gt 0 -and $dm.Groups[1].Value -ne $today) {
                        Add-Warn "knowledge/$($f.Name) 有未提交修改，但最后核对($($dm.Groups[1].Value)) 不是今天($today)"
                    }
                }
            }
        }
    }
}

# ---------- 4. skills / experience ----------
$sdir = Join-Path $agentDir 'skills'
if (-not (Test-Path -LiteralPath $sdir)) {
    Add-Error "$AgentDir/skills/ 不存在"
} else {
    if (-not (Test-Path -LiteralPath (Join-Path $sdir 'skills.md'))) { Add-Warn "$AgentDir/skills/skills.md（SOP 总纲）不存在" }
    foreach ($d in (Get-ChildItem -LiteralPath $sdir -Directory -ErrorAction SilentlyContinue)) {
        if (-not (Test-Path -LiteralPath (Join-Path $d.FullName 'SKILL.md'))) { Add-Warn "skills/$($d.Name)/ 缺 SKILL.md" }
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $agentDir 'experience\experience.md'))) {
    Add-Warn "$AgentDir/experience/experience.md 不存在"
}

# ---------- 5. AGENTS 预算、占位符、临时文件 ----------
$agentsLines = @(Get-Content -LiteralPath $agentsFile -Encoding UTF8).Count
if ($agentsLines -gt $MaxAgentsLines) { Add-Error "AGENTS.md 有 $agentsLines 行，超过 $MaxAgentsLines 行预算" }
else { $notes.Add("AGENTS.md $agentsLines 行（预算 $MaxAgentsLines）") }
$agentsKB = [math]::Round((Get-Item -LiteralPath $agentsFile).Length / 1024.0, 2)
if ($agentsKB -gt $MaxAgentsKB) { Add-Warn "AGENTS.md 体量 ${agentsKB}KB > ${MaxAgentsKB}KB" }

foreach ($file in $docs) {
    $text = Get-Content -LiteralPath $file -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    $ph = [regex]::Matches($text, '\{\{[A-Z0-9_]+\}\}') | ForEach-Object { $_.Value } | Sort-Object -Unique
    if ($ph) { Add-Error "遗留占位符 $(Get-RelPath $file)：$($ph -join ', ')" }
}

if (Test-Path -LiteralPath $agentDir) {
    Get-ChildItem -LiteralPath $agentDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in @('.log', '.tmp', '.bak') } | ForEach-Object {
        Add-Warn "临时文件不应长期留在 $AgentDir：$(Get-RelPath $_.FullName)"
    }
}

# ---------- 6. tests：新测试文件必须进 run-all.js 的 SUITES ----------
$testsDir = Join-Path $RepoRoot 'tests'
$runAll = Join-Path $testsDir 'run-all.js'
if (Test-Path -LiteralPath $runAll) {
    $runAllText = Get-Content -LiteralPath $runAll -Raw -Encoding UTF8
    foreach ($tf in (Get-ChildItem -LiteralPath $testsDir -Filter '*.test.js' -File)) {
        if ($runAllText -notmatch [regex]::Escape($tf.Name)) {
            Add-Error "tests/$($tf.Name) 未列入 tests/run-all.js 的 SUITES（没被跑到的测试等于不存在）"
        }
    }
    foreach ($m in [regex]::Matches($runAllText, 'SUITES\s*=\s*\[([\s\S]*?)\]')) {
        foreach ($sm in [regex]::Matches($m.Groups[1].Value, '["'']([^"'']+\.(?:test\.js|mjs))["'']')) {
            $suite = $sm.Groups[1].Value
            if (-not (Test-Path -LiteralPath (Join-Path $testsDir $suite))) {
                Add-Error "tests/run-all.js 的 SUITES 里列了不存在的套件：$suite"
            }
        }
    }
} else {
    Add-Warn '未找到 tests/run-all.js'
}

# ---------- 7. 临时调试标记 [DEBUG- 残留 ----------
$debugFiles = New-Object System.Collections.Generic.List[string]
foreach ($sub in @('js', 'tests', 'db', 'tools', 'mcp')) {
    $p = Join-Path $RepoRoot $sub
    if (Test-Path -LiteralPath $p) {
        # 用扩展名过滤，别用 -Include（PS 5.1 配 -LiteralPath 会失效）
        Get-ChildItem -LiteralPath $p -Recurse -File -ErrorAction SilentlyContinue |
            Where-Object { ($_.Extension -in '.js', '.mjs') -and ($_.FullName -notmatch '\\(node_modules|lib)\\') } |
            ForEach-Object { $debugFiles.Add($_.FullName) }
    }
}
foreach ($f in @('server.js', 'server-sync.js', 'sw.js')) {
    $p = Join-Path $RepoRoot $f
    if (Test-Path -LiteralPath $p) { $debugFiles.Add($p) }
}
foreach ($f in $debugFiles) {
    $hits = @(Select-String -LiteralPath $f -Pattern '[DEBUG-' -SimpleMatch -ErrorAction SilentlyContinue)
    if ($hits.Count -gt 0) {
        Add-Error "临时调试标记 [DEBUG- 残留：$(Get-RelPath $f):$($hits[0].LineNumber)"
    }
}

# ---------- 8. 子目录里的 .git 空壳 ----------
if (Test-Path -LiteralPath (Join-Path $RepoRoot '.git')) {
    Add-Error 'life-system/.git 存在——仓库根在上一级，子目录里的 .git（即使是空壳）会干扰 git 归属，删掉它'
}

# ---------- 输出 ----------
Write-Output "life-system agent-lint ：$RepoRoot"
foreach ($n in $notes) { Write-Output "NOTE  $n" }
foreach ($w in $warnings) { Write-Output "WARN  $w" }
foreach ($e in $errors) { Write-Output "ERROR $e" }
Write-Output "汇总：error=$($errors.Count) warn=$($warnings.Count)"

if ($errors.Count -gt 0) { exit 1 }
if ($Strict -and $warnings.Count -gt 0) { exit 1 }
exit 0

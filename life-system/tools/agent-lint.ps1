<#
.SYNOPSIS
    life-system 文档体检（只读，不修改任何文件）。

.DESCRIPTION
    对 AGENTS.md 与 .Agent 做结构一致性检查，把「文档写了什么」和「磁盘上实际有什么」对上：
    - 断链：AGENTS.md / README.md / .Agent 下 markdown 的相对链接能否解析
    - status：在办表里的 track 是否都有 STATUS.md，STATUS.md 是否有「上次更新」「下一步」、是否有孤儿 track 目录、体量是否超预算
    - knowledge：00-索引.md 存在、册清单无重复行；每册有「最后核对」；单册 ≤MaxKnowledgeKB；变更日志 ≤MaxChangelogKB 且单行 ≤MaxChangelogLineChars
    - skills：每个 skills/<name>/ 下是否有 SKILL.md
    - 遗留占位符 {{...}}、.Agent 下的临时日志、AGENTS.md 行数预算与 .Agent/status 体量预算

    退出码：0 无 error；1 有 error（-Strict 时警告也算）；2 参数或路径错误。

.EXAMPLE
    pwsh -File tools/agent-lint.ps1
    pwsh -File tools/agent-lint.ps1 -Strict
#>
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [int]$MaxAgentsLines = 120,
    [int]$MaxKnowledgeKB = 30,
    [int]$MaxStatusKB = 28,
    [int]$MaxChangelogKB = 40,
    [int]$MaxChangelogLineChars = 600,
    [switch]$Strict
)

$ErrorActionPreference = 'Stop'
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
$agentsFile = Join-Path $RepoRoot 'AGENTS.md'
if (-not (Test-Path -LiteralPath $agentsFile)) { Write-Output "ERROR 未找到 AGENTS.md：$agentsFile"; exit 2 }

$errors = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
$notes = New-Object System.Collections.Generic.List[string]
function Add-Error([string]$m) { $errors.Add($m) }
function Add-Warn([string]$m) { $warnings.Add($m) }
function Rel([string]$full) { [System.IO.Path]::GetRelativePath($RepoRoot, $full).Replace('\', '/') }

# ---------- 收集文档 ----------
$docs = New-Object System.Collections.Generic.List[string]
$docs.Add($agentsFile)
foreach ($extra in @('README.md', 'CONTRIBUTING.md')) {
    $p = Join-Path $RepoRoot $extra
    if (Test-Path -LiteralPath $p) { $docs.Add($p) }
}
$agentDir = Join-Path $RepoRoot '.Agent'
if (Test-Path -LiteralPath $agentDir) {
    Get-ChildItem -LiteralPath $agentDir -Recurse -Filter '*.md' -File | ForEach-Object { $docs.Add($_.FullName) }
} else {
    Add-Error '未找到 .Agent 目录'
}

# ---------- 1. 断链 ----------
foreach ($file in $docs) {
    $dir = Split-Path -Parent $file
    $rel = Rel $file
    $text = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    # 跳过 fenced code block 与行内代码里的链接样例（文档常演示 [x](path) 写法），避免把示例当真实断链误报
    $scan = [regex]::Replace($text, '(?s)```.*?```', '')
    $scan = [regex]::Replace($scan, '(?s)~~~.*?~~~', '')
    $scan = [regex]::Replace($scan, '`[^`]*`', '')
    foreach ($m in [regex]::Matches($scan, '\[[^\]]*\]\(([^)\s]+)\)')) {
        $target = $m.Groups[1].Value
        if ($target -match '^(https?:|mailto:|#)') { continue }
        if ($target.Contains('{{')) { continue }
        $target = $target.Split('#')[0]
        if (-not $target) { continue }
        $resolved = Join-Path $dir ($target -replace '/', '\')
        if (-not (Test-Path -LiteralPath $resolved)) { Add-Error "断链 $rel -> $target" }
    }
}

# ---------- 2. status ----------
$statusReadme = Join-Path $agentDir 'status\README.md'
if (-not (Test-Path -LiteralPath $statusReadme)) {
    Add-Error '.Agent/status/README.md 不存在'
} else {
    $text = Get-Content -LiteralPath $statusReadme -Raw
    $inTodo = $false
    $tracks = @()
    $trackDates = @{}
    foreach ($line in ($text -split "`r?`n")) {
        if ($line -match '^##\s+在办') { $inTodo = $true; continue }
        if ($line -match '^##\s+') { $inTodo = $false }
        if (-not $inTodo) { continue }
        $m = [regex]::Match($line, '^\|\s*`([a-z0-9_-]+)`\s*\|')
        if ($m.Success) {
            $tracks += $m.Groups[1].Value
            # 日期在最后一列；末列可能带尾注（如「2026-12-21 待验收」），按 | 切分取最后一个非空单元格再抽日期，
            # 不能锚定「日期后直接 | 行尾」，否则尾注会让该 track 日期静默丢失、一致性检查被跳过。
            $cells = @($line -split '\|' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
            $lastCell = if ($cells.Count -gt 0) { $cells[-1] } else { '' }
            $d = [regex]::Match($lastCell, '(\d{4}-\d{2}-\d{2})')
            if ($d.Success) { $trackDates[$m.Groups[1].Value] = $d.Groups[1].Value }
        }
    }
    if ($tracks.Count -eq 0) { Add-Warn '在办表里没有解析到任何 track 行' }
    foreach ($t in $tracks) {
        $file = Join-Path $agentDir "status\$t\STATUS.md"
        if (-not (Test-Path -LiteralPath $file)) { Add-Error "在办 track '$t' 缺少 status/$t/STATUS.md"; continue }
        $st = Get-Content -LiteralPath $file -Raw
        if ($st.Length -eq 0) { Add-Error "status/$t/STATUS.md 为空" }
        if ($st -notmatch '上次更新') { Add-Warn "status/$t/STATUS.md 缺「上次更新」" }
        if ($st -notmatch '##\s*下一步') { Add-Warn "status/$t/STATUS.md 缺「## 下一步」" }
        $sd = [regex]::Match($st, '上次更新[：:]\s*(\d{4}-\d{2}-\d{2})')
        if ($sd.Success -and $trackDates.ContainsKey($t) -and $sd.Groups[1].Value -ne $trackDates[$t]) {
            Add-Warn "在办表最近更新（$($trackDates[$t])）与 status/$t/STATUS.md 上次更新（$($sd.Groups[1].Value)）不一致"
        }
    }
    $dirs = Get-ChildItem -LiteralPath (Join-Path $agentDir 'status') -Directory -ErrorAction SilentlyContinue
    foreach ($d in $dirs) {
        if ($tracks -notcontains $d.Name) { Add-Warn "status/$($d.Name)/ 目录未出现在在办表（孤儿 track 或表未更新）" }
    }
    # 每次开场都要读 status/：只允许放“当前快照”，体量超了就是又写成日记了
    $statusFiles = @($statusReadme)
    if (Test-Path -LiteralPath (Join-Path $agentDir 'status')) {
        $statusFiles += @(Get-ChildItem -LiteralPath (Join-Path $agentDir 'status') -Recurse -Filter 'STATUS.md' -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    }
    foreach ($sf in $statusFiles) {
        $kb = [math]::Round((Get-Item -LiteralPath $sf).Length / 1KB, 1)
        if ($kb -gt $MaxStatusKB) { Add-Warn "status 文件 $(Rel $sf) 体量 $kb KB，超过 $MaxStatusKB KB（只留当前快照，历史去 git log）" }
    }
}

# ---------- 3. knowledge ----------
$kdir = Join-Path $agentDir 'knowledge'
if (-not (Test-Path -LiteralPath $kdir)) {
    Add-Error '.Agent/knowledge/ 不存在'
} else {
    $index = Join-Path $kdir '00-索引.md'
    if (-not (Test-Path -LiteralPath $index)) { Add-Error '.Agent/knowledge/00-索引.md 不存在' }
    else {
        $idxText = Get-Content -LiteralPath $index -Raw
        foreach ($f in (Get-ChildItem -LiteralPath $kdir -Filter '*.md' -File)) {
            if ($f.Name -eq '00-索引.md') { continue }
            if ($idxText -notmatch [regex]::Escape($f.Name)) { Add-Warn "knowledge/$($f.Name) 未被 00-索引.md 引用" }
        }
        # 「二、册清单」表里同一册只允许出现一行（重复行说明索引没维护干净）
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
            # 变更日志：单月册预算 + 必须一行摘要，防止再贴几千字长文
            if ($kb -gt $MaxChangelogKB) { Add-Warn "knowledge/$($f.Name) 体量 $kb KB，超过变更日志 $MaxChangelogKB KB 预算（再按月拆周或压摘要）" }
            $overlong = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8 | Where-Object { $_.Length -gt $MaxChangelogLineChars }).Count
            if ($overlong -gt 0) { Add-Warn "knowledge/$($f.Name) 有 $overlong 条超过 $MaxChangelogLineChars 字符（只留一行摘要，细节去 commit 日志）" }
            continue
        }
        if ($kb -gt $MaxKnowledgeKB) { Add-Warn "knowledge/$($f.Name) 体量 $kb KB，超过 $MaxKnowledgeKB KB 预算" }
        if ($f.Name -ne '00-索引.md') {
            $raw = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8
            if ($raw -notmatch '最后核对[：:]\s*\d{4}-\d{2}-\d{2}') { Add-Warn "knowledge/$($f.Name) 缺「> 最后核对：YYYY-MM-DD」" }
        }
    }
}

# ---------- 4. skills ----------
$sdir = Join-Path $agentDir 'skills'
if (-not (Test-Path -LiteralPath $sdir)) {
    Add-Error '.Agent/skills/ 不存在'
} else {
    if (-not (Test-Path -LiteralPath (Join-Path $sdir 'skills.md'))) { Add-Warn '.Agent/skills/skills.md（SOP 总纲）不存在' }
    foreach ($d in (Get-ChildItem -LiteralPath $sdir -Directory -ErrorAction SilentlyContinue)) {
        if (-not (Test-Path -LiteralPath (Join-Path $d.FullName 'SKILL.md'))) { Add-Warn "skills/$($d.Name)/ 缺 SKILL.md" }
    }
}

# ---------- 5. 体量、占位符、临时文件 ----------
$agentsLines = (Get-Content -LiteralPath $agentsFile).Count
if ($agentsLines -gt $MaxAgentsLines) { Add-Error "AGENTS.md 有 $agentsLines 行，超过 $MaxAgentsLines 行预算" }
else { $notes.Add("AGENTS.md $agentsLines 行（预算 $MaxAgentsLines）") }

foreach ($file in $docs) {
    $text = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
    if (-not $text) { continue }
    $ph = [regex]::Matches($text, '\{\{[A-Z0-9_]+\}\}') | ForEach-Object { $_.Value } | Sort-Object -Unique
    if ($ph) { Add-Error "遗留占位符 $(Rel $file)：$($ph -join ', ')" }
}

if (Test-Path -LiteralPath $agentDir) {
    Get-ChildItem -LiteralPath $agentDir -Recurse -File -Include '*.log', '*.tmp', '*.bak' -ErrorAction SilentlyContinue | ForEach-Object {
        Add-Warn "临时文件不应长期留在 .Agent：$(Rel $_.FullName)"
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $agentDir 'experience\experience.md'))) {
    Add-Warn '.Agent/experience/experience.md 不存在'
}

# ---------- 输出 ----------
$tag = 'life-system agent-lint'
Write-Output "$tag ：$RepoRoot"
foreach ($n in $notes) { Write-Output "NOTE  $n" }
foreach ($w in $warnings) { Write-Output "WARN  $w" }
foreach ($e in $errors) { Write-Output "ERROR $e" }
Write-Output "汇总：error=$($errors.Count) warn=$($warnings.Count)"

if ($errors.Count -gt 0) { exit 1 }
if ($Strict -and $warnings.Count -gt 0) { exit 1 }
exit 0
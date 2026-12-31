<#
.SYNOPSIS
    只读自检 LifeOS Agent 脚手架安装状态：hooks 与模板一致、merge.ff=false、skills frontmatter、索引完整。

.DESCRIPTION
    检查项：
      1. hooks/{pre-commit,commit-msg,pre-push} 与 git 公共 hooks 目录（.git/hooks，兼容 worktree）文件 SHA256 一致；
         仓库本地 merge.ff=false（普通 git merge 默认生成合并提交，不快进）。
      2. .agent/skills/*/SKILL.md 以 frontmatter 开始，且同时有 name、description；name 与目录名一致。
      3. .agent 四块（knowledge / skills / experience / statues）存在，knowledge/00-索引.md 覆盖所有册，
         experience/experience.md 存在，statues/index.md 收录所有日期任务记录。
    不修改任何文件。退出码：0 无 error（warn 不阻断）；1 有 error；2 参数/环境错误。
#>
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$AgentDir = '.agent'
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path

$script:nErr = 0
$script:nWarn = 0
$script:nOk = 0
function Add-Ok([string]$m) { Write-Output "OK    $m"; $script:nOk++ }
function Add-Warn([string]$m) { Write-Output "WARN  $m"; $script:nWarn++ }
function Add-Err([string]$m) { Write-Output "ERROR $m"; $script:nErr++ }

Write-Output "doctor：$RepoRoot"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Add-Err '未找到 git，无法检查 hooks 公共目录'
    Write-Output "汇总：error=$($script:nErr) warn=$($script:nWarn) ok=$($script:nOk)"
    exit 2
}

$gitTop = (& git -C $RepoRoot rev-parse --show-toplevel 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitTop) {
    Add-Err '无法定位 git 仓库根（是否在 git 仓库内？）'
    Write-Output "汇总：error=$($script:nErr) warn=$($script:nWarn) ok=$($script:nOk)"
    exit 2
}

# ---------- 1. hooks 安装一致性 ----------
$commonRaw = (& git -C $gitTop rev-parse --git-common-dir 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $commonRaw) {
    Add-Err '无法定位 git-common-dir（是否在 git 仓库内？）'
} else {
    if (-not [System.IO.Path]::IsPathRooted($commonRaw)) { $commonRaw = Join-Path $gitTop $commonRaw }
    $common = (Resolve-Path -LiteralPath $commonRaw).Path
    $gitHooks = Join-Path $common 'hooks'
    $templateDir = Join-Path $RepoRoot 'hooks'
    $hooksPath = (& git -C $gitTop config --get core.hooksPath 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $hooksPath) {
        Add-Warn "core.hooksPath=$hooksPath 已设置，git 不会使用 $gitHooks；请执行 git config --unset core.hooksPath 改回公共 hooks 目录"
    }
    foreach ($n in @('pre-commit', 'commit-msg', 'pre-push')) {
        $src = Join-Path $templateDir $n
        $dst = Join-Path $gitHooks $n
        if (-not (Test-Path -LiteralPath $src)) { Add-Err "缺少模板 hooks/$n"; continue }
        if (-not (Test-Path -LiteralPath $dst)) { Add-Err "hook 未安装：$n（运行 tools/install-hooks.ps1）"; continue }
        $h1 = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash
        $h2 = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
        if ($h1 -ne $h2) { Add-Err "hook 与模板不一致：$n（运行 tools/install-hooks.ps1 重装）" }
        else { Add-Ok "hook $n 与模板一致" }
    }
}

# ---------- 1b. 合并默认产生合并提交（禁止快进） ----------
$mergeFf = (& git -C $gitTop config --get merge.ff 2>$null | Out-String).Trim()
if ($LASTEXITCODE -eq 0 -and $mergeFf -eq 'false') {
    Add-Ok 'merge.ff=false（git merge 默认生成合并提交，不快进）'
} else {
    Add-Warn "merge.ff 未设为 false（当前：$mergeFf）；普通 git merge 可能快进，运行 tools/install-hooks.ps1 或 git config merge.ff false"
}

# ---------- 2. .agent 结构 ----------
$agentRoot = Join-Path $RepoRoot $AgentDir
if (-not (Test-Path -LiteralPath $agentRoot)) {
    Add-Err "缺少 $AgentDir 目录"
    Write-Output "汇总：error=$($script:nErr) warn=$($script:nWarn) ok=$($script:nOk)"
    exit 1
}
foreach ($d in @('knowledge', 'skills', 'experience', 'statues')) {
    if (Test-Path -LiteralPath (Join-Path $agentRoot $d)) { Add-Ok "$AgentDir/$d 存在" }
    else { Add-Err "缺少目录：$AgentDir/$d" }
}
if (Test-Path -LiteralPath (Join-Path $agentRoot 'status')) {
    Add-Err "$AgentDir/status 旧目录仍存在，状态已迁到 $AgentDir/statues"
}

# ---------- 3. skills frontmatter ----------
$skillsDir = Join-Path $agentRoot 'skills'
$skillDirs = @()
if (Test-Path -LiteralPath $skillsDir) {
    $skillDirs = @(Get-ChildItem -LiteralPath $skillsDir -Directory | Sort-Object Name)
}
foreach ($d in $skillDirs) {
    $md = Join-Path $d.FullName 'SKILL.md'
    if (-not (Test-Path -LiteralPath $md)) { Add-Err "技能缺 SKILL.md：$($d.Name)"; continue }
    $lines = @(Get-Content -LiteralPath $md -Encoding UTF8)
    if ($lines.Count -lt 3 -or $lines[0].Trim() -ne '---') {
        Add-Err "SKILL.md 缺 frontmatter 开头 ---：$($d.Name)"; continue
    }
    $end = -1
    for ($i = 1; $i -lt $lines.Count; $i++) {
        if ($lines[$i].Trim() -eq '---') { $end = $i; break }
    }
    if ($end -lt 1) { Add-Err "SKILL.md frontmatter 未闭合：$($d.Name)"; continue }
    $fm = ($lines[1..($end - 1)] -join "`n")
    $nm = [regex]::Match($fm, '(?m)^name:\s*(.+?)\s*$')
    $dm = [regex]::Match($fm, '(?m)^description:\s*(.+?)\s*$')
    if (-not $nm.Success -or -not $dm.Success) {
        Add-Err "SKILL.md frontmatter 缺 name/description：$($d.Name)"; continue
    }
    $name = $nm.Groups[1].Value.Trim()
    $name = $name.Trim([char]34, [char]39)
    if (-not $name) { Add-Err "SKILL.md frontmatter name 为空：$($d.Name)"; continue }
    if ($name -ne $d.Name) { Add-Err "SKILL.md name=$name 与目录名 $($d.Name) 不一致"; continue }
    Add-Ok "skill $name frontmatter 有效"
}

# ---------- 4. knowledge 索引完整性 ----------
$knowledgeDir = Join-Path $agentRoot 'knowledge'
$knowledgeIndex = Join-Path $knowledgeDir '00-索引.md'
if (-not (Test-Path -LiteralPath $knowledgeIndex)) {
    Add-Err "缺少 $AgentDir/knowledge/00-索引.md"
} else {
    $kText = Get-Content -LiteralPath $knowledgeIndex -Encoding UTF8 -Raw
    $modules = @(Get-ChildItem -LiteralPath $knowledgeDir -Filter '*.md' -File | Where-Object { $_.Name -ne '00-索引.md' } | Sort-Object Name)
    foreach ($f in $modules) {
        if ($kText -notmatch [regex]::Escape($f.Name)) { Add-Err "knowledge/00-索引.md 未收录：$($f.Name)" }
    }
    Add-Ok "knowledge 索引检查完成（其余册 $($modules.Count) 个）"
}

# ---------- 5. experience ----------
$expFile = Join-Path $agentRoot 'experience\experience.md'
if (Test-Path -LiteralPath $expFile) { Add-Ok "$AgentDir/experience/experience.md 存在" }
else { Add-Err "缺少 $AgentDir/experience/experience.md" }

# ---------- 6. statues 索引收录 ----------
$statuesDir = Join-Path $agentRoot 'statues'
$indexFile = Join-Path $statuesDir 'index.md'
if (Test-Path -LiteralPath $statuesDir) {
    foreach ($f in @('README.md', 'current.md', 'index.md')) {
        if (-not (Test-Path -LiteralPath (Join-Path $statuesDir $f))) { Add-Err "缺少 $AgentDir/statues/$f" }
    }
    $records = @(Get-ChildItem -LiteralPath $statuesDir -Filter '*.md' -File | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}-' } | Sort-Object Name)
    if (Test-Path -LiteralPath $indexFile) {
        $iText = Get-Content -LiteralPath $indexFile -Encoding UTF8 -Raw
        foreach ($r in $records) {
            if ($iText -notmatch [regex]::Escape($r.Name)) { Add-Err "statues/index.md 未收录任务记录：$($r.Name)" }
        }
        Add-Ok "statues 索引检查完成（记录 $($records.Count) 条）"
    } elseif ($records.Count -gt 0) {
        Add-Err "statues 有 $($records.Count) 条任务记录但缺 index.md"
    }
}

Write-Output "汇总：error=$($script:nErr) warn=$($script:nWarn) ok=$($script:nOk)"
if ($script:nErr -gt 0) { exit 1 }
exit 0

<#
.SYNOPSIS
    life-system 提交前自检（只读，不改任何东西）。

.DESCRIPTION
    把 AGENTS.md §7 / SOP-6 的硬规则变成可执行检查，agent 每次 commit 前跑一遍：
    - 当前分支不能在 main
    - 暂存区不能有日志、截图、私有区、数据库、node_modules 等黑名单路径
    - commit 消息符合 `<type>(<scope>): <subject>`，且不是 update / wip / 修改代码 这类废话
    - 分支是否落后 origin/dev（提醒先 merge dev 再提交）
    - 是否有该删没删的任务分支（提示清理）

    退出码：0 可以提交；1 有 error，先修再提交；2 参数或路径错误。

.EXAMPLE
    pwsh -File tools/git-guard.ps1
    pwsh -File tools/git-guard.ps1 -Message "feat(wealth): 评分台账增加档位列"
    pwsh -File tools/git-guard.ps1 -MessageFile .git/COMMIT_EDITMSG
#>
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$Message,
    [string]$MessageFile,
    [string]$BaseBranch = 'dev'
)

$ErrorActionPreference = 'Stop'
# 让 Windows PowerShell 5.1 与 pwsh 7 输出一致（hook 里可能只有 5.1）
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }

# 用绝对路径调 git.exe，避免 profile 里的同名别名/函数把调用绕成递归
$gitExe = Get-Command -Name git -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty Source
if (-not $gitExe) {
    foreach ($cand in @('E:\Git\cmd\git.exe', 'C:\Program Files\Git\cmd\git.exe')) {
        if (Test-Path -LiteralPath $cand) { $gitExe = $cand; break }
    }
}
if (-not $gitExe) { Write-Output 'ERROR 找不到 git.exe，请把 git 加进 PATH'; exit 2 }

function Git([string[]]$GitArgs) {
    return (& $gitExe -C $RepoRoot @GitArgs 2>$null)
}

$top = Git @('rev-parse', '--show-toplevel')
if (-not $top) { Write-Output "ERROR 当前目录不在 git 仓库内：$RepoRoot"; exit 2 }
$top = $top.Trim()

$errors = New-Object System.Collections.Generic.List[string]
$warns = New-Object System.Collections.Generic.List[string]
$notes = New-Object System.Collections.Generic.List[string]
function Add-Err([string]$m) { $errors.Add($m) }
function Add-Warn([string]$m) { $warns.Add($m) }

# ---------- 1. 分支 ----------
$branch = Git @('rev-parse', '--abbrev-ref', 'HEAD')
if ($branch) { $branch = $branch.Trim() }
if ($branch -eq 'HEAD') {
    Add-Err '处于 detached HEAD，先 git switch -c <branch> 再提交'
} elseif ($branch -eq 'main') {
    Add-Err '当前在 main 上：main 零直提，改动请走 dev 或 hotfix 分支'
} elseif ($branch -ne 'dev' -and $branch -notmatch '^(feat|fix|refactor|docs|chore|test|perf|hotfix)/') {
    Add-Warn "分支名 '$branch' 不符合 feat/ fix/ refactor/ docs/ chore/ test/ perf/ hotfix/ 约定"
} else {
    $notes.Add("分支：$branch")
}

# ---------- 1b. 提交身份（仓库要开源，别用工作邮箱） ----------
$email = ([string]::Join('', @(Git @('config', 'user.email')))).Trim()
if ($email -ne 'Coooos@users.noreply.github.com') {
    Add-Err "提交邮箱是 '$email'，必须是 Coooos@users.noreply.github.com（git config user.email 改回来）"
} else {
    $notes.Add('提交身份：' + $email)
}
$uname = ([string]::Join('', @(Git @('config', 'user.name')))).Trim()
if ($uname -ne 'Coooos') { Add-Warn "提交用户名是 '$uname'，约定为 Coooos" }

# ---------- 2. 暂存区黑名单 ----------
$blacklist = 'node_modules/|_private/|\.shots/|db/[^/]+\.db|db-wal|db-shm|\.(log|log\.err|bak|tmp)$|^_shot_|^qa-.*\.png$'
$staged = Git @('diff', '--cached', '--name-only')
$stagedList = @()
if ($staged) { $stagedList = @($staged | Where-Object { $_ -and $_.Trim() }) }
foreach ($f in $stagedList) {
    $p = $f.Trim()
    if ($p -match $blacklist) { Add-Err "暂存区含不该提交的文件：$p" }
}
if ($stagedList.Count -eq 0) { Add-Warn '暂存区是空的，这次会是空提交（先 git add 点名文件）' }
else { $notes.Add("暂存：$($stagedList.Count) 个文件") }

# ---------- 3. commit 消息 ----------
if (-not $Message -and $MessageFile) {
    # git hook 传入的 $1 可能是绝对路径（linked worktree 下指向主仓库 .git/worktrees/<name>/），
    # 也可能是相对 hook cwd（=toplevel）的路径；Join-Path 遇到绝对子路径会错误拼接，必须先判根。
    if ([System.IO.Path]::IsPathRooted($MessageFile)) {
        $mf = $MessageFile
    } else {
        $mf = Join-Path $top $MessageFile
    }
    if (Test-Path -LiteralPath $mf) { $Message = (Get-Content -LiteralPath $mf -Raw).Trim() }
}
if ($Message) {
    $first = ($Message -split "`r?`n")[0].Trim()
    # 合并 / 回滚 / 压缩提交由 git 自己生成标题，不按业务消息校验
    if ($first -match '^(Merge |merge\(|merge:|Revert |revert:|fixup!|squash!|amend!|#)') {
        $notes.Add("系统生成的消息，跳过格式检查：$first")
    } else {
        $typeOk = '^(feat|fix|refactor|style|docs|chore|test|perf|revert|build)(\([a-z0-9._-]+\))?: \S'
        if ($first -notmatch $typeOk) { Add-Err "消息标题不符合 <type>(<scope>): <摘要>：$first" }
        if ($first -match '^(update|wip|temp|fix bug|修改代码|提交|test)$') { Add-Err "消息太糊，看不出改了什么：$first" }
        if ($first -match '[。.]$') { Add-Warn "标题句尾不要加句号：$first" }
        if ($first.Length -gt 72) { Add-Warn "标题 $($first.Length) 字符，超过 72，建议缩短" }
        if ($first -match ': (修复了|添加了|更新了|Fixed |Added |Updated )') { Add-Warn "subject 用祈使句/一般现在时，别写“修复了 / Fixed”这类过去式：$first" }
    }
} else {
    $notes.Add('未提供消息（-Message / -MessageFile），跳过消息检查')
}

# ---------- 4. 是否落后基础分支 ----------
$remoteBase = "origin/$BaseBranch"
if (Git @('rev-parse', '--verify', '--quiet', $remoteBase)) {
    $behind = Git @('rev-list', '--count', "HEAD..$remoteBase")
    if ($behind) {
        $n = [int]$behind.Trim()
        if ($n -gt 0 -and $branch -ne $BaseBranch) { Add-Warn "分支落后 $remoteBase $n 个提交：先在任务分支 git merge $BaseBranch 再提交" }
    }
} else {
    $notes.Add("未找到 $remoteBase（没 fetch 或没推送过），跳过落后检查")
}

# ---------- 5. 遗留任务分支 ----------
$tmp = Git @('branch', '--list', 'feat/*', 'fix/*', 'refactor/*', 'docs/*', 'chore/*', 'test/*', 'perf/*', 'hotfix/*')
if ($tmp) {
    $names = @($tmp | Where-Object { $_.Trim() } | ForEach-Object { $_.Trim() } | Where-Object { $_ -notmatch ('^[*]?\s*' + [regex]::Escape($branch) + '$') })
    if ($names.Count -gt 0) { $notes.Add("本地还有任务分支：$($names -join '、')（合并后记得删）") }
}

# ---------- 输出 ----------
Write-Output "life-system git-guard ：$top ($branch)"
foreach ($n in $notes) { Write-Output "NOTE  $n" }
foreach ($w in $warns) { Write-Output "WARN  $w" }
foreach ($e in $errors) { Write-Output "ERROR $e" }
Write-Output "汇总：error=$($errors.Count) warn=$($warns.Count)"
if ($errors.Count -gt 0) { exit 1 }
exit 0

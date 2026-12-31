<#
.SYNOPSIS
    把 life-system/hooks/{pre-commit,commit-msg,pre-push} 安装到 git 公共 hooks 目录（.git/hooks，所有 worktree 共享），
    并设置仓库本地 merge.ff=false（git merge 默认生成合并提交，不快进）。

.DESCRIPTION
    复制三个受版本控制的 hook 文件并输出 SHA256；设置仓库本地 merge.ff=false；不修改 core.hooksPath，不改全局 git 配置。
    如果 core.hooksPath 已设置，git 会忽略 .git/hooks，脚本只提示，不擅自覆盖。
    退出码：0 安装成功；2 git 仓库或模板缺失。
#>
[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$SourceDir = 'hooks'
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Output 'ERROR 未找到 git，无法定位 .git/hooks'
    exit 2
}

$gitTop = (& git -C $RepoRoot rev-parse --show-toplevel 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitTop) {
    Write-Output "ERROR 不是 git 工作树：$RepoRoot"
    exit 2
}

$commonRaw = (& git -C $gitTop rev-parse --git-common-dir 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $commonRaw) {
    Write-Output 'ERROR 无法定位 git-common-dir'
    exit 2
}
if (-not [System.IO.Path]::IsPathRooted($commonRaw)) {
    $commonRaw = Join-Path $gitTop $commonRaw
}
$common = (Resolve-Path -LiteralPath $commonRaw).Path
$hooksDir = Join-Path $common 'hooks'
$srcDir = Join-Path $RepoRoot $SourceDir
$names = @('pre-commit', 'commit-msg', 'pre-push')

foreach ($n in $names) {
    $src = Join-Path $srcDir $n
    if (-not (Test-Path -LiteralPath $src)) {
        Write-Output "ERROR 缺少 hook 模板：$SourceDir/$n"
        exit 2
    }
}

if (-not (Test-Path -LiteralPath $hooksDir)) {
    New-Item -ItemType Directory -Path $hooksDir -Force | Out-Null
}

foreach ($n in $names) {
    $src = Join-Path $srcDir $n
    $dst = Join-Path $hooksDir $n
    Copy-Item -LiteralPath $src -Destination $dst -Force
    $hash = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
    Write-Output "OK    已安装 hook $n -> $dst （SHA256 $($hash.Substring(0, 12))…）"
}

$hooksPath = (& git -C $gitTop config --get core.hooksPath 2>$null | Out-String).Trim()
if ($LASTEXITCODE -eq 0 -and $hooksPath) {
    Write-Output "WARN  core.hooksPath 已设置为 $hooksPath，git 不会读取 $hooksDir；请执行 git config --unset core.hooksPath 改回公共 hooks 目录。"
}

& git -C $gitTop config --local merge.ff false
if ($LASTEXITCODE -ne 0) {
    Write-Output 'WARN  未能设置仓库本地 merge.ff=false，请手动执行：git config merge.ff false'
} else {
    Write-Output 'OK    已设置仓库本地 merge.ff=false（git merge 默认生成合并提交，不快进）'
}

Write-Output "完成：3 个 hooks 已安装到公共 git 目录（所有 worktree 共享），merge.ff=false。"
exit 0

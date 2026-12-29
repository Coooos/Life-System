<#
.SYNOPSIS
    检查 8848 上跑的服务进程，是不是改完 server.js / db/schema.js 之后才启动的。

.DESCRIPTION
    读取 GET http://127.0.0.1:<port>/api/health 返回的 startedAt，和
    server.js、db/schema.js 的最后修改时间比较：
      - 服务没在跑：输出 NOTE，退出码 0（没东西可查）
      - 服务启动了但没带 startedAt（旧版本进程）：ERROR，退出码 1
      - startedAt 早于文件最后修改时间：ERROR，退出码 1 → 说明 8848 上跑的是旧进程，先重启
      - 其余：OK，退出码 0

    用法：pwsh -NoProfile -File tools/check-server-fresh.ps1 [-Port 8848]
#>
[CmdletBinding()]
param(
    [int]$Port = 8848,
    [string]$RepoRoot
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }

$watched = @('server.js', 'db\schema.js') | ForEach-Object { Join-Path $RepoRoot $_ } | Where-Object { Test-Path -LiteralPath $_ }
$latest = $null
$latestName = ''
foreach ($f in $watched) {
    $t = (Get-Item -LiteralPath $f).LastWriteTime
    if ($null -eq $latest -or $t -gt $latest) { $latest = $t; $latestName = Split-Path -Leaf $f }
}
if ($null -eq $latest) { Write-Output 'NOTE  未找到 server.js / db/schema.js，跳过检查'; exit 0 }

$body = $null
try {
    $resp = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/api/health" -f $Port) -TimeoutSec 2 -UseBasicParsing
    $body = $resp.Content | ConvertFrom-Json
} catch {
    Write-Output ("NOTE  端口 {0} 上没有服务在跑，跳过进程新鲜度检查" -f $Port)
    exit 0
}
if (-not $body -or $body.app -ne 'life-system-server') {
    Write-Output ("NOTE  端口 {0} 上的服务不是 life-system-server，跳过检查" -f $Port)
    exit 0
}
if ($null -eq $body.PSObject.Properties['startedAt']) {
    Write-Output ("ERROR 端口 {0} 上的服务没返回 startedAt（旧版本进程），先重启服务再验" -f $Port)
    exit 1
}

$started = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$body.startedAt).LocalDateTime
if ($started -lt $latest) {
    $behind = [math]::Round(($latest - $started).TotalSeconds)
    Write-Output ("ERROR 端口 {0} 上跑的是旧进程：启动于 {1:yyyy-MM-dd HH:mm:ss}，{2} 改于 {3:yyyy-MM-dd HH:mm:ss}（晚 {4} 秒）——先重启 8848 再验" -f $Port, $started, $latestName, $latest, $behind)
    exit 1
}
Write-Output ("OK  端口 {0} 上服务启动于 {1:yyyy-MM-dd HH:mm:ss}，晚于最近改动（{2} {3:yyyy-MM-dd HH:mm:ss}），是新进程" -f $Port, $started, $latestName, $latest)
exit 0
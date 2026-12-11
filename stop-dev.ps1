<#
.SYNOPSIS
    停掉守护进程和它拉起来的后端 / 前端服务。

.EXAMPLE
    .\stop-dev.ps1
#>
$ErrorActionPreference = 'SilentlyContinue'

$root = $PSScriptRoot
$pyExe = Join-Path $root 'backend\.venv\Scripts\python.exe'
$supervisor = Join-Path $root 'scripts\dev_supervisor.py'

if (Test-Path $pyExe) {
    & $pyExe $supervisor --stop
} else {
    Write-Host '[i] 找不到后端虚拟环境，跳过守护进程停止'
}

Write-Host ''
Write-Host '[ok] 服务已停止' -ForegroundColor Green

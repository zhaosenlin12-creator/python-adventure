<#
.SYNOPSIS
    编程冒险岛一键启动：服务在跑就直接打开，没跑就先拉起来再打开。

.DESCRIPTION
    前后端交给 scripts/dev_supervisor.py 托管：

    * 守护进程用 pythonw.exe 跑（没有控制台窗口），关掉启动它的黑框
      也不会把服务带走；
    * 服务进程各自 DETACHED_PROCESS，挂了守护进程会自动重新拉起；
    * 已经跑着就跳过启动，直接开浏览器。

.EXAMPLE
    .\launch.ps1
    .\launch.ps1 -NoBrowser
    .\launch.ps1 -ForceRestart
#>
param(
    [switch]$NoBrowser,
    [switch]$ForceRestart,
    [switch]$BackendOnly,
    [switch]$FrontendOnly
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backendDir = Join-Path $root 'backend'
$pyExe = Join-Path $backendDir '.venv\Scripts\python.exe'
$pywExe = Join-Path $backendDir '.venv\Scripts\pythonw.exe'
$supervisor = Join-Path $root 'scripts\dev_supervisor.py'
$devDir = Join-Path $root '.dev'
$frontUrl = 'http://localhost:3000'
$backUrl = 'http://127.0.0.1:8000/health'

function Test-Http {
    param([string]$Url, [int]$TimeoutSec = 3)
    try {
        $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec
        return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500)
    } catch {
        return $false
    }
}

function Get-SupervisorPid {
    $pidFile = Join-Path $devDir 'supervisor.pid'
    if (-not (Test-Path $pidFile)) { return 0 }
    try {
        $value = [int](Get-Content $pidFile -Raw).Trim()
    } catch {
        return 0
    }
    if ($value -le 0) { return 0 }
    if (-not (Get-Process -Id $value -ErrorAction SilentlyContinue)) { return 0 }
    return $value
}

function Stop-Supervisor {
    if (-not (Test-Path $pyExe)) { return }
    & $pyExe $supervisor --stop | Out-Null
}

function Start-Supervisor {
    $supervisorArgs = @("`"$supervisor`"")
    if ($BackendOnly) { $supervisorArgs += '--backend-only' }
    if ($FrontendOnly) { $supervisorArgs += '--frontend-only' }
    # pythonw 是 GUI 子系统进程：没有控制台，所以关掉启动窗口也不会被带走
    Start-Process -FilePath $pywExe -ArgumentList $supervisorArgs -WorkingDirectory $root -WindowStyle Hidden | Out-Null
}

function Open-Game {
    if ($NoBrowser) { return }
    Write-Host "[open] $frontUrl" -ForegroundColor Cyan
    Start-Process $frontUrl | Out-Null
}

# ---------------------------------------------------------------- 前置检查
if (-not (Test-Path $pyExe)) {
    Write-Host "[x] 找不到后端虚拟环境: $pyExe" -ForegroundColor Red
    Write-Host '    先执行: cd backend; python -m venv .venv; .venv\Scripts\pip install -r requirements.txt' -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $supervisor)) {
    Write-Host "[x] 找不到守护进程脚本: $supervisor" -ForegroundColor Red
    exit 1
}

$needBackend = -not $FrontendOnly
$needFrontend = -not $BackendOnly

if ($ForceRestart) {
    Write-Host '[..] 正在重启服务' -ForegroundColor Yellow
    Stop-Supervisor
    Start-Sleep -Seconds 1
}

# ---------------------------------------------------------------- 已经有就开
$frontUp = $false
$backUp = $false
if (-not $ForceRestart) {
    $frontUp = Test-Http -Url "$frontUrl/" -TimeoutSec 5
    $backUp = Test-Http -Url $backUrl -TimeoutSec 3
}
if ((-not $needBackend -or $backUp) -and (-not $needFrontend -or $frontUp)) {
    Write-Host '[ok] 服务已在运行，直接打开游戏' -ForegroundColor Green
    Open-Game
    exit 0
}

# ---------------------------------------------------------------- 拉起守护进程
$supervisorPid = Get-SupervisorPid
if ($supervisorPid -gt 0) {
    Write-Host "[ok] 守护进程已在运行 (pid $supervisorPid)" -ForegroundColor Green
} else {
    if (-not (Test-Path $pywExe)) {
        Write-Host "[x] 找不到 pythonw.exe: $pywExe" -ForegroundColor Red
        exit 1
    }
    if ($needBackend -and -not $backUp) {
        Write-Host '[..] 初始化数据库' -ForegroundColor Yellow
        Push-Location $backendDir
        try {
            $env:PYTHONUTF8 = '1'
            $env:PYTHONIOENCODING = 'utf-8'
            & $pyExe init_db_quick.py | Out-Null
        } finally {
            Pop-Location
        }
    }
    Start-Supervisor
    Write-Host '[ok] 守护进程已启动（后台运行，关掉窗口也不会停）' -ForegroundColor Green
}

# ---------------------------------------------------------------- 等就绪
Write-Host '[..] 等待服务就绪' -NoNewline -ForegroundColor Yellow
$ready = $false
for ($i = 0; $i -lt 120; $i++) {
    Start-Sleep -Seconds 1
    if (-not $backUp) { $backUp = Test-Http -Url $backUrl -TimeoutSec 2 }
    if (-not $frontUp) { $frontUp = Test-Http -Url "$frontUrl/" -TimeoutSec 5 }
    if ((-not $needBackend -or $backUp) -and (-not $needFrontend -or $frontUp)) {
        $ready = $true
        break
    }
    if ($i % 5 -eq 4) { Write-Host '.' -NoNewline }
}
Write-Host ''

if (-not $ready) {
    Write-Host '[!] 服务没在 120 秒内就绪' -ForegroundColor Yellow
    Write-Host '    看 .dev\supervisor.log / backend-dev.err.log / frontend-dev.err.log' -ForegroundColor Yellow
    exit 1
}

Write-Host '[ok] 前后端就绪' -ForegroundColor Green
Write-Host '     停止服务: .\stop-dev.ps1'
Open-Game

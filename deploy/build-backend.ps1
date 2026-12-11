Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Backend packaging script - game.codebn.cn" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path "backend")) {
    Write-Host "Error: backend directory not found." -ForegroundColor Red
    exit 1
}

$zipFile = "deploy/backend-deploy.zip"
$stageDir = "deploy/backend-dist"
$excludedDirectories = @("__pycache__", "venv", ".venv", ".hypothesis", ".pytest_cache", "uploads", "logs", "tests", "db_backups", ".tmp-runtime")
$dbArtifactPattern = '\.(db|sqlite|sqlite3)($|[.\-])'
$runtimeDeployFiles = @(
    "backup-database.sh",
    "database-safety-preflight.sh",
    "DEPLOY_SERVER_EXACT.md",
    "post-upload-backend.sh",
    "resolve-db-path.sh",
    "restore-database.sh"
)

function Convert-ShellScriptsToLf {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Root
    )

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    Get-ChildItem -LiteralPath $Root -Recurse -File -Filter "*.sh" | ForEach-Object {
        $content = [System.IO.File]::ReadAllText($_.FullName)
        $content = $content.Replace("`r`n", "`n").Replace("`r", "`n")
        [System.IO.File]::WriteAllText($_.FullName, $content, $utf8NoBom)
    }
}

function Repair-ZipEntryAttributes {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )

    # 同上：补目录属性，避免 Linux 解压出没有 x 权限的目录。
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [System.IO.Compression.ZipFile]::Open(
        (Resolve-Path -LiteralPath $Path),
        [System.IO.Compression.ZipArchiveMode]::Update
    )
    try {
        foreach ($entry in $archive.Entries) {
            if ($entry.FullName -match '[\\/]$') {
                $entry.ExternalAttributes = [int](0x10 -bor (0x41ED -shl 16))
            } else {
                $entry.ExternalAttributes = [int](0x81A4 -shl 16)
            }
        }
    } finally {
        $archive.Dispose()
    }
}

Write-Host "Preparing backend package..." -ForegroundColor Yellow

if (Test-Path $zipFile) {
    Remove-Item -LiteralPath $zipFile -Force
}
if (Test-Path $stageDir) {
    Remove-Item -LiteralPath $stageDir -Recurse -Force
}

New-Item -ItemType Directory -Path $stageDir | Out-Null

Get-ChildItem -Path "backend" -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $stageDir -Recurse -Force
}

$stageDeployDir = Join-Path $stageDir "deploy"
New-Item -ItemType Directory -Path $stageDeployDir | Out-Null
foreach ($file in $runtimeDeployFiles) {
    $source = Join-Path "deploy" $file
    if (-not (Test-Path $source)) {
        throw "Required deploy helper missing: $source"
    }
    Copy-Item -LiteralPath $source -Destination $stageDeployDir -Force
}

Convert-ShellScriptsToLf -Root $stageDir

Get-ChildItem -Path $stageDir -Recurse -Directory -Force |
    Where-Object {
        $_.Name -in $excludedDirectories -or
        $_.Name -like '_archive_*' -or
        $_.Name -like '.tmp-*'
    } |
    Remove-Item -Recurse -Force

Get-ChildItem -Path $stageDir -Recurse -File -Force |
    Where-Object {
        $_.Extension -eq ".pyc" -or
        $_.Name -eq ".env" -or
        $_.Extension -eq ".log" -or
        $_.Name -like '.tmp-*' -or
        $_.Name -match $dbArtifactPattern
    } |
    Remove-Item -Force

Compress-Archive -Path "$stageDir\*" -DestinationPath $zipFile -Force
Repair-ZipEntryAttributes -Path $zipFile
Remove-Item -LiteralPath $stageDir -Recurse -Force

& powershell -NoProfile -ExecutionPolicy Bypass -File "scripts/verify-deploy-packages.ps1" -Packages $zipFile
if ($LASTEXITCODE -ne 0) {
    throw "Backend deployment package verification failed."
}

$zipSize = (Get-Item -LiteralPath $zipFile).Length / 1MB
$zipHash = (Get-FileHash -LiteralPath $zipFile -Algorithm SHA256).Hash.ToLowerInvariant()
$releaseDir = "release"
$shaFile = Join-Path $releaseDir "SHA256SUMS.txt"

if (-not (Test-Path $releaseDir)) {
    New-Item -ItemType Directory -Path $releaseDir | Out-Null
}

$shaLines = @()
if (Test-Path $shaFile) {
    $shaLines = Get-Content $shaFile | Where-Object { $_ -and ($_ -notmatch '\s+backend-deploy\.zip$') }
}
$shaLines = @("$zipHash  backend-deploy.zip") + $shaLines
Set-Content -LiteralPath $shaFile -Value $shaLines

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Backend package completed" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Package: $zipFile" -ForegroundColor Cyan
Write-Host "Size: $([math]::Round($zipSize, 2)) MB" -ForegroundColor Cyan
Write-Host "SHA256: $zipHash" -ForegroundColor Cyan
Write-Host "Included runtime deploy helpers: $($runtimeDeployFiles -join ', ')" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "1. Upload $zipFile to /www/wwwroot/game-backend/ on the server." -ForegroundColor White
Write-Host "2. Extract directly into /www/wwwroot/game-backend/ without nesting another backend/ folder." -ForegroundColor White
Write-Host "3. Run bash deploy/backup-database.sh and bash deploy/database-safety-preflight.sh before restart." -ForegroundColor White
Write-Host ""


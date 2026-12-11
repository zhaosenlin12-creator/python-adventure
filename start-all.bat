@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================
echo   Python Adventure - Launcher
echo ========================================
echo.

rem Open immediately if services are already running, otherwise start then open.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*

if errorlevel 1 (
  echo.
  echo Startup failed. Check the messages or log files above.
  pause
)
endlocal

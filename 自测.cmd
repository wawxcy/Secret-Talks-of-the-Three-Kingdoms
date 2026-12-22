@echo off
chcp 65001 >nul
cd /d "%~dp0"
node --no-warnings test/verify.cjs
if errorlevel 1 (
  echo.
  echo 自测未通过。请检查上方报错，完整自测需要 Node.js 22.13 或更高版本。
  pause
  exit /b 1
)
pause

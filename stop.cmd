@echo off
chcp 65001 >nul
powershell -NoProfile -File "%~dp0stop.ps1"
pause

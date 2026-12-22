@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 18 或以上版本，再双击本文件。
  pause
  exit /b 1
)
echo 三国密议 - 真人主持网页 MVP
echo 本机入口：http://localhost:4318
echo 玩家入口：启动后查看下方局域网地址，使用同一 Wi-Fi 加入。
echo 保持此窗口运行；关闭窗口会停止服务，房间会自动保存。
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:4318/'"
node "%~dp0server.cjs"
pause

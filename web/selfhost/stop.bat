@echo off
chcp 65001 >nul
cd /d "%~dp0"
title M Projects - 停止
docker compose stop
echo M Projects 已停止。要再啟動請執行 start.bat。
pause

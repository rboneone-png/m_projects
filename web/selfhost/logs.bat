@echo off
chcp 65001 >nul
cd /d "%~dp0"
title M Projects - 記錄
echo 最近 200 行伺服器記錄（找 [mail] 可以看寄信錯誤）：
echo.
docker compose logs --tail 200 app
echo.
pause

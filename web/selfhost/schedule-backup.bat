@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 機構研發平台 - 設定每日自動備份

rem 用法：schedule-backup.bat            每天 02:00 自動備份
rem       schedule-backup.bat 03:30      改成每天 03:30
rem       schedule-backup.bat remove     取消自動備份
if /i "%~1"=="remove" (
  schtasks /delete /tn "機構研發平台每日備份" /f
  pause
  exit /b 0
)
set AT=%~1
if "%AT%"=="" set AT=02:00
schtasks /create /tn "機構研發平台每日備份" /tr "\"%~dp0backup.bat\" nopause" /sc daily /st %AT% /f
if errorlevel 1 (
  echo [錯誤] 建立排程失敗，請用滑鼠右鍵「以系統管理員身分執行」再試一次。
) else (
  echo 已設定：每天 %AT% 自動備份（備份時網站會暫停幾秒）。電腦要開機且 Docker Desktop 在執行。
)
pause

@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - 備份

docker info >nul 2>&1
if errorlevel 1 (
  echo [錯誤] Docker Desktop 沒有在執行。
  if not "%~1"=="nopause" pause
  exit /b 1
)

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set TS=%%i
if not exist backups mkdir backups

rem 暫停網站幾秒，確保資料庫檔案完整，再打包資料（資料庫＋附件）
echo 正在備份（網站會暫停幾秒）...
docker compose stop app >nul 2>&1
docker run --rm --entrypoint tar -v m-projects-data:/data -v "%cd%\backups:/backup" m-projects:local czf /backup/m-projects-%TS%.tar.gz -C /data .
set RESULT=%errorlevel%
docker compose start app >nul 2>&1

if not "%RESULT%"=="0" (
  echo [錯誤] 備份失敗。
  if not "%~1"=="nopause" pause
  exit /b 1
)
echo 備份完成：%cd%\backups\m-projects-%TS%.tar.gz
echo 建議定期把 backups 資料夾複製到隨身碟或雲端硬碟。
if not "%~1"=="nopause" pause
exit /b 0

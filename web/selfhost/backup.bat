@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 機構研發平台 - 備份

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

rem 只保留最近 30 份備份（可在 selfhost.env 設 BACKUP_KEEP=數字 調整）
set KEEP=30
for /f "tokens=1,* delims==" %%a in ('findstr /r /c:"^BACKUP_KEEP=" selfhost.env 2^>nul') do set KEEP=%%b
powershell -NoProfile -Command "Get-ChildItem 'backups\m-projects-*.tar.gz' | Sort-Object Name -Descending | Select-Object -Skip %KEEP% | Remove-Item -Force"

rem 異地備份：在 selfhost.env 設 BACKUP_COPY_DIR=資料夾路徑（例如 Google Drive／OneDrive／隨身碟），備份完會再複製一份過去
set COPYDIR=
for /f "tokens=1,* delims==" %%a in ('findstr /r /c:"^BACKUP_COPY_DIR=" selfhost.env 2^>nul') do set COPYDIR=%%b
if not "%COPYDIR%"=="" (
  if not exist "%COPYDIR%" mkdir "%COPYDIR%" >nul 2>&1
  copy /y "%cd%\backups\m-projects-%TS%.tar.gz" "%COPYDIR%\" >nul
  if errorlevel 1 (echo [警告] 複製到 %COPYDIR% 失敗。) else (echo 已另存一份到：%COPYDIR%)
)
echo 建議也把 backups 資料夾定期複製到隨身碟或雲端硬碟（或設定 BACKUP_COPY_DIR 自動複製）。
if not "%~1"=="nopause" pause
exit /b 0

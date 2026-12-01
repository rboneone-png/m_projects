@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - 還原備份

if "%~1"=="" (
  echo 用法：把備份檔（.tar.gz）拖曳到 restore.bat 上
  echo 備份檔在：%cd%\backups
  pause
  exit /b 1
)
if not exist "%~1" (
  echo [錯誤] 找不到檔案：%~1
  pause
  exit /b 1
)

echo.
echo 即將用這個備份「取代」目前所有資料：
echo   %~nx1
echo 目前的資料會先自動備份一份。
echo.
set /p OK=確定要還原嗎？輸入 YES 後按 Enter：
if /i not "%OK%"=="YES" (
  echo 已取消。
  pause
  exit /b 0
)

call "%~dp0backup.bat" nopause
if errorlevel 1 (
  echo [錯誤] 無法先備份目前資料，為了安全不繼續還原。
  pause
  exit /b 1
)

rem 資料夾路徑去掉結尾的 \，Docker 才認得
set "DIR=%~dp1"
set "DIR=%DIR:~0,-1%"
docker compose stop app >nul 2>&1
docker run --rm --entrypoint sh -v m-projects-data:/data -v "%DIR%:/restore" m-projects:local -c "rm -rf /data/* && tar xzf '/restore/%~nx1' -C /data && chown -R node:node /data"
set RESULT=%errorlevel%
docker compose start app >nul 2>&1
if not "%RESULT%"=="0" (
  echo [錯誤] 還原失敗，請把畫面截圖。
  pause
  exit /b 1
)
echo 還原完成！
pause

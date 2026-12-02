@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - 產生登入連結

rem 用途：第一次建立管理者帳號、或管理者自己忘記密碼。不需要寄信。
rem 產生一條一次性連結，用瀏覽器打開後自己設定密碼。

docker info >nul 2>&1
if errorlevel 1 (
  echo [錯誤] Docker Desktop 沒有在執行。請先打開 Docker Desktop，等左下角顯示 Engine running 再試一次。
  pause
  exit /b 1
)

docker compose ps --status running --services 2>nul | findstr /x "app" >nul
if errorlevel 1 (
  echo [錯誤] M Projects 沒有在執行。請先雙擊 start.bat 啟動。
  pause
  exit /b 1
)

echo.
echo 這個工具會產生一條一次性連結：
echo   - 輸入的 Email 還沒有帳號：產生「建立帳號」連結（第一次使用請輸入你自己的 Email）
echo   - 已經有帳號：產生「重設密碼」連結（忘記密碼時用）
echo.
set /p EMAIL=請輸入 Email（英文數字即可，輸入完按 Enter）：
if "%EMAIL%"=="" (
  echo 沒有輸入 Email。
  pause
  exit /b 1
)

set "LINKFILE=%TEMP%\m-projects-link.txt"
docker compose exec -T --user node app node scripts/create-link.mjs "%EMAIL%" > "%LINKFILE%"
if errorlevel 1 (
  echo.
  echo 沒有產生連結，請看上面的錯誤訊息。
  pause
  exit /b 1
)

type "%LINKFILE%" | clip
echo.
echo ==============================================
echo  連結已複製到剪貼簿（也顯示在下面）：
echo.
type "%LINKFILE%"
echo.
echo  請到瀏覽器網址列貼上、按 Enter，設定你的密碼。
echo  這個網址要和 selfhost.env 的 APP_URL 一樣；在這台電腦上也可以直接用，
echo  只要把網址前面的部分換成 http://localhost:3000 就行。
echo ==============================================
echo.
del "%LINKFILE%" >nul 2>&1
pause

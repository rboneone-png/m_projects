@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 機構研發平台 - 啟動

rem ===== 第一次執行：建立設定檔並打開記事本 =====
if not exist selfhost.env (
  copy /y selfhost.env.example selfhost.env >nul
  echo.
  echo [第一次使用] 已建立設定檔 selfhost.env，接下來會用記事本打開。
  echo 請填好 APP_URL、SMTP_URL、MAIL_FROM 後「存檔」，再重新執行 start.bat。
  echo.
  pause
  notepad selfhost.env
  exit /b 0
)

findstr /r /c:"^APP_URL=https://..*" selfhost.env >nul
if errorlevel 1 (
  echo.
  echo [錯誤] selfhost.env 裡的 APP_URL 還沒填，或不是 https:// 開頭。
  echo 請填 Tailscale Funnel 給你的網址，例如 APP_URL=https://my-pc.tail1234.ts.net
  echo.
  pause
  notepad selfhost.env
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo.
  echo [錯誤] Docker Desktop 沒有在執行。請先打開 Docker Desktop，等左下角顯示 Engine running 再試一次。
  echo.
  pause
  exit /b 1
)

echo.
rem 把目前程式版本（Git 提交）帶進映像，update.bat 用它確認網站真的換成新版
for /f %%i in ('git -C "%~dp0..\.." rev-parse --short HEAD 2^>nul') do set APP_VERSION=%%i
if "%APP_VERSION%"=="" set APP_VERSION=dev
echo 正在建置並啟動 機構研發平台（第一次大約需要 5～10 分鐘）...
echo.
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo [錯誤] 啟動失敗，請把上面的訊息截圖。
  echo.
  pause
  exit /b 1
)

echo.
echo 等待網站就緒...
set /a tries=0
:wait
set /a tries+=1
curl.exe -fsS -m 3 -o nul http://127.0.0.1:3000/api/health >nul 2>&1
if not errorlevel 1 goto ready
if %tries% geq 40 goto notready
timeout /t 3 /nobreak >nul
goto wait

:ready
for /f "tokens=1,* delims==" %%a in ('findstr /r /c:"^APP_URL=" selfhost.env') do set APPURL=%%b
echo.
echo ==============================================
echo  機構研發平台 已啟動！
echo  本機：http://localhost:3000
echo  對外網址：%APPURL%
echo ==============================================
echo.
if not "%~1"=="nopause" pause
exit /b 0

:notready
echo.
echo [錯誤] 網站沒有在 2 分鐘內啟動。下面是容器狀態與最近的記錄，請把整個畫面截圖。
echo.
echo ---------- 容器狀態 ----------
docker compose ps -a
echo.
echo ---------- 最近 40 行記錄 ----------
docker compose logs --tail 40 app
echo.
if not "%~1"=="nopause" pause
exit /b 1

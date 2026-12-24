@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 機構研發平台 - 更新

echo.
echo [1/4] 先備份資料...
call "%~dp0backup.bat" nopause
if errorlevel 1 (
  echo [錯誤] 備份失敗，為了安全不繼續更新。
  pause
  exit /b 1
)

echo.
echo [2/4] 下載最新程式...
git -C "%~dp0..\.." pull --ff-only
if errorlevel 1 (
  echo [錯誤] 下載失敗。請確認已安裝 Git、網路正常，請把上面的訊息截圖。
  pause
  exit /b 1
)

echo.
echo [3/4] 重新建置並啟動...
call "%~dp0start.bat" nopause
if errorlevel 1 (
  echo [錯誤] 啟動失敗。可用 restore.bat 還原剛剛的備份。
  pause
  exit /b 1
)

echo.
echo [4/4] 確認網站已換成新版...
for /f %%i in ('git -C "%~dp0..\.." rev-parse --short HEAD') do set WANT=%%i
set GOT=
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "try{(Invoke-RestMethod http://127.0.0.1:3000/api/health).version}catch{''}"`) do set GOT=%%v
if "%GOT%"=="%WANT%" (
  echo 更新完成，網站目前版本：%GOT%
) else (
  echo [警告] 網站版本是 "%GOT%"，但程式碼是 "%WANT%"，可能還在舊版。
  echo        請再執行一次 update.bat；若仍不行，把這個畫面截圖。
  pause
  exit /b 1
)
echo.
pause

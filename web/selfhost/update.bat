@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - 更新

echo.
echo [1/3] 先備份資料...
call "%~dp0backup.bat" nopause
if errorlevel 1 (
  echo [錯誤] 備份失敗，為了安全不繼續更新。
  pause
  exit /b 1
)

echo.
echo [2/3] 下載最新程式...
git -C "%~dp0..\.." pull --ff-only
if errorlevel 1 (
  echo [錯誤] 下載失敗。請確認已安裝 Git、網路正常，請把上面的訊息截圖。
  pause
  exit /b 1
)

echo.
echo [3/3] 重新建置並啟動...
call "%~dp0start.bat"

# 在家裡的 Windows 電腦架設 機構研發平台

適合少數人使用。全部免費（只有電費；AI 功能的 Claude API 按用量付費、可不開）。

- **Docker Desktop**：執行網站
- **Tailscale Funnel**：給你一個免費、固定的 `https://` 網址，讓外面的人也連得到（不用設定路由器、不用買網域）
- 資料（資料庫、附件）存在 Docker 的專用儲存空間；用 `backup.bat` 備份

> 電腦要一直開著、不能睡眠，網站才連得到。

## 一、安裝（只要做一次）

### 1. 安裝 Docker Desktop
1. 下載：https://www.docker.com/products/docker-desktop/ → Download for Windows
2. 安裝時保持預設（使用 WSL 2），裝完依指示**重新開機**
3. 打開 Docker Desktop → 右上角齒輪（Settings）→ General → 勾選 **Start Docker Desktop when you sign in to your computer** → Apply

### 2. 安裝 Git，下載程式
1. 下載安裝：https://git-scm.com/download/win （一路按 Next）
2. 開始選單搜尋 **PowerShell** 打開，貼上這行後按 Enter：
   ```
   git clone https://github.com/rboneone-png/m_projects.git C:\m-projects
   ```
   第一次會跳出 GitHub 登入視窗，登入你的帳號即可。

### 3. 安裝 Tailscale，取得網址
1. 下載安裝：https://tailscale.com/download/windows ，裝完用 Google 或 GitHub 帳號登入
2. 在 PowerShell 貼上這行：
   ```
   tailscale funnel --bg 3000
   ```
3. 第一次會出現一個網址要你去「啟用 Funnel」，用瀏覽器打開、按同意，再執行一次上面那行
4. 畫面會顯示你的網址，例如 `https://my-pc.tail1234.ts.net` —— **記下來**

### 4. 填設定、啟動
1. 打開資料夾 `C:\m-projects\web\selfhost`，雙擊 **start.bat**
2. 第一次會用記事本打開 `selfhost.env`，填這幾行後**存檔**：
   - `APP_URL=` 填第 3 步的網址
   - `SMTP_URL=`、`MAIL_FROM=` 填寄信設定（Gmail 範例寫在檔案裡；應用程式密碼到 https://myaccount.google.com/apppasswords 建立，**去掉空格**，帳號的 `@` 寫成 `%40`）
   - `ANTHROPIC_API_KEY=`（選填）AI 功能
3. 再雙擊一次 **start.bat**，第一次大約 5～10 分鐘，出現「機構研發平台 已啟動！」就完成
4. **建立你自己的管理者帳號**（網站一開始沒有任何帳號，也不需要寄信）：
   1. 雙擊 **create-link.bat**，輸入你的 Email 後按 Enter
   2. 連結會自動複製到剪貼簿（畫面上也會顯示）。在這台電腦的瀏覽器網址列貼上、按 Enter
      （如果打不開，把網址前面到 `.ts.net` 的部分換成 `http://localhost:3000`，後面 `/set-password?token=...` 不變）
   3. 設定你的密碼，就會自動登入。**第一個建立的帳號會自動成為管理者**
5. 之後要加人：登入後點右上角「管理」→「使用者與邀請」，產生邀請連結傳給對方（見下方「邀請與重設密碼」）

### 5. 讓電腦不要睡眠
設定 → 系統 → 電源 → 「螢幕和睡眠」：**接上電源時，讓裝置進入睡眠** 改成 **永不**

## 二、平常怎麼用

| 檔案（在 `C:\m-projects\web\selfhost`） | 用途 |
|---|---|
| `start.bat` | 啟動（改了 `selfhost.env` 之後也要執行一次） |
| `stop.bat` | 停止 |
| `update.bat` | 更新到最新版本（會先自動備份） |
| `backup.bat` | 備份資料到 `backups` 資料夾（只留最近 30 份；`selfhost.env` 可設 `BACKUP_KEEP=份數`、`BACKUP_COPY_DIR=異地資料夾` 自動多複製一份） |
| `schedule-backup.bat` | 設定每天 02:00 自動備份（加時間如 `03:30` 可改；加 `remove` 取消；需系統管理員身分） |
| `restore.bat` | 還原：把備份檔拖曳到這個檔案上 |
| `logs.bat` | 看伺服器記錄（收不到信時找 `[mail]` 那幾行） |
| `reset.bat` | **全部重來**：刪除所有帳號與資料（刪除前會先自動備份；要輸入大寫 RESET 確認）。之後依序執行 `start.bat`、`create-link.bat` 建立新的管理者 |
| `create-link.bat` | 產生「建立帳號」或「重設密碼」的一次性連結（第一次建立管理者、管理者自己忘記密碼時用） |

- 電腦重開機、登入 Windows 後，Docker Desktop 會自動啟動網站，不用再按 start.bat
- **建議執行一次 schedule-backup.bat 設定每日自動備份**（或每週手動執行 backup.bat），並把 `backups` 資料夾複製到隨身碟或雲端硬碟

## 三、邀請與重設密碼（不需要寄信）

- **加新使用者**：登入後點右上角「管理」→「使用者與邀請」→ 填姓名與 Email → 產生邀請連結 → 用 LINE 傳給對方，對方點開設定密碼即可
- **有人忘記密碼**：同一頁的使用者列表按「產生重設連結」，傳給他
- **你自己（管理者）忘記密碼**，沒辦法登入管理頁：在這台電腦雙擊 `create-link.bat`，輸入你的 Email，會產生重設連結
- 寄信功能（Gmail）不通時，建議在「管理」頁取消勾選「開放任何人自行註冊」

## 想把所有帳號與資料全部清掉重來

雙擊 `reset.bat`：會先自動備份到 `backups` 資料夾，輸入大寫 `RESET` 確認後刪除全部資料（網站設定 `selfhost.env` 保留）。接著依序雙擊 `start.bat`、`create-link.bat`，用連結設定密碼，**第一個建立的帳號自動成為管理者**，再到「管理 → 使用者與邀請」邀請其他人。想反悔就把備份檔拖到 `restore.bat`。

## 四、常見問題

- **start.bat 顯示「網站沒有在 2 分鐘內啟動」**：畫面下方會自動列出容器狀態與最近 40 行記錄，請整個截圖。常見原因：
  - 記錄出現 `not found` 或容器一直 `Restarting`：啟動腳本的換行被 Windows 的 Git 換成 CRLF。更新到最新版（`update.bat`）即可，建置時會自動修正
  - 記錄出現 `port is already allocated`：電腦上有別的程式佔用了 3000 連接埠

- **寄信一直不通（記錄出現 `ECONNREFUSED`，或 PowerShell 的 `Test-NetConnection smtp.gmail.com -Port 587` 顯示 False）**：你的網路擋掉了寄信連接埠，不用寄信也能用：登入後點右上角「管理」→「使用者與邀請」，產生邀請連結或重設連結，用 LINE 傳給對方；並取消勾選「開放任何人自行註冊」
- **註冊收不到信**：執行 `logs.bat`，找 `[mail]`。看到 `535 ... Username and Password not accepted` 代表 Gmail 帳號或應用程式密碼填錯
- **外面連不到**：確認電腦沒睡眠、Tailscale 有登入；在 PowerShell 執行 `tailscale funnel status` 應顯示你的網址指向 `http://127.0.0.1:3000`
- **同一個 Email 每小時最多寄 3 封**（防止被拿來亂寄信），測試時可換 Email

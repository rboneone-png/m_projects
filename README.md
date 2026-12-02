# m_projects

專案管理平台 + AI Agent。

## 技術
- Next.js 15（App Router）+ TypeScript + Tailwind
- Prisma（開發用 SQLite，正式可換 PostgreSQL）
- Claude API（`@anthropic-ai/sdk` Tool Runner，模型 `claude-opus-5-5`）

## 啟動
```bash
cd web
npm install
cp .env.example .env   # 填入 ANTHROPIC_API_KEY（正式環境另需 APP_URL、SMTP_URL）
npm run db:setup       # 建表 + 範例資料
npm run dev            # http://localhost:3000
```

已有舊資料庫（例如從前一版升級）時，改跑 `npm run db:reset`（會清空資料重建）。

### 範例帳號（密碼皆為 `password123`）
| 帳號 | 「官網改版」角色 |
|---|---|
| amy@example.com | 擁有者（另有一個私人專案） |
| ben@example.com | 編輯者 |
| carol@example.com | 檢視者 |

## 測試
```bash
cd web
npm run build      # E2E 測試使用正式 build
npm run test:e2e   # 重建測試資料庫並執行全部測試（約 1 分鐘）
```
- 使用 Playwright Test，涵蓋 API 與瀏覽器操作（`web/e2e/`）
- **不需要任何金鑰**：Claude API 由 `e2e/mock-claude.mjs`、Google 登入由 `e2e/mock-google.mjs` 模擬；信件寫進 `MAIL_DEV_OUTBOX` 檔案
- 測試會自動啟動模擬伺服器與兩個 App 伺服器（測試用低門檻設定，見 `playwright.config.ts`），使用獨立的 `e2e/.tmp/test.db`，不影響開發資料庫
- 只跑一個檔案：`npx playwright test e2e/permissions.spec.ts`；除錯可加 `--trace on`、`--headed`
- CI（`.github/workflows/ci.yml`）：每次 push 到 main 與每個 PR 自動執行 lint、型別檢查、build、E2E；失敗時上傳測試報告

## 部署：自己的電腦（Windows）

用 Docker Desktop 執行，Tailscale Funnel 提供免費的 `https://` 網址，適合少數人使用。
**完整步驟見 [`web/selfhost/README.md`](web/selfhost/README.md)**；啟動、更新、備份、還原都是雙擊 `web/selfhost/*.bat`。

- `web/Dockerfile`：Next.js standalone ＋ Prisma CLI；啟動時 `prisma db push` 同步資料表（遇到會刪資料的變更會失敗、不會硬套），以非 root 使用者執行
- `web/selfhost/docker-compose.yml`：只開放本機 `127.0.0.1:3000`；資料放在 Docker volume `m-projects-data`（不放 Windows 資料夾，避免 SQLite 損壞）；內建排程每 60 分鐘
- 設定檔 `web/selfhost/selfhost.env`（含金鑰，不進版控）
- 健康檢查：`/api/health`
- 其他平台：同一個 Dockerfile 可以用在任何能跑 Docker 的主機（資料目錄 `/data` 要掛永久磁碟）

## 結構
```
web/
  prisma/schema.prisma        資料模型：User / Session / Project / ProjectMember / Task / PendingAction / Conversation / Message
  prisma/seed.ts              範例資料
  src/app/page.tsx            專案列表
  src/app/projects/[id]/      看板 + AI 助理側欄；另有 dashboard、reports、calendar、activity、import、settings
  src/app/share/[token]/      公開唯讀看板（免登入）
  src/app/admin/              管理者：使用者與邀請、AI 使用、系統狀態
  src/app/api/                REST API（projects、tasks、agent、actions）
  src/middleware.ts           未登入導向 /login
  src/lib/auth.ts             Session（httpOnly cookie，DB 只存 token 雜湊）
  src/lib/password.ts         密碼雜湊（scrypt）
  src/lib/permissions.ts      專案角色檢查
  src/lib/rateLimit.ts        登入/註冊失敗次數限制
  src/lib/emailTokens.ts      註冊驗證、重設密碼的一次性連結
  src/lib/mail.ts             寄信（SMTP 或開發時印在終端機）
  src/lib/account.ts          敏感操作前確認目前密碼（含次數限制）
  src/lib/google.ts           Google 登入（OIDC + PKCE）
  src/lib/tasks.ts            任務建立／更新（欄位驗證＋活動紀錄）
  src/lib/dates.ts            截止日與逾期判斷（前後端共用）
  src/lib/notifications.ts    通知觸發（站內＋Email）
  src/lib/mentions.ts         留言 @提及的格式轉換（前後端共用）
  src/lib/reminders.ts        截止日提醒（排程端點與內建排程共用）
  src/lib/taskFilter.ts       看板篩選條件（前後端共用）
  src/lib/checklist.ts        任務檢查清單
  src/lib/reports.ts          AI 專案週報（統計＋撰寫）
  src/lib/admin.ts            全站管理者判斷
  src/lib/aiQuota.ts          AI 使用權限與每日次數
  src/lib/weeklyReports.ts    每週自動週報（排程）
  src/lib/dailyRisks.ts       每日風險提醒（排程）
  src/lib/apiTokens.ts        個人存取金鑰（MCP 用）
  src/lib/mcp/server.ts       MCP server 的工具定義
  src/lib/dashboard.ts        儀表板統計
  src/lib/attachments.ts      任務附件（驗證、下載標頭）
  src/lib/storage.ts          檔案儲存（目前是本機磁碟）
  src/lib/export.ts           匯出 CSV／JSON 備份；csv.ts + importTasks.ts 是 CSV 匯入
  src/lib/labels.ts           專案標籤；dependencies.ts 任務相依；recurrence.ts 重複任務
  src/lib/bulk.ts             批次修改／刪除任務；duplicate.ts 複製任務與專案
  src/lib/channels.ts         外部通知（Discord／Slack／LINE／Webhook）；netGuard.ts 擋內網網址
  src/lib/search.ts           全站搜尋；projectActivity.ts + activityText.ts 專案動態
  src/lib/ics.ts              iCal 行事曆訂閱；calendar.ts 月曆格子計算
  src/lib/systemStatus.ts     管理者系統狀態；heartbeat.ts 排程心跳
  src/lib/shortcuts.ts        鍵盤快速鍵
  src/lib/agent/agent.ts      AI Agent：系統提示 + 工具定義
  src/lib/agent/actions.ts    AI 提出的動作，使用者確認後才執行
  src/lib/agent/events.ts     串流事件型別＋組合回覆文字（前後端共用）
  src/lib/conversations.ts    對話紀錄存取與權限
  src/lib/agent/summary.ts    長對話自動摘要
  e2e/                        E2E 測試、模擬 Claude API、測試資料庫建立腳本
  playwright.config.ts        測試伺服器與測試用環境變數
  src/lib/ndjson.ts           前端讀取 NDJSON 串流
  src/components/Markdown.tsx AI 回覆的 Markdown 排版
```

## 登入與權限
| 角色 | 查看 | 改任務 | 管理成員 / 刪專案 |
|---|---|---|---|
| 擁有者 owner | ✓ | ✓ | ✓ |
| 編輯者 editor | ✓ | ✓ | |
| 檢視者 viewer | ✓（可留言） | | |

- 建立專案的人自動成為擁有者；擁有者用 Email 加入已註冊的成員
- 非成員存取專案一律回 404（不透露專案是否存在）
- 每個 API 都在伺服器端檢查權限，middleware 只負責導向

### 註冊驗證與忘記密碼
- **註冊兩步驟**：填姓名＋Email → 收驗證信 → 點連結設定密碼後才建立帳號。密碼只有收得到信的人能設定，別人無法先用你的 Email 搶註
- 已註冊的 Email 再申請註冊，會改寄「你已經有帳號」＋重設密碼連結；畫面上一律顯示相同訊息
- **忘記密碼**：寄出 1 小時有效、只能用一次的連結；重設後登出所有裝置，並解除登入鎖定
- 連結 token 在資料庫只存 SHA-256；同類型的新連結會讓舊連結失效；設定密碼頁不送 Referer
- 信中網址一律用 `APP_URL`（正式環境必填），不採用請求的 Host 標頭，避免重設連結被導到假網站
- 同一個 Email 每小時最多收 3 封（`MAIL_MAX_PER_HOUR`）
- 寄信：設定 `SMTP_URL` 用 SMTP；開發環境沒設定時，信件內容（含連結）印在執行 `npm run dev` 的終端機

### Google 登入
- 設定 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` 後，登入／註冊頁出現「使用 Google 登入」；重新導向 URI 為 `{APP_URL}/api/auth/google/callback`
- OpenID Connect 授權碼流程＋PKCE；`state` 防 CSRF、`nonce` 防重放；檢查 id_token 的 iss、aud、exp、nonce、email_verified
- 以 Google 帳號 ID（sub）對應，不依賴 Email
- 第一次登入且 Email 沒人用 → 建立帳號（沒有密碼）；**Email 已有帳號 → 不自動合併**，需先用密碼登入，再到帳號設定連結 Google（避免控制同 Email 的 Google 帳號就能接管既有帳號）
- 只用 Google 登入的人可用「忘記密碼」設定密碼；沒有密碼時不能取消連結
- 連結時寄通知信給帳號 Email

### 帳號設定（`/settings`，點右上角名字進入）
- **改姓名**
- **改密碼**：需輸入目前密碼；猜錯會計次鎖定。改完登出其他裝置、作廢未用的重設連結，並寄通知信
- **改 Email**：需輸入目前密碼；確認信寄到新信箱，需在確認頁**按按鈕**才生效（避免郵件掃描程式自動點連結）
  - 不論新 Email 是否已被使用，回應與寄到舊信箱的通知都相同，不洩漏他人是否註冊
  - 生效後通知舊信箱，並作廢寄到舊信箱的重設密碼連結
- 重設密碼連結綁定帳號 ID：改過 Email 後，就算舊 Email 被別人註冊，舊連結也不能套用到新帳號

### 登入失敗次數限制
| 對象 | 預設規則 | 環境變數 |
|---|---|---|
| 同一帳號 | 15 分鐘內失敗 5 次 → 鎖 15 分鐘 | `LOGIN_MAX_ATTEMPTS`、`LOGIN_WINDOW_MINUTES`、`LOGIN_LOCK_MINUTES` |
| 同一 IP 登入 | 失敗 20 次 → 鎖 15 分鐘 | `LOGIN_IP_MAX_ATTEMPTS` |
| 同一 IP 註冊 | 每小時 10 次 | `REGISTER_IP_MAX_PER_HOUR` |

- 鎖定期間回 `429` 與 `Retry-After`，連正確密碼也拒絕
- 不存在的帳號同樣計次、同樣鎖定，並執行一次假的密碼驗證，不洩漏帳號是否存在
- 計數存在資料庫（`RateLimit` 表），重啟或多台伺服器都有效
- **IP 限制需設定 `TRUSTED_IP_HEADER`**（例如 `x-forwarded-for`），且只在會覆寫該標頭的反向代理後面設定；沒設定時不做 IP 限制，避免攻擊者偽造 IP 鎖住別人
- 已知取捨：攻擊者可以故意輸錯讓某個帳號暫時被鎖（最多 15 分鐘）

## 任務詳情與留言
- 看板上點任務標題進入詳情頁（`/projects/{id}/tasks/{taskId}`）：標題、描述（Markdown）、狀態、優先級、負責人、截止日
- **留言**：支援 Markdown；**所有成員都能留言（包含檢視者）**；只能編輯、刪除自己的留言，擁有者可刪除任何留言
- **活動紀錄**：每個實際變更的欄位記一筆（誰、何時、從什麼改成什麼；負責人存名字），透過 AI 提案執行的標示「透過 AI」
- 截止日只存日期；**今天到期不算逾期**
- 負責人必須是專案成員；不允許修改的欄位（例如 projectId）會被拒絕

## 通知
- 右上角 🔔 顯示未讀數（每分鐘、切回視窗、換頁時更新）；`/notifications` 列出最近 50 則，可單則或全部標為已讀
- 觸發時機（**自己做的動作不會通知自己**）：
  - 任務被指派給你
  - 你負責的任務被別人改狀態（指派同時改狀態只發一則）
  - 你負責、或你留過言的任務有新留言
  - 有人在留言 @提及你（同一則留言只收「提到你」這一則）
  - 你負責的任務快到期或已逾期（見下方「截止日提醒」）
  - 你被加入專案、角色被變更
  - 透過 AI 提案確認的變更也會通知，並標示「透過 AI」
- Email 通知：帳號設定可開關，**預設關閉**
- 只通知目前的專案成員；被移出專案後，該專案的通知會隱藏；任務或專案刪除時通知一併刪除
- 通知失敗只記 log，不影響原本的操作

## 任務附件

- 任務詳情「附件」區：按鈕或拖曳上傳（可一次多個）、圖片顯示縮圖、下載、刪除；看板卡片顯示 📎 數量
- 專案成員都能上傳（和留言一樣，包含檢視者）；上傳者本人或專案擁有者可以刪除；上傳、刪除記在活動紀錄
- 單檔上限 `UPLOAD_MAX_MB`（預設 10 MB）、每個任務最多 50 個
- 安全：
  - 檔案存在 `UPLOAD_DIR`（預設 `web/uploads`），儲存位置用隨機名稱，不會用到使用者的檔名
  - 下載需登入且是專案成員；一律以「下載」方式回應，只有實際內容是 PNG／JPEG／GIF／WebP 的圖片可直接預覽（SVG、HTML 等一律下載）
  - 回應帶 `X-Content-Type-Options: nosniff` 與 sandbox CSP
- 刪除任務或專案時，附件檔案一併清除
- ⚠️ 本機磁碟儲存不適用 serverless（例如 Vercel）；正式部署請把 `src/lib/storage.ts` 換成 S3 等物件儲存

## 匯出與備份

專案頁標題旁的按鈕（所有成員含檢視者都能用，每人每小時 30 次）：

- **⬇️ 匯出 CSV**：任務表格（標題、狀態、優先級、負責人、截止日、檢查清單進度、留言／附件數、建立時間、描述）。檔案開頭帶 BOM，Excel 直接開不會亂碼；開頭是 `=` `+` `-` `@` 的儲存格會加單引號，避免被當成公式執行
- **💾 備份 JSON**：含成員、任務、留言、檢查清單、附件清單（不含附件檔案本身）
- API：`GET /api/projects/:id/export?format=csv|json`

## 看板排序與行事曆

- **看板拖曳排序**：卡片可拖到另一張卡片前面（插入）、或拖到欄位空白處（放最下面）；每張卡片右上角也有 ▲▼ 按鈕（手機沒辦法拖曳時用）。同欄調整順序不記活動，換欄照一般的狀態變更記錄並通知。順序存在 `Task.position`（API：`POST /api/tasks/:id/move`，body `{status, beforeId?}`，需要編輯權限）
- **🗓️ 行事曆**（`/projects/:id/calendar`）：月曆顯示每天到期的任務（點了進任務詳情，逾期紅字、完成劃線），左右箭頭換月，下方列出「未排期」（沒有截止日、還沒完成）的任務；所有成員都能看

## 外部通知（Discord／Slack／LINE／Webhook）

站內的每一則通知（指派、留言、@提及、到期提醒、週報、風險提醒…）可以同時轉發到外部，Email 寄不出去時很好用。到「帳號設定」→「外部通知」新增管道，按「傳測試訊息」確認有收到：

| 種類 | 要填什麼 |
|---|---|
| Discord | 頻道的 Webhook 網址（`https://discord.com/api/webhooks/…`）；訊息不會觸發 @everyone |
| Slack | Incoming Webhook 網址（`https://hooks.slack.com/services/…`） |
| LINE | Messaging API 的 Channel access token ＋ 你的 LINE userId（要先加該官方帳號為好友）。LINE Notify 已停止服務，所以用 Messaging API |
| 自訂 Webhook | 任何 https 網址；我們 POST JSON `{type, message, link, actor, createdAt, text}`，可選填 Bearer 金鑰 |

- 每人最多 5 個管道；網址與金鑰存在伺服器，儲存後**不會再顯示**（Webhook 網址等同密碼）
- 通知內容（含任務標題）會送到對方的服務，請只填你信任的目標
- 安全：網址只准公開的 `https`（擋內網、本機、自訂連接埠、帳密；連線前還會檢查解析出來的 IP），不跟隨轉址，5 秒逾時
- 連續失敗 10 次會自動停用（列表會標示「已停用」與原因），測試成功後自動恢復
- API：`GET/POST /api/account/channels`、`DELETE /api/account/channels/:id`、`POST /api/account/channels/:id/test`
- 測試用環境變數：`WEBHOOK_ALLOW_PRIVATE=1`（允許 http 與本機）、`LINE_PUSH_URL`（LINE API 位址）。正式環境不要設

## 重複任務

任務詳情的「重複」可選 **每天／每週／每月**。把這個任務標成「完成」（任何方式：看板拖曳、詳情頁、AI、MCP）時，會自動建立下一次：

- 複製標題、描述、優先級、負責人、重複設定與檢查清單（全部變回未勾選）；留言與附件不複製
- 截止日往後推一個週期（沒有截止日就從今天算起）；每月遇到月底取當月最後一天（1/31 → 2/28，之後仍回到 3/31，不會漂移）
- 太晚才完成時會跳過已經錯過的週期，下一次的截止日不會落在過去
- 同一個任務只會產生一次下一次（重新開啟再完成不會重複）；把「重複」改回「不重複」再完成就不會產生
- 看板卡片上有 🔁 標示

## 標籤

- 每個專案有自己的標籤（名稱最多 30 字、最多 30 個、同專案不重名；顏色從 8 色色盤選：灰紅橘黃綠青藍紫）
- 任務詳情的「標籤」區：點標籤開關（每個任務最多 5 個），也能直接輸入名稱＋顏色新增並套用；編輯者以上可以改，檢視者只能看
- 看板卡片顯示標籤，篩選列多一個「標籤」下拉（條件放在網址 `?label=`，跟其他篩選一起用）
- 活動紀錄會記「把標籤設為 …」；刪除標籤會從所有任務移除；匯出 CSV／JSON 包含標籤
- API：`GET/POST /api/projects/:id/labels`、`PATCH/DELETE /api/projects/:id/labels/:labelId`；任務用 `PATCH /api/tasks/:id` 的 `labelIds`

## 專案動態

專案頁的「📰 動態」：這個專案所有任務的變更（狀態、優先級、負責人、截止日、標籤、檢查清單、附件…）與留言，依時間由新到舊，每頁 50 筆，點任務名稱進入任務詳情；AI 動的手會標「透過 AI」。所有成員（含檢視者）都能看，非成員 404。任務詳情的活動紀錄與這頁共用同一份文字（`src/lib/activityText.ts`）

## 搜尋

右上角的 🔍（`/search`）：在你所屬的所有專案裡搜尋任務的**標題、描述、留言、檢查清單**（不分大小寫），結果顯示命中的片段並標出關鍵字，點進去就是任務詳情。每個任務只列一次（依 標題 > 描述 > 留言 > 檢查清單 取第一個命中），最多 50 筆；只搜得到自己有權限的專案。關鍵字最多 100 字，`%` `_` 當一般字元，片段用 `<mark>` 標示、不使用 innerHTML

## 任務相依（前置任務）

任務詳情的「前置任務」：選出要**先完成**的任務（同一專案、最多 10 個）。

- 還有前置任務沒完成時，看板卡片會顯示 🔒 被擋住，任務詳情也有提示；被擋住只是提醒，不會鎖死狀態
- 不能自己等自己、不能跨專案，也不能繞成圈（A 等 B、B 又等 A 會被拒絕）
- 前置任務全部完成時，如果這個任務還是「待辦」而且有負責人，會通知負責人「可以開始了」（自己完成的不通知自己）
- 活動紀錄會記「把前置任務設為 …」；詳情頁下方也會列出「這個任務擋住了」哪些任務
- API：`PATCH /api/tasks/:id` 的 `blockerIds`（整組取代）

## 複製任務與複製專案（範本）

- **複製任務**（任務詳情左下角）：標題加「（複本）」，複製描述、優先級、負責人、截止日、重複設定、標籤與檢查清單（全部變回未勾選），狀態回到待辦；不複製留言、附件、前置任務。編輯者以上可用
- **複製專案**（專案設定 → 複製成新專案，只有擁有者；每人每小時 10 次）：當範本用。複製標籤與所有任務（標題、描述、優先級、重複設定、標籤、檢查清單、任務之間的前置關係）；任務回到待辦、不帶負責人與截止日；**不複製**成員、留言、附件、AI 對話、週報與自動週報／風險提醒設定。你是新專案的擁有者

## 批次操作

看板上方的「☑ 選取多個」（編輯者以上）：勾選任務（或「全選目前顯示的」，會配合篩選條件）後，可以一次**改狀態、優先級、負責人**（含取消指派），或**刪除**（會再確認一次）。每個任務各自走一般的修改流程，所以活動紀錄、通知、重複任務、前置任務解除通知都照常運作。一次最多 100 個；任何一個任務不屬於這個專案、或負責人不是成員，整批都不會動。選取模式下暫停拖曳與 ▲▼。API：`POST /api/projects/:id/tasks/bulk`，body `{taskIds, patch:{status?,priority?,assigneeId?,dueDate?}}` 或 `{taskIds, delete:true}`

## 行事曆訂閱（iCal）

帳號設定 →「行事曆訂閱」→ 開啟，會得到一條私密網址（`/api/calendar/<代碼>.ics`）。在 Google／Apple／Outlook 行事曆選「從網址訂閱」貼上，就能在手機行事曆看到**指派給你、有截止日、還沒完成**的任務（全天事件，標題後面附專案名稱，點進去有任務連結）。

- 網址裡的代碼就是身分，不用登入；知道網址的人看得到你的任務標題與截止日。外洩就按「重新產生」（舊網址立刻失效），或「關閉訂閱」
- 只列你仍是成員的專案；最多 500 筆；行事曆通常每隔幾小時才重新抓取
- 沒設 `APP_URL` 時，事件裡不附任務連結

## 首頁專案總覽

首頁的每個專案卡片顯示：完成進度條（已完成/全部）、逾期任務數（未完成且截止日已過）、你負責還沒完成的任務數。最上方如果你有逾期或今天到期的任務，會出現提示並連到「我的任務」。日期以 `REMINDER_TZ`（預設 Asia/Taipei）為準。

## 匯入任務（CSV）

專案頁的「⬆️ 匯入 CSV」（編輯者以上）：選 CSV 檔 → 先**預覽**（可匯入幾筆、哪幾列有問題與原因、會新增哪些標籤）→ 確認後才寫入。

- 第一列是標題列，至少要有「標題」欄。欄位與「匯出 CSV」一致（也認英文欄名），所以匯出的檔案可以直接匯入另一個專案：標題、狀態（待辦／進行中／完成）、優先級（低／中／高）、負責人（成員名字或 Email）、截止日（`2027-03-05` 或 `2027/3/5`）、標籤（用「、」「,」「;」分隔）、描述
- 有問題的列（沒標題、看不懂的狀態／優先級／日期、太長）會略過並列出原因；找不到的負責人只會警告、該筆不指派；標籤超過 5 個只取前 5 個；沒有的標籤自動建立（專案標籤上限 30 個，超過會整批拒絕）
- 匯出時為防公式注入加在開頭的單引號，匯入時會還原；匯入不發通知，活動紀錄記「從 CSV 匯入了這個任務」
- 一次最多 500 筆、約 1 MB；實際匯入每人每小時 20 次。API：`POST /api/projects/:id/import`，body `{csv, dryRun?}`

## 系統狀態（管理者）

「管理 → 系統狀態」（`/admin/status`，只有全站管理者看得到）：自架時用來診斷問題，不用翻 log。

- **資料與儲存**：使用者／專案／任務數、資料庫大小、附件數量與實際佔用空間（硬碟快滿時看這裡）
- **排程**：內建排程或外部 cron 有沒有啟用、**最近一次執行時間**（超過預期間隔會標黃點）、最近發出的到期提醒、自動週報與風險提醒的最近時間、時區
- **寄信**：SMTP 主機（只顯示網域）、`MAIL_FROM`、`APP_URL` 是否設定；「**寄一封測試信給我**」直接寄到你自己的信箱，失敗會顯示簡短原因（例如 `ECONNREFUSED`、`EAUTH (535)`）；每小時 5 次
- **AI 與外部通知**：Claude API 金鑰有沒有設定、模型、今天的 AI 用量、外部通知管道數（含自動停用的）、是否開放自行註冊
- 只顯示「有沒有設定」與非機密資訊，**不會顯示任何金鑰、密碼或完整網址**

## 關注任務

任務詳情右側的「👁 關注這個任務」（所有成員含檢視者都能用）：關注後，這個任務的**留言**與**狀態變更**都會通知你（站內通知，也會轉發到你設定的外部通知管道）。負責人與留言過的人本來就會收到，不用特地關注；負責人不會因為同時有關注而收到兩則。自己做的變更不會通知自己。取消關注只影響自己。API：`PUT/DELETE /api/tasks/:id/watch`

### 資料庫升級的注意事項（開發者）

自架的 `docker-entrypoint.sh` 用 `prisma db push`（刻意**不加** `--accept-data-loss`）套用新的資料表結構。**在既有資料表加 `@unique`（或其他 Prisma 認為可能遺失資料的改動）會讓 db push 失敗、容器一直重啟**，所以新的唯一限制請放在「新的資料表」（例如 `CalendarFeed`、`TaskRepeat`）。`e2e/upgrade.spec.ts` 用第一版的 schema（`e2e/fixtures/schema-v1.prisma`）建立有資料的資料庫，再套用目前的 schema，擋住這類改動。

## 公開唯讀分享

專案設定 →「公開唯讀分享」（擁有者）：產生一條連結（`/share/<代碼>`），沒有帳號的人（例如客戶）不用登入就能看到看板。

- 只顯示任務標題、優先級、截止日、負責人名字與標籤；**不含描述、留言、附件、專案說明與任何 Email**，不能修改、也沒有連到任務的連結
- 連結就是密碼：知道的人都看得到。外洩就按「重新產生」（舊連結立刻失效）或「關閉分享」；專案刪除時連結一併失效
- 分享頁標示 `noindex`（不讓搜尋引擎收錄）與 `no-referrer`（不把網址傳給外部網站）；代碼格式不合或亂猜一律 404
- API：`GET/POST/DELETE /api/projects/:id/share`（只有擁有者）

## 鍵盤快速鍵

登入後在任何頁面：`/` 搜尋、`n` 聚焦看板的「新增任務」輸入框、`g` 再按 `h` 回首頁、`g` 再按 `m` 我的任務、`?` 顯示說明、`Esc` 關閉。在輸入框／文字區／下拉選單裡打字，或按著 Ctrl／Alt／Meta 時不會觸發。

## 預估工時

任務詳情的「預估工時（小時）」（0.25 小時為一格，最多 1000，最多兩位小數；編輯者以上，填完離開欄位就儲存）：

- 看板卡片顯示 `⏱ 2.5h`；活動紀錄記「設定預估工時為 …」
- 專案儀表板多一張「未完成預估工時」（只有有人填預估時才出現），成員工作量每一列後面多顯示「預估 N h」（只算未完成的任務）
- 複製任務／專案、重複任務的下一次、匯出 CSV／JSON、匯入 CSV（欄位「預估工時」）都會帶著
- 這是估算，不是打卡記錄：不追蹤實際花費時間


## 實際工時

任務詳情的「實際工時（小時）」（規則同預估工時；編輯者以上）：

- 看板卡片顯示 `✔ 3h`，超過預估工時時變紅；活動紀錄記「記錄實際工時 …」
- 匯出 JSON 會帶著


## 儲存的篩選檢視

看板篩選列：設好篩選後按「📌 儲存這組篩選」取個名字（最多 30 字），之後從「📌 我的檢視」下拉一鍵套用：

- 每個人自己的檢視只有自己看得到，專案成員（含檢視者）都能用；每個專案最多 20 個，同名會覆蓋
- 篩選條件目前等於某個檢視時，下拉會停在它，並出現「刪除檢視」
- 新資料表 `SavedView`（唯一限制放在新表，升級安全）


## 通知偏好

帳號設定的「通知偏好」：取消勾選就不再收到那一類通知（站內、Email、Discord／Slack／LINE／Webhook 全部不發）：

- 可關的：任務有新留言、狀態變更、前置任務完成、快到期、逾期、週報、每日風險提醒
- 被指派、被 @ 提到、加入專案、角色變更一定會通知，不能關
- 預設全部都收；新資料表 `NotificationMute`（有資料＝靜音）

## 深色模式

標題列的 🌓：依序切換 **跟隨系統 → 淺色 → 深色**（選擇存在這台瀏覽器的 localStorage，換頁與重新整理都記得；頁面載入前就套用，不會先閃一下淺色）。沒有手動選擇時，依作業系統的深色／淺色設定（`prefers-color-scheme`）。

做法：Tailwind 的顏色都是 CSS 變數，`globals.css` 在深色時把色階反過來（50↔950、100↔900…）、白色改成深色，所有既有的 class 不用改；Markdown（typography 外掛）的顏色另外指定。登入頁等未登入畫面也能切換。

## 留言表情回應

每則留言下面可以用「☺ +」加表情回應（👍 ❤️ 🎉 👀 ✅ 五種），已經有的表情顯示人數、滑過顯示是誰按的，再點一次取消自己的。所有專案成員（含檢視者）都能回應；留言刪除時回應一併移除；回應不會發通知。API：`PUT/DELETE /api/comments/:id/reactions`，body `{emoji}`

## 封存專案

專案設定 →「封存專案」（擁有者）：適合已經結束的專案。封存後：

- 從首頁主清單與「我的任務」收起來；首頁最下面的「已封存的專案」還找得到，專案頁頂端有「已封存」橫幅
- 到期提醒、每週自動週報、每日風險提醒都停止，今天的逾期提示也不再算進去
- **資料完整保留**，成員仍可查看與編輯；隨時可以「取消封存」，排程在下一輪恢復
- API：`PATCH /api/projects/:id` 的 `archived: true|false`（`archivedAt` 記錄封存時間，重複封存不會改時間）

## 專案設定與每日風險提醒

- **專案設定**（專案頁「⚙️ 設定」，只有擁有者）：改專案名稱（最多 100 字）、描述（最多 1000 字）；刪除專案要輸入專案名稱確認（會一併刪除任務、留言、附件、AI 對話與週報，無法復原）
- **每日風險提醒**（排程 Agent；週報頁勾選「每日風險提醒」，只有擁有者）：每天 `RISK_HOUR` 點（預設 9，依 `REMINDER_TZ`；`off` 關閉）之後檢查一次
  1. 先用程式判斷有沒有風險：逾期的未完成任務、今天或明天到期但還沒開始（待辦）的任務、沒人負責的高優先未完成任務
  2. **沒有風險就什麼都不做，也不呼叫 AI**；有風險才請 AI 寫一份 300 字內的提醒，存成報告（標示「🚨 風險提醒」），並通知專案的擁有者與編輯者
  3. 同一專案同一天只檢查一次；AI 失敗下次排程再試；每次排程最多處理 5 個專案
- 和截止日提醒、每週自動週報共用排程（`/api/cron/due-reminders` 或 `REMINDER_INTERVAL_MINUTES`）；系統自動執行的不計入每人每天的 AI 次數

## MCP server（讓 AI 工具用你的身分操作專案）

Claude Desktop、Claude Code 等支援 MCP 的 AI 工具，可以直接查詢與操作你的專案。端點：`POST {APP_URL}/api/mcp`（Streamable HTTP、無狀態）。

- **金鑰**：登入後到「帳號設定」→「AI 工具存取（MCP）」建立。金鑰（`mpk_…`）**只在建立時顯示一次**，資料庫只存雜湊；每人最多 10 把，可隨時撤銷（立刻失效），列表顯示最後使用時間
- **權限範圍**：`唯讀`只註冊讀取工具；`可修改`才有新增／修改工具。金鑰代表建立者本人，**每個工具都和網站一樣檢查專案角色**（檢視者只能讀與留言、編輯者可新增修改、非成員一律「找不到」），被移出專案後立刻看不到
- **工具**：讀取 `list_projects`、`list_members`、`list_tasks`（可依狀態、負責人篩選）、`get_task`、`get_dashboard`；修改 `create_task`、`update_task`、`add_comment`、`add_checklist_items`
- 寫入會記在活動紀錄並標示「透過 AI」，並依規則發站內通知；MCP 不呼叫 Claude，所以不計入每人每天的 AI 次數
- 沒有金鑰、金鑰錯誤或已撤銷回 401；GET／DELETE 回 405
- **連線方式**
  - Claude Code：`claude mcp add --transport http m-projects <網站網址>/api/mcp --header "Authorization: Bearer <金鑰>"`
  - Claude Desktop（需安裝 Node.js）：設定 → 開發人員 → 編輯設定，加入
    `{"mcpServers":{"m-projects":{"command":"npx","args":["-y","mcp-remote","<網站網址>/api/mcp","--header","Authorization:${AUTH_HEADER}"],"env":{"AUTH_HEADER":"Bearer <金鑰>"}}}}`
  - 建立金鑰後，網站會直接顯示填好金鑰與網址的指令與設定
- 注意：金鑰等於你的登入權限（依選的範圍），請當密碼保管；洩漏了就到帳號設定撤銷

## 專案儀表板

- 專案頁「📈 儀表板」：未完成、最近 7 天完成、已逾期、完成率；任務狀態分段長條；成員工作量（未逾期／逾期）；最近 8 週每週完成數
- 數字全部由資料庫計算（時區依 `REMINDER_TZ`）；專案成員都能看
- 圖表配色經色盲辨識檢查；每張圖都有圖例或數字標籤、滑過提示（也可用鍵盤聚焦），以及「以表格檢視」

## AI 專案週報

- 專案頁「📊 週報」→「產生本週週報」，統計最近 7 天
- **數字由程式計算**（本週完成／新增、未完成、逾期、7 天內到期、每位成員的工作量），AI 不會算錯或編造
- **文字由 AI 撰寫**：本週重點、風險與阻礙、下週建議；可一鍵複製 Markdown
- 週報會存檔，專案成員都能看歷史週報；編輯者以上才能產生
- 每個專案每小時最多產生 `REPORT_MAX_PER_HOUR` 次（預設 10），避免成本失控
- 任務標題等資料包在 `<project_data>` 標籤裡當作資料傳給 AI，不放進系統指令
- **每週自動週報**：專案擁有者在週報頁開啟後，系統在 `REPORT_WEEKDAY`（預設 1＝週一；`daily` 每天；`off` 關閉）
  `REPORT_HOUR` 點（預設 9，依 `REMINDER_TZ`）之後自動產生，並通知所有成員（有開 Email 通知的人也會收到信）
  - 和截止日提醒共用排程（`/api/cron/due-reminders` 或 `REMINDER_INTERVAL_MINUTES`），沒設定排程就不會自動產生
  - 同一專案同一天只產生一次；AI 失敗會在下次排程重試；每次排程最多處理 5 個專案

## 檢查清單（子任務）

- 任務詳情可以把任務拆成多個項目：新增（貼上多行會自動拆成多項，去掉 `-`、`[ ]`、`1.` 等清單符號）、勾選、點文字改字、上下移動、刪除
- 顯示完成度（例如 2/5 與進度條）；看板卡片顯示 ☑ 2/5
- 編輯者以上可修改，檢視者唯讀；每個任務最多 100 項、每項 200 字
- 新增、勾選、取消勾選、刪除會記在活動紀錄
- AI：`get_task` 會看到清單；可用 `propose_add_checklist` 幫既有任務拆步驟，或新增任務時附上 `checklist`（都需使用者確認）

## 看板篩選與「我的任務」

- **看板**：可依標題關鍵字、負責人（我負責的／未指派／指定成員）、優先級、截止日（已逾期／7 天內／沒有截止日）篩選
  - 條件存在網址（例如 `?who=me&due=overdue`），重新整理或分享連結都會保留；顯示「符合 N / M 個任務」，可一鍵清除
- **我的任務**（右上角連結，`/my-tasks`）：跨專案列出指派給我、未完成的任務，分成已逾期／今天／7 天內／之後／沒有截止日
  - 只列目前仍是成員的專案

## 截止日提醒

- 通知**負責人**（未完成的任務）：
  - 今天或明天到期 →「你負責的任務「T」明天（日期）到期」
  - 已逾期（只看最近 7 天內到期的）→「… 已逾期（截止日 日期）」
- 每個「任務 × 提醒種類 × 截止日 × 負責人」只提醒一次；改截止日或換負責人會再提醒一次
- 「今天」依 `REMINDER_TZ` 時區計算（預設 `Asia/Taipei`）
- 有開 Email 通知的人也會收到信

需要排程觸發，二選一：

1. **外部排程**（serverless／Vercel 用這個）：設定 `CRON_SECRET`，排程呼叫
   `POST {APP_URL}/api/cron/due-reminders`，帶標頭 `Authorization: Bearer <CRON_SECRET>`（Vercel Cron 會自動帶，GET 也可以）。
   沒設定 `CRON_SECRET` 時這個端點回 404。建議每小時呼叫一次。
2. **內建排程**（自架 `next start`）：設定 `REMINDER_INTERVAL_MINUTES=60`，伺服器啟動後自動定時執行。

重複執行或多台伺服器同時跑都不會重複通知（資料庫唯一索引擋住）。

## 留言 @提及

- 留言框輸入 `@` 列出專案成員（↑↓ 選擇、Enter／Tab 確定、Esc 關閉）
- 儲存格式 `@[名字](mention:使用者ID)`，以 ID 比對：同名、改名都不會出錯；顯示時用目前的成員名稱，不能偽造
- 提及非成員或自己不會通知；編輯留言只通知「新加入」的提及
- 已離開專案的人顯示為灰色文字

## 使用者與邀請（管理者）

寄信不通（例如網路擋掉寄信連接埠）或不想開放任何人註冊時，由**全站管理者**邀請使用者、幫人重設密碼：網站產生一條一次性連結，管理者用 LINE 等方式自己傳給對方，不需要寄信。

- **管理頁** `/admin/users`（右上角「管理」，手機版在「帳號設定」頁；和「AI 使用」同一組分頁）
  - **邀請新使用者**：填姓名與 Email → 產生設定密碼連結（3 天內有效）→ 對方點開設定密碼就建立帳號並登入；同一 Email 重新邀請會讓舊連結失效；已有帳號的 Email 回 409
  - **幫使用者重設密碼**：使用者列表按「產生重設連結」（24 小時內有效）；對方設定新密碼後，其他裝置會登出
  - **自行註冊開關**：取消勾選後，Email 註冊與 Google 登入都不能建立新帳號（403），登入頁不再顯示「註冊新帳號」；已有帳號的人與邀請連結不受影響
- 連結只能使用一次、資料庫只存雜湊、只會在產生當下顯示一次
- **第一次建立管理者／管理者自己忘記密碼**：在伺服器上執行 `node scripts/create-link.mjs <email>`（自建版雙擊 `web/selfhost/create-link.bat`）。沒有帳號就產生「建立帳號」連結，已有帳號就產生「重設密碼」連結；不需要寄信。沒設定 `ADMIN_EMAILS` 時，第一個建立的帳號自動是管理者
- 注意：管理者可以幫任何人產生重設連結，等於可以取得該帳號的存取權；全站管理者請只給信任的人（見「AI 使用管理」的 `ADMIN_EMAILS`）
- `REGISTRATION=invite` 可讓預設變成不開放自行註冊；管理頁的設定優先

## AI 使用管理（管理者）

AI 助理與週報的費用都記在你的 Claude API 帳號，所以「誰能用、每天幾次」由**全站管理者**決定（專案擁有者只管自己的專案，不是全站管理者）。

- **誰是管理者**：設定了 `ADMIN_EMAILS`（逗號分隔）就只有這些 Email；沒設定時，最早註冊的使用者是管理者
- **管理頁** `/admin/ai`（右上角「AI 管理」，手機版在「帳號設定」頁）：
  - 全站預設：新使用者預設開放或禁用、每人每天幾次（0＝不限）
  - 每位使用者個別設定：權限（依預設／開放／禁用）、每天次數（留空＝依預設）
  - 今天與最近 7 天的用量
- 計次：AI 助理每問一次、手動產生一份週報各算 1 次；系統自動執行的對話摘要與每週自動週報不算
- 用完回 429、未開放回 403；使用者在 AI 助理下方看得到「今天還可以問 N 次」，用完或被禁用時輸入框會停用
- 管理者本人不受限制；計次是資料庫原子更新，同時送出多個請求也不會超過上限
- 用量依 `REMINDER_TZ` 時區的午夜重新計算
- **模型**：預設 Claude Sonnet 5.5（價格約 Opus 5.5 的一半）；要換設定 `AI_MODEL`（例如 `claude-opus-5-5`）
- 環境變數：`ADMIN_EMAILS`、`AI_DEFAULT_DAILY_LIMIT`（全站預設的初始值，預設 20；管理頁改過就以管理頁為準）、`AI_MODEL`

## AI Agent 設計
- 以**目前登入者的權限**執行：只看得到自己的專案，檢視者無法提出修改
- AI 提出的動作只有提出者本人能確認，確認時會**再檢查一次權限**（避免提出後被降級）

### 串流回覆
- `POST /api/agent` 回傳 NDJSON（`application/x-ndjson`），每行一個事件：
  `turn`（新一輪）、`text`（文字片段）、`tool`（正在呼叫的工具）、`proposal`（AI 提案）、`retry`、`error`、`done`
- 權限與參數錯誤在串流開始前檢查，照常回 4xx
- 連線中斷會自動重試該輪（最多連續 2 次，已完成的工具不會重跑）；前端可按「停止」，後端隨即中止 Claude 請求
- 未使用 Message Threads（`thread: false`）：每次請求都送完整對話，重試較單純，也不受 Threads 不支援 ZDR 的限制

### 對話紀錄
- 每段對話屬於「一位使用者＋一個專案」，只有本人看得到；被移出專案後就讀不到
- 前端只送新訊息（`{ projectId, conversationId?, message }`），歷史由伺服器從資料庫讀取，避免偽造 AI 回覆
- 單則訊息上限 4000 字
- **長對話自動摘要**：尚未摘要的訊息超過 30 則或 6 萬字時，把較舊的部分（連同舊摘要）濃縮成新摘要，只保留最近 10 則原文
  - 回覆送出後才在背景執行（Next.js `after()`），使用者不用多等；用 low effort 降低成本
  - 摘要以資料區塊放在對話開頭，**不放進 system prompt**，避免使用者內容取得系統指令權限
  - 原始訊息全部保留在資料庫，畫面上標示「以上 N 則已自動摘要」並可展開查看
  - 摘要失敗不影響聊天，下次再試；另有 40 則的保底上限
- AI 提案綁在對應的回覆上，重新整理後確認按鈕與狀態都還在；回覆被停止或出錯時也會保存已產生的部分

### Markdown
- `react-markdown` + `remark-gfm`（表格、清單、刪除線）；不渲染原始 HTML、會過濾 `javascript:` 連結，AI 輸出無法注入腳本
- **讀取工具**（直接執行）：`list_projects`、`list_members`、`list_tasks`、`get_task`（描述、留言、活動紀錄）
- **寫入工具**（只提出，需確認）：`propose_create_task`、`propose_update_task`、`propose_add_checklist`
  → 存成 `PendingAction`，側欄顯示「確認 / 拒絕」按鈕
- 新增能力：在 `agent.ts` 加一個 `betaZodTool` 即可

## 待辦
- [x] 登入與權限
- [x] 忘記密碼 / Email 驗證
- [x] Google 登入
- [x] 已登入時修改密碼、修改 Email
- [x] 登入嘗試次數限制（防暴力破解）
- [x] 任務詳情、留言、活動紀錄
- [x] 站內通知與 Email 通知
- [x] 留言 @提及
- [x] 截止日提醒
- [x] 看板搜尋篩選、我的任務
- [x] 任務檢查清單（含 AI 拆步驟）
- [x] AI 專案週報
- [x] 任務附件
- [x] 每週自動週報
- [x] 專案儀表板
- [x] 手機版畫面（390px 寬不會左右捲動、任務欄位排在標題下方）
- [x] 自建部署（Windows＋Docker Desktop＋Tailscale Funnel）
- [x] AI 使用管理（權限、每人每天次數）、模型改用 Sonnet 5.5
- [x] 管理者邀請／重設密碼連結（不需寄信）、自行註冊開關
- [x] AI 回覆串流（streaming）
- [x] AI 回覆的 Markdown 排版
- [x] 對話紀錄
- [x] 長對話自動摘要
- [x] 排程 Agent（每日風險提醒）、專案設定（改名、描述、刪除）
- [x] 包成 MCP server（個人存取金鑰、唯讀／可修改）
- [x] 匯出（CSV／JSON 備份）與匯入（CSV 預覽後匯入）
- [x] 看板拖曳排序與批次操作、專案行事曆、iCal 行事曆訂閱
- [x] 外部通知（Discord／Slack／LINE／Webhook）
- [x] 重複任務、標籤、任務相依（前置任務）、關注任務
- [x] 專案動態、全站搜尋、首頁專案總覽、鍵盤快速鍵
- [x] 複製任務與專案範本、公開唯讀分享連結
- [x] 管理者系統狀態頁（排程心跳、寄信測試）、`reset.bat` 全部重來
- [x] 升級安全：用第一版資料庫驗證 `prisma db push` 不需要 `--accept-data-loss`

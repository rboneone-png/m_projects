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
cp .env.example .env   # 填入 ANTHROPIC_API_KEY
npm run db:setup       # 建表 + 範例資料
npm run dev            # http://localhost:3000
```

## 結構
```
web/
  prisma/schema.prisma        資料模型：Member / Project / Task / PendingAction
  prisma/seed.ts              範例資料
  src/app/page.tsx            專案列表
  src/app/projects/[id]/      看板 + AI 助理側欄
  src/app/api/                REST API（projects、tasks、agent、actions）
  src/lib/agent/agent.ts      AI Agent：系統提示 + 工具定義
  src/lib/agent/actions.ts    AI 提出的動作，使用者確認後才執行
```

## AI Agent 設計
- **讀取工具**（直接執行）：`list_projects`、`list_members`、`list_tasks`
- **寫入工具**（只提出，需確認）：`propose_create_task`、`propose_update_task`
  → 存成 `PendingAction`，側欄顯示「確認 / 拒絕」按鈕
- 新增能力：在 `agent.ts` 加一個 `betaZodTool` 即可

## 待辦
- [ ] 登入與權限（例如 NextAuth / Supabase Auth）
- [ ] 任務詳情、留言、活動紀錄
- [ ] AI 回覆串流（streaming）
- [ ] 排程 Agent（每日風險報告）
- [ ] 包成 MCP server

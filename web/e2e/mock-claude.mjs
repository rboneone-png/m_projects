// 模擬 Claude Messages API，只供 E2E 測試使用（不會呼叫真正的 Claude）。
// - 串流請求：第一輪回「我先查一下。」＋呼叫工具；收到工具結果後逐段串流文字
// - 非串流請求（對話摘要）：回傳固定格式的摘要
// 每個請求的重點寫進 MOCK_LOG（JSON 一行一筆），測試用來檢查送出的內容。
//
// 使用者訊息中的關鍵字可控制行為：
//   新增      → 呼叫 propose_create_task
//   MD        → 回 Markdown 範例（含表格與惡意 HTML，用來測試防注入）
//   SLOW      → 每段間隔 1 秒（測試中途停止）
//   BREAK     → 第一次在串流途中斷線（測試自動重試）
//   FAILSUM   → 摘要請求回 500（測試摘要失敗）
// 週報請求（內容含 <project_data>）：回固定格式的週報；專案名稱含 FAILREPORT → 500、REFUSE → 拒答
import http from "node:http";
import fs from "node:fs";

const PORT = Number(process.env.MOCK_PORT ?? 4010);
const LOG = process.env.MOCK_LOG ?? "e2e/.tmp/mock.log";
const brokenOnce = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => fs.appendFileSync(LOG, JSON.stringify(o) + "\n");
const text = (m) => (typeof m.content === "string" ? m.content : null);

function handleSummary(p, res) {
  const input = p.messages[0].content;
  if (input.includes("FAILSUM")) {
    log({ summaryReq: true, failed: true });
    res.writeHead(500, { "content-type": "application/json" });
    return res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "mock failure" } }));
  }
  const n = (input.match(/^\[(使用者|AI 助理)\]/gm) || []).length;
  const hadPrev = input.includes("<previous_summary>");
  log({
    summaryReq: true,
    model: p.model,
    n,
    hadPrev,
    closeTags: (input.match(/<\/transcript>/g) || []).length,
    effort: p.output_config?.effort,
    fallbacks: p.fallbacks,
  });
  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      id: "msg_summary",
      type: "message",
      role: "assistant",
      model: p.model,
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
      content: [{ type: "text", text: `- 摘要第 ${hadPrev ? 2 : 1} 版：涵蓋 ${n} 則訊息\n- 使用者想追蹤「建立登入頁」` }],
    }),
  );
}

function handleReport(p, res) {
  const input = p.messages[0].content;
  const json = input.slice(input.indexOf("<project_data>") + 14, input.lastIndexOf("</project_data>"));
  const data = JSON.parse(json);
  const risk = input.includes("請撰寫今日風險提醒");
  log({
    reportReq: true,
    kind: risk ? "risk" : "weekly",
    model: p.model,
    stats: data.stats,
    overdueTitles: data.overdue.map((t) => t.title),
    closeTags: (input.match(/<\/project_data>/g) || []).length,
    effort: p.output_config?.effort,
    fallbacks: p.fallbacks,
  });
  const name = data.project.name;
  if (name.includes("FAILREPORT")) {
    res.writeHead(500, { "content-type": "application/json" });
    return res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "mock failure" } }));
  }
  const refused = name.includes("REFUSE");
  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      id: "msg_report",
      type: "message",
      role: "assistant",
      model: p.model,
      stop_reason: refused ? "refusal" : "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 10 },
      content: refused
        ? []
        : risk
          ? [{ type: "text", text: `## 今日風險\n- 逾期 ${data.stats.overdue} 項\n- 需要處理：${data.overdue.map((t) => t.title).join("、")}` }]
          : [{ type: "text", text: `## 本週重點\n- 完成 ${data.stats.completedThisWeek} 個任務\n\n## 風險與阻礙\n- 逾期 ${data.stats.overdue} 個\n\n<script>alert(1)</script>` }],
    }),
  );
}

async function handleStream(p, res) {
  const last = p.messages.at(-1);
  const toolResult = Array.isArray(last.content) && last.content.find((b) => b.type === "tool_result");
  const userText = [...p.messages].reverse().find((m) => m.role === "user" && text(m))?.content ?? "";
  const projectId = (JSON.stringify(p.system ?? "").match(/專案 ([a-z0-9]+) 的頁面/) || [])[1];

  log({
    stream: true,
    model: p.model,
    eager: p.tools.every((t) => t.eager_input_streaming === true),
    fallbacks: p.fallbacks,
    thread: "thread" in p,
    toolResult: toolResult ? JSON.stringify(toolResult.content).slice(0, 200) : null,
    sysSummary: JSON.stringify(p.system ?? "").includes("摘要第"),
    msgs: p.messages.map((m) => (text(m) ?? "[blocks]").slice(0, 200)),
    roles: p.messages.map((m) => m.role[0]).join(""),
  });

  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  send("message_start", {
    message: {
      id: `msg_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: p.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 1 },
    },
  });

  if (toolResult) {
    const chunks = userText.includes("MD")
      ? [
          "## 風險\n\n| 任務 | 狀態 |\n|---|---|\n| 建立登入頁 | **逾期** |\n\n",
          "- [危險連結](javascript:alert(1))\n",
          '- <img src=x onerror="window.__xss=1">\n',
          "<script>window.__xss=2</script>",
        ]
      : ["## 重點\n", "- 「建立登入頁」", "已逾期\n", "- Amy 手上有 ", "2 個高優先任務"];
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    for (const [i, t] of chunks.entries()) {
      if (userText.includes("BREAK") && i === 2 && !brokenOnce.has(userText)) {
        brokenOnce.add(userText);
        return res.destroy(); // 模擬連線中斷
      }
      send("content_block_delta", { index: 0, delta: { type: "text_delta", text: t } });
      await sleep(userText.includes("SLOW") ? 1000 : 150);
    }
    send("content_block_stop", { index: 0 });
    send("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } });
  } else {
    const create = userText.includes("新增");
    const name = create ? "propose_create_task" : "list_tasks";
    const input = JSON.stringify(create ? { projectId, title: "寫 API 文件" } : { projectId });
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text: "我先查一下。" } });
    send("content_block_stop", { index: 0 });
    send("content_block_start", { index: 1, content_block: { type: "tool_use", id: `toolu_${Date.now()}`, name, input: {} } });
    for (let i = 0; i < input.length; i += 10)
      send("content_block_delta", { index: 1, delta: { type: "input_json_delta", partial_json: input.slice(i, i + 10) } });
    send("content_block_stop", { index: 1 });
    send("message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } });
  }
  send("message_stop", {});
  res.end();
}

http
  .createServer(async (req, res) => {
    // Playwright 用來確認伺服器已啟動
    if (req.method === "GET") return res.end("ok");
    let body = "";
    for await (const c of req) body += c;
    const p = JSON.parse(body);
    if (!p.stream && JSON.stringify(p.messages).includes("<project_data>")) return handleReport(p, res);
    if (!p.stream) return handleSummary(p, res);
    return handleStream(p, res);
  })
  .listen(PORT, () => console.log(`mock claude listening on ${PORT}`));

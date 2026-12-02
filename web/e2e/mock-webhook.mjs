// 模擬外部通知的接收端（Discord／Slack／LINE／自訂 Webhook），只供 E2E 測試使用。
// 每個請求寫進 MOCK_WEBHOOK_LOG（一行一筆 JSON：path、headers、body）。
// 路徑含 /fail → 回 500；含 /redirect → 回 302；其他回 204（LINE 回 200）。
import http from "node:http";
import fs from "node:fs";

const PORT = Number(process.env.MOCK_WEBHOOK_PORT ?? 4014);
const LOG = process.env.MOCK_WEBHOOK_LOG ?? "e2e/.tmp/webhook.log";

http
  .createServer((req, res) => {
    if (req.url === "/health") return res.end("ok");
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let parsed = null;
      try {
        parsed = JSON.parse(body);
      } catch {}
      fs.appendFileSync(LOG, JSON.stringify({ path: req.url, authorization: req.headers.authorization ?? null, body: parsed }) + "\n");
      if (req.url.includes("/fail")) return res.writeHead(500).end("boom");
      if (req.url.includes("/redirect")) return res.writeHead(302, { location: "http://localhost:4014/api/webhooks/redirected" }).end();
      res.writeHead(req.url.startsWith("/line") ? 200 : 204).end(req.url.startsWith("/line") ? "{}" : undefined);
    });
  })
  .listen(PORT, () => console.log(`mock webhook on ${PORT}`));

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateBearer } from "@/lib/apiTokens";
import { buildMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 1_000_000;
const json = (status: number, message: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/**
 * MCP（Streamable HTTP，無狀態）端點：POST /api/mcp，標頭 `Authorization: Bearer mpk_…`。
 * 金鑰在帳號設定建立；沒有金鑰、金鑰錯誤或已撤銷一律 401。
 */
export async function POST(req: Request) {
  const auth = await authenticateBearer(req.headers.get("authorization"));
  if (!auth)
    return json(401, "未授權：請在「帳號設定」建立存取金鑰，並以 Authorization: Bearer <金鑰> 送出", {
      "WWW-Authenticate": 'Bearer realm="m-projects"',
    });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json(413, "請求太大");

  const server = buildMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

// 無狀態：不提供伺服器主動推送的串流，也沒有 session 可以刪除
const notAllowed = () => json(405, "此端點只接受 POST", { Allow: "POST" });
export const GET = notAllowed;
export const DELETE = notAllowed;

import { getCurrentUser } from "@/lib/auth";
import { findLauncher, launcherReg } from "@/lib/launchers";

type Ctx = { params: Promise<{ id: string }> };

// 下載「本機啟動」設定檔（.reg）：登入的人都能下載；在自己的電腦雙擊一次、按「是」即可
export async function GET(_req: Request, { params }: Ctx) {
  if (!(await getCurrentUser())) return new Response("未登入", { status: 401 });
  const l = findLauncher((await params).id);
  if (!l) return new Response("Not found", { status: 404 });
  let body: Buffer;
  try {
    body = launcherReg(l);
  } catch {
    return new Response("設定錯誤：程式路徑不合法", { status: 500 });
  }
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${l.scheme}-setup.reg"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

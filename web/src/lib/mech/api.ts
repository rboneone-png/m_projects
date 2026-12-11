import "server-only";
import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { GateError } from "./service";
import { requireMechProject } from "./access";
import type { CurrentUser } from "@/lib/auth";

/**
 * 機構專案 API 包裝：登入即可使用；關卡未通過回 409 並附上缺少的項目。
 * 路徑是 /api/mech/projects/{id}/… 的一律先檢查這個人看不看得到該專案（只有管理者與專案相關的人；其他人當作 404）。
 */
export function withMech<C>(handler: (user: CurrentUser, req: Request, ctx: C) => Promise<Response>) {
  return withUser<C>(async (user, req, ctx) => {
    try {
      const id = ((await (ctx as { params?: Promise<{ id?: string }> } | undefined)?.params) ?? {}).id;
      if (id && new URL(req.url).pathname.startsWith("/api/mech/projects/")) await requireMechProject(user, id);
      return await handler(user, req, ctx);
    } catch (e) {
      if (e instanceof GateError) return NextResponse.json({ error: e.message, unmet: e.unmetItems }, { status: 409 });
      throw e;
    }
  });
}

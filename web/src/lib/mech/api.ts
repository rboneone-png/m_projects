import "server-only";
import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { GateError } from "./service";
import type { CurrentUser } from "@/lib/auth";

/** 機構件 API 包裝：登入即可使用；關卡未通過回 409 並附上缺少的項目 */
export function withMech<C>(handler: (user: CurrentUser, req: Request, ctx: C) => Promise<Response>) {
  return withUser<C>(async (user, req, ctx) => {
    try {
      return await handler(user, req, ctx);
    } catch (e) {
      if (e instanceof GateError) return NextResponse.json({ error: e.message, unmet: e.unmetItems }, { status: 409 });
      throw e;
    }
  });
}

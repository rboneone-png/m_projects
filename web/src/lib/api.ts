import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { z } from "zod/v4";
import { PermissionError } from "@/lib/permissions";
import { TaskInputError } from "@/lib/tasks";

/** 包裝 API handler：未登入回 401，PermissionError 轉成對應狀態碼，輸入格式錯誤回 400。 */
export function withUser<C>(handler: (user: CurrentUser, req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });
    try {
      return await handler(user, req, ctx);
    } catch (e) {
      if (e instanceof PermissionError) return NextResponse.json({ error: e.message }, { status: e.status });
      // 輸入格式錯誤一律回 400，訊息取第一個問題
      if (e instanceof z.ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "輸入格式不正確" }, { status: 400 });
      if (e instanceof TaskInputError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

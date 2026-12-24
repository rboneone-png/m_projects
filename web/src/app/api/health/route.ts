import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 健康檢查（給 Fly.io 等平台用）：確認資料庫可以連線。不需登入、不回傳任何資料。 */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, version: process.env.APP_VERSION ?? "dev" });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { PermissionError } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

// 刪除產業：只有管理者；已經選了這個產業的專案保留原本的文字，不會被清掉
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await requireAdmin(user);
  const { id } = await params;
  const row = await db.industry.findUnique({ where: { id } });
  if (!row) throw new PermissionError("找不到這個產業", 404);
  await db.industry.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});

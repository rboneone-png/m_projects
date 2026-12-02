import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string; viewId: string }> };

// 刪除自己的檢視（別人的或不存在的一律 404）
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id, viewId } = await params;
  await requireRole(user.id, id, "viewer");
  const r = await db.savedView.deleteMany({ where: { id: viewId, userId: user.id, projectId: id } });
  if (r.count === 0) return NextResponse.json({ error: "找不到這個檢視" }, { status: 404 });
  return NextResponse.json({ ok: true });
});

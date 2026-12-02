import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { listViews, saveView } from "@/lib/savedViews";

type Ctx = { params: Promise<{ id: string }> };

// 我在這個專案儲存的篩選檢視（成員都能用，包含檢視者；只有自己看得到）
export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  return NextResponse.json({ views: await listViews(user.id, id) });
});

// 儲存目前的篩選；同名會覆蓋
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "viewer");
  return NextResponse.json(await saveView(user.id, id, await readJson(req)), { status: 201 });
});

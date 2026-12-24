import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { deleteDesign, isTool } from "@/lib/toolDesigns";

type Ctx = { params: Promise<{ tool: string; id: string }> };

// 刪除：建立者或專案擁有者
export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { tool, id } = await params;
  if (!isTool(tool)) throw new PermissionError("找不到工具", 404);
  await deleteDesign(user.id, tool, id);
  return NextResponse.json({ ok: true });
});

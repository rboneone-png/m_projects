import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { attachmentKeys } from "@/lib/attachments";
import { deleteFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  const role = await requireRole(user.id, id, "viewer");
  const project = await db.project.findUnique({
    where: { id },
    include: {
      tasks: { include: { assignee: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  return NextResponse.json({ ...project, myRole: role });
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const keys = await attachmentKeys({ task: { projectId: id } });
  await db.project.delete({ where: { id } });
  await deleteFiles(keys); // 資料刪除成功後再清附件檔案
  return NextResponse.json({ ok: true });
});

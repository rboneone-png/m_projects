import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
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

// 專案設定（擁有者）：目前只有「每週自動週報」
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const { weeklyReport } = z.object({ weeklyReport: z.boolean() }).strict().parse(await readJson(req));
  const p = await db.project.update({ where: { id }, data: { weeklyReport }, select: { id: true, weeklyReport: true } });
  return NextResponse.json(p);
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const keys = await attachmentKeys({ task: { projectId: id } });
  await db.project.delete({ where: { id } });
  await deleteFiles(keys); // 資料刪除成功後再清附件檔案
  return NextResponse.json({ ok: true });
});

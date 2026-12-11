import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { attachmentKeys } from "@/lib/attachments";
import { deleteFiles } from "@/lib/storage";
import { COLOR_KEYS } from "@/lib/projectColors";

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

const Patch = z
  .object({
    name: z.string().trim().min(1, "專案名稱不能是空的").max(100, "專案名稱最多 100 字"),
    description: z.string().trim().max(1000, "描述最多 1000 字"),
    industry: z.string().trim().max(60),
    weeklyReport: z.boolean(),
    dailyRisk: z.boolean(),
    archived: z.boolean(),
    color: z.enum(COLOR_KEYS).nullable(),
    wipLimit: z.number().int("上限要是整數").min(1, "上限至少 1").max(999, "上限最多 999").nullable(),
  })
  .partial()
  .strict();

// 專案設定（擁有者）：名稱、描述、每週自動週報、每日風險提醒、封存（archived）；欄位沒給就不變
export const PATCH = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "owner");
  const { archived, ...rest } = Patch.parse(await readJson(req));
  if (rest.industry && !(await db.industry.findUnique({ where: { name: rest.industry }, select: { id: true } }))) return NextResponse.json({ error: "沒有這個產業，請從清單選擇" }, { status: 400 });
  const current = await db.project.findUniqueOrThrow({ where: { id }, select: { archivedAt: true } });
  const p = await db.project.update({
    where: { id },
    // 封存：記下時間（已經封存就維持原時間）；取消封存：清空
    data: { ...rest, ...(archived === undefined ? {} : { archivedAt: archived ? (current.archivedAt ?? new Date()) : null }) },
    select: { id: true, name: true, description: true, industry: true, weeklyReport: true, dailyRisk: true, archivedAt: true, wipLimit: true, color: true },
  });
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

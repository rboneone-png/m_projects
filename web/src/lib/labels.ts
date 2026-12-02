import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { PermissionError } from "@/lib/permissions";
import { LABEL_COLORS } from "@/lib/labelColors";

export const MAX_LABELS_PER_PROJECT = 30;
export const MAX_LABELS_PER_TASK = 5;

export const LabelInput = z
  .object({
    name: z.string().trim().min(1, "標籤名稱不能是空的").max(30, "標籤名稱最多 30 字"),
    color: z.enum(LABEL_COLORS),
  })
  .strict();
export const LabelPatch = LabelInput.partial().strict();

const SELECT = { id: true, name: true, color: true } as const;

export const listLabels = (projectId: string) => db.label.findMany({ where: { projectId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: SELECT });

/** 輸入不合格（API 會回 400） */
const bad = (message: string) => new z.ZodError([{ code: "custom", message, path: [], input: undefined }]);
const dupError = (e: unknown) => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw bad("這個專案已經有同名的標籤");
  throw e;
};

export async function createLabel(projectId: string, input: z.infer<typeof LabelInput>) {
  if ((await db.label.count({ where: { projectId } })) >= MAX_LABELS_PER_PROJECT) throw bad(`每個專案最多 ${MAX_LABELS_PER_PROJECT} 個標籤`);
  return db.label.create({ data: { projectId, ...input }, select: SELECT }).catch(dupError);
}

async function inProject(projectId: string, labelId: string) {
  const l = await db.label.findFirst({ where: { id: labelId, projectId }, select: { id: true } });
  if (!l) throw new PermissionError("找不到標籤", 404);
}

export async function updateLabel(projectId: string, labelId: string, patch: z.infer<typeof LabelPatch>) {
  await inProject(projectId, labelId);
  return db.label.update({ where: { id: labelId }, data: patch, select: SELECT }).catch(dupError);
}

export async function deleteLabel(projectId: string, labelId: string) {
  await inProject(projectId, labelId);
  await db.label.delete({ where: { id: labelId } });
}

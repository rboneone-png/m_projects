import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { requireMechProject } from "@/lib/mech/access";
import { withMech } from "@/lib/mech/api";
import { addMechLog, mechToday } from "@/lib/mech/service";
import { CHANGE_CHECKS, CHANGE_TYPES } from "@/lib/mech/defaults";
import { CHANGE_STATUSES } from "@/lib/mech/change";

type Ctx = { params: Promise<{ id: string }> };
const Patch = z
  .object({
    ctype: z.enum(CHANGE_TYPES as [string, ...string[]]).or(z.literal("")),
    status: z.enum(CHANGE_STATUSES),
    approver: z.string().trim().max(60),
    ck: z.array(z.boolean()).length(CHANGE_CHECKS.length, "確認項目數量不對"),
  })
  .partial()
  .strict();

export const PATCH = withMech<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const cur = await db.mechChange.findUnique({ where: { id } });
  if (!cur) throw new PermissionError("找不到這張變更單", 404);
  await requireMechProject(user, cur.projectId);
  const { ck, ...rest } = Patch.parse(await readJson(req));
  const data: Record<string, unknown> = { ...rest };
  if (ck) data.ck = JSON.stringify(ck);
  if (rest.status && rest.status !== cur.status) data.adate = rest.status === "待核准" ? "" : mechToday();
  await db.mechChange.update({ where: { id }, data });
  if (rest.status && rest.status !== cur.status) await addMechLog(cur.projectId, `變更申請 ${cur.no} ${cur.status} → ${rest.status}${rest.approver || cur.approver ? `（${rest.approver ?? cur.approver}）` : ""}`, user.name);
  return NextResponse.json({ ok: true });
});

export const DELETE = withMech<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  const cur = await db.mechChange.findUnique({ where: { id } });
  if (!cur) throw new PermissionError("找不到這張變更單", 404);
  await requireMechProject(user, cur.projectId);
  await db.mechChange.delete({ where: { id } });
  await addMechLog(cur.projectId, `刪除變更申請 ${cur.no}`, user.name);
  return NextResponse.json({ ok: true });
});

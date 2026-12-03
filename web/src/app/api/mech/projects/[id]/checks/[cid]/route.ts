import { TaskInputError } from "@/lib/tasks";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { withMech } from "@/lib/mech/api";
import { loadSettings } from "@/lib/mech/settings";

type Ctx = { params: Promise<{ id: string; cid: string }> };
const Patch = z.object({ done: z.boolean(), ev: z.string().max(500, "證據最多 500 字") }).partial().strict();

// 勾選完成／填寫證據。需要證據時，沒有證據不能勾選完成（取消勾選不受限）
export const PATCH = withMech<Ctx>(async (_user, req, { params }) => {
  const { id, cid } = await params;
  const cur = await db.mechCheck.findFirst({ where: { id: cid, projectId: id } });
  if (!cur) throw new PermissionError("找不到這個確認項目", 404);
  const data = Patch.parse(await readJson(req));
  const ev = (data.ev ?? cur.ev).trim();
  if (data.done === true && (await loadSettings()).needEv && !ev) throw new TaskInputError("請先填寫證據，才能勾選完成");
  await db.mechCheck.update({ where: { id: cid }, data: { ...data, ...(data.ev !== undefined ? { ev } : {}) } });
  return NextResponse.json({ ok: true });
});

export const DELETE = withMech<Ctx>(async (_user, _req, { params }) => {
  const { id, cid } = await params;
  const cur = await db.mechCheck.findFirst({ where: { id: cid, projectId: id } });
  if (!cur) throw new PermissionError("找不到這個確認項目", 404);
  if (cur.grp !== "自訂") throw new TaskInputError("只能刪除自訂的確認項目");
  await db.mechCheck.delete({ where: { id: cid } });
  return NextResponse.json({ ok: true });
});

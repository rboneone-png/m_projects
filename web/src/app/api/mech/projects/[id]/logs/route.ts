import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { addMechLog, getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ text: z.string().trim().min(1, "紀錄內容不能是空的").max(500, "紀錄最多 500 字") }).strict();

// 手動新增一筆紀錄（例如會議結論、客戶來電）
export const POST = withMech<Ctx>(async (user, req, { params }) => {
  const p = await getMechProject((await params).id);
  const { text } = Body.parse(await readJson(req));
  await addMechLog(p.id, `📝 ${text}`, user.name);
  return NextResponse.json({ ok: true }, { status: 201 });
});

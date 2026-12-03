import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";

const Body = z.object({ name: z.string().trim().min(1, "請填姓名").max(60), dept: z.string().trim().max(30).default("") }).strict();

export const POST = withMech(async (_user, req) => {
  const b = Body.parse(await readJson(req));
  if (await db.mechPerson.findUnique({ where: { name: b.name }, select: { id: true } })) return NextResponse.json({ error: "已經有這個人員" }, { status: 409 });
  const p = await db.mechPerson.create({ data: b });
  return NextResponse.json({ id: p.id }, { status: 201 });
});

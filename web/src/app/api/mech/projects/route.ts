import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { readJson } from "@/lib/api";
import { withMech } from "@/lib/mech/api";
import { ensureMechPeople } from "@/lib/mech/service";
import { createMechProject, nextMechCode } from "@/lib/mech/data";
import { GRADES } from "@/lib/mech/gate";

const date = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式要是 YYYY-MM-DD");
const NewProject = z
  .object({
    code: z.string().trim().max(40).optional(),
    name: z.string().trim().min(1, "專案名稱不能是空的").max(200, "專案名稱最多 200 字"),
    grade: z.enum(GRADES).default("B"),
    pm: z.string().trim().max(60).default(""),
    owner: z.string().trim().max(60).default(""),
    start: date.default(""),
    due: date.default(""),
  })
  .strict();

export const POST = withMech(async (user, req) => {
  const { code, ...rest } = NewProject.parse(await readJson(req));
  const finalCode = code || (await nextMechCode());
  if (await db.mechProject.findUnique({ where: { code: finalCode }, select: { id: true } })) {
    return NextResponse.json({ error: "這個專案編號已存在，請換一個" }, { status: 409 });
  }
  await ensureMechPeople([rest.pm, rest.owner]);
  const p = await createMechProject({ code: finalCode, ...rest }, user.name);
  return NextResponse.json({ id: p.id, code: p.code }, { status: 201 });
});

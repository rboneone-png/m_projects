import { NextResponse } from "next/server";
import { withMech } from "@/lib/mech/api";
import { createMechProject, nextMechCode } from "@/lib/mech/data";
import { addMechLog, getMechProject } from "@/lib/mech/service";

type Ctx = { params: Promise<{ id: string }> };

// 複製專案：基本資料照抄、檢核項目依目前模板重新產生（不複製勾選、簽核與變更）
export const POST = withMech<Ctx>(async (user, _req, { params }) => {
  const src = await getMechProject((await params).id);
  const p = await createMechProject({ code: await nextMechCode(), name: `${src.name}（複製）`.slice(0, 200), grade: src.grade, pm: src.pm, owner: src.owner, start: src.start, due: src.due }, user.name, user.id);
  await addMechLog(p.id, `由 ${src.code} 複製建立`, user.name);
  return NextResponse.json({ id: p.id, code: p.code }, { status: 201 });
});

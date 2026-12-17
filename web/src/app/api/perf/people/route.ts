import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { requirePerf } from "@/lib/perf";

// 建立評核時選人用：績效管理者看得到所有使用者的姓名
export const GET = withUser(async (user) => {
  await requirePerf(user, "manager");
  return NextResponse.json(await db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }));
});

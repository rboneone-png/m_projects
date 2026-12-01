import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  const { projectId, title } = await req.json();
  if (!projectId || !title) return NextResponse.json({ error: "projectId、title 必填" }, { status: 400 });
  return NextResponse.json(await db.task.create({ data: { projectId, title } }));
}

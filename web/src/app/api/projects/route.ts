import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  return NextResponse.json(await db.project.findMany({ orderBy: { createdAt: "desc" } }));
}

export async function POST(req: Request) {
  const { name, description } = await req.json();
  if (!name) return NextResponse.json({ error: "name 必填" }, { status: 400 });
  return NextResponse.json(await db.project.create({ data: { name, description: description ?? "" } }));
}

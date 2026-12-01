import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { executeAction } from "@/lib/agent/actions";

// body: { decision: "approve" | "reject" }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { decision } = await req.json();
  try {
    if (decision === "approve") return NextResponse.json(await executeAction(id));
    return NextResponse.json(
      await db.pendingAction.update({ where: { id, status: "pending" }, data: { status: "rejected" } }),
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

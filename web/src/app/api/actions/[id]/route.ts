import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { executeAction, rejectAction } from "@/lib/agent/actions";

type Ctx = { params: Promise<{ id: string }> };

// body: { decision: "approve" | "reject" }
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  const { decision } = await readJson(req);
  if (decision === "approve") return NextResponse.json(await executeAction(id, user.id));
  if (decision === "reject") return NextResponse.json(await rejectAction(id, user.id));
  return NextResponse.json({ error: "decision 不正確" }, { status: 400 });
});

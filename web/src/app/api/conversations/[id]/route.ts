import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withUser } from "@/lib/api";
import { getConversationDetail, getOwnConversation } from "@/lib/conversations";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await getConversationDetail(user.id, id));
});

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  const { id } = await params;
  await getOwnConversation(user.id, id);
  await db.conversation.delete({ where: { id } });
  return NextResponse.json({ ok: true });
});

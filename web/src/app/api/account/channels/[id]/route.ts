import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { deleteChannel } from "@/lib/channels";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withUser<Ctx>(async (user, _req, { params }) => {
  await deleteChannel(user.id, (await params).id);
  return NextResponse.json({ ok: true });
});

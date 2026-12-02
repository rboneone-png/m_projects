import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { isRegistrationOpen, setRegistrationOpen } from "@/lib/registration";

export const GET = withUser(async (user) => {
  await requireAdmin(user);
  return NextResponse.json({ open: await isRegistrationOpen() });
});

// 開放或關閉自行註冊：{ open: boolean }
export const PATCH = withUser(async (user, req) => {
  await requireAdmin(user);
  const { open } = z.object({ open: z.boolean() }).strict().parse(await readJson(req));
  await setRegistrationOpen(open);
  return NextResponse.json({ open });
});

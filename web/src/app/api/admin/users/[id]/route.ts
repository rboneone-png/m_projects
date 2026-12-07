import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { deleteUserByAdmin, updateUserByAdmin, withAdminUsers } from "@/lib/adminUsers";

type Ctx = { params: Promise<{ id: string }> };
const Patch = z
  .object({
    name: z.string().trim().min(1, "請填寫姓名").max(100, "姓名最多 100 字").optional(),
    email: z.string().trim().toLowerCase().max(254).regex(/^\S+@\S+\.\S+$/, "請填寫有效的 Email").optional(),
    role: z.enum(["admin", "user"]).optional(),
    jobFunction: z.string().trim().max(40, "職能最多 40 字").optional(),
  })
  .strict();

export const PATCH = withAdminUsers<Ctx>(async (user, req, { params }) => {
  const patch = Patch.parse(await readJson(req));
  return NextResponse.json(await updateUserByAdmin(user.id, (await params).id, patch));
});

export const DELETE = withAdminUsers<Ctx>(async (user, _req, { params }) => {
  await deleteUserByAdmin(user.id, (await params).id);
  return NextResponse.json({ ok: true });
});

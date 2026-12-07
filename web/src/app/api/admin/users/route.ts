import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson } from "@/lib/api";
import { createUserByAdmin, withAdminUsers } from "@/lib/adminUsers";

const Body = z
  .object({
    name: z.string().trim().min(1, "請填寫姓名").max(100, "姓名最多 100 字"),
    email: z.string().trim().toLowerCase().max(254).regex(/^\S+@\S+\.\S+$/, "請填寫有效的 Email"),
    role: z.enum(["admin", "user"]).default("user"),
    jobFunction: z.string().trim().max(40, "職能最多 40 字").optional(),
    password: z.string().min(8, "密碼至少 8 個字").max(200, "密碼太長").optional(),
  })
  .strict();

// 管理者直接新增使用者；沒填密碼就之後用「產生重設連結」交給對方設定
export const POST = withAdminUsers(async (_user, req) => {
  const u = await createUserByAdmin(Body.parse(await readJson(req)));
  return NextResponse.json(u, { status: 201 });
});

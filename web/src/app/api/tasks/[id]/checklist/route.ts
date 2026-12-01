import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireTaskRole } from "@/lib/permissions";
import { addItems } from "@/lib/checklist";

type Ctx = { params: Promise<{ id: string }> };

// 新增檢查清單項目：{ text } 或 { items: [...] }；需要編輯權限
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireTaskRole(user.id, id, "editor");
  const body = z.union([z.object({ text: z.string() }).strict(), z.object({ items: z.array(z.string()) }).strict()]).parse(await readJson(req));
  const items = await addItems(id, "text" in body ? [body.text] : body.items, { userId: user.id });
  return NextResponse.json({ items });
});

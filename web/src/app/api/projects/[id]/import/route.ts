import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { requireRole } from "@/lib/permissions";
import { importTasks, previewImport } from "@/lib/importTasks";
import { IMPORT_LIMITS } from "@/lib/csv";
import { allowAttempt, waitMessage } from "@/lib/rateLimit";

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 60;

const Body = z.object({ csv: z.string().min(1, "沒有內容").max(IMPORT_LIMITS.csvChars, "檔案太大（上限約 1 MB）"), dryRun: z.boolean().optional() }).strict();

// 匯入任務（CSV 文字）：dryRun=true 只預覽不寫入。編輯者以上；實際匯入每人每小時 20 次
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const { id } = await params;
  await requireRole(user.id, id, "editor");
  const body = Body.parse(await readJson(req));
  if (body.dryRun) return NextResponse.json(await previewImport(id, body.csv));
  const wait = await allowAttempt(`import:${user.id}`, { max: 20, windowMs: 3_600_000, lockMs: 600_000 });
  if (wait) return NextResponse.json({ error: `匯入太頻繁，${waitMessage(wait)}` }, { status: 429 });
  try {
    return NextResponse.json(await importTasks(id, user.id, body.csv));
  } catch (e) {
    if (e instanceof Error && (e as Error & { badInput?: boolean }).badInput) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
});

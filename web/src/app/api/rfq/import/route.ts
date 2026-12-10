import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { readJson, withUser } from "@/lib/api";
import { importRfqs, RfqImportError } from "@/lib/rfqImport";

const Body = z.object({ csv: z.string().max(1_000_000, "檔案太大"), dryRun: z.boolean().default(false) }).strict();

// 匯入 RFQ CSV（欄位同匯出清單）；dryRun 只預覽
export const POST = withUser(async (user, req) => {
  const b = Body.parse(await readJson(req));
  try {
    return NextResponse.json(await importRfqs(user, b.csv, b.dryRun));
  } catch (e) {
    if (e instanceof RfqImportError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
});

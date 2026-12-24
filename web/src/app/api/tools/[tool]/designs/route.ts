import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { PermissionError } from "@/lib/permissions";
import { DesignInput, isTool, listDesigns, saveDesign } from "@/lib/toolDesigns";

type Ctx = { params: Promise<{ tool: string }> };

async function toolOf(params: Ctx["params"]) {
  const { tool } = await params;
  if (!isTool(tool)) throw new PermissionError("找不到工具", 404);
  return tool;
}

// 我看得到的設計（自己的＋所屬專案的），以及可以存入的專案
export const GET = withUser<Ctx>(async (user, _req, { params }) =>
  NextResponse.json(await listDesigns(user.id, await toolOf(params))),
);

// 存入 { name, projectId, record }：同範圍同名覆蓋
export const POST = withUser<Ctx>(async (user, req, { params }) => {
  const tool = await toolOf(params);
  return NextResponse.json(await saveDesign(user.id, tool, DesignInput.parse(await readJson(req))));
});

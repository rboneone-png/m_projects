import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { quotaFor } from "@/lib/aiQuota";

// 目前使用者今天的 AI 使用狀態：是否開放、每天上限、已用、剩餘
export const GET = withUser(async (user) => NextResponse.json(await quotaFor(user)));

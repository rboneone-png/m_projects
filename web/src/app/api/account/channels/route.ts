import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api";
import { ChannelInput, createChannel, listChannels } from "@/lib/channels";

export const GET = withUser(async (user) => NextResponse.json({ channels: await listChannels(user.id) }));

// 新增通知管道：{ kind, name, url?, token?, target? }。網址與金鑰存起來後不會再回傳
export const POST = withUser(async (user, req) => NextResponse.json(await createChannel(user.id, ChannelInput.parse(await readJson(req)))));

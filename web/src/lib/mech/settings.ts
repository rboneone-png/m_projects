import "server-only";
import { db } from "@/lib/db";
import { DEFAULT_DEPTS } from "./defaults";

export type MechSettings = { yellow: number; overload: number; chgDays: number; chgCost: number; needEv: boolean; depts: string[] };
export const DEFAULT_SETTINGS: MechSettings = { yellow: 3, overload: 5, chgDays: 5, chgCost: 10000, needEv: true, depts: DEFAULT_DEPTS };

/** 讀參數：資料庫沒有的項目用預設值；壞掉的值也退回預設 */
export async function loadSettings(): Promise<MechSettings> {
  const rows = await db.mechSetting.findMany();
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const num = (k: keyof MechSettings, d: number) => {
    const v = Number(m.get(k));
    return m.has(k) && Number.isFinite(v) && v >= 0 ? v : d;
  };
  let depts = DEFAULT_SETTINGS.depts;
  try {
    const v = JSON.parse(m.get("depts") ?? "null");
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) depts = v;
  } catch {}
  return {
    yellow: num("yellow", DEFAULT_SETTINGS.yellow),
    overload: num("overload", DEFAULT_SETTINGS.overload),
    chgDays: num("chgDays", DEFAULT_SETTINGS.chgDays),
    chgCost: num("chgCost", DEFAULT_SETTINGS.chgCost),
    needEv: m.has("needEv") ? m.get("needEv") === "1" : DEFAULT_SETTINGS.needEv,
    depts,
  };
}

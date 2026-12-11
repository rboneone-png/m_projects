// 機構專案看板的關卡邏輯（純函式，前後端與測試共用）

export type GateCheck = { stage: number; req: boolean; done: boolean; text: string; dept: string };
export type GateStage = { idx: number; code: string; name: string; signers: string[] };
export type SignRecord = { by: Record<string, string>; date: string; note: string };
export type SignMap = Record<string, SignRecord>;
export type Unmet = { list: { text: string; tag: string }[]; rec: number };

export const STATUSES = ["進行中", "等待外部", "暫停", "已完成"] as const;
export const GRADES = ["A", "B", "C"] as const;
export const YELLOW_DAYS = 3; // 預設：到期前幾天轉黃燈（可在設定頁調整）

export function parseSign(json: string): SignMap {
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export const missingSigners = (sign: SignMap, stages: GateStage[], i: number) => {
  const st = stages.find((s) => s.idx === i);
  const rec = sign[String(i)];
  return (st?.signers ?? []).filter((r) => !rec?.by?.[r]?.trim());
};

/** 這個專案在第 i 關有沒有檢核項目（沒有的關卡在移動時略過） */
export const stageApplies = (checks: GateCheck[], i: number) => checks.some((c) => c.stage === i);

/** 下一個有項目的關卡；沒有就回 -1（目前是最後一關） */
export function nextStage(checks: GateCheck[], stages: GateStage[], current: number): number {
  for (let j = current + 1; j < stages.length; j++) if (stageApplies(checks, j)) return j;
  return -1;
}

/** 從 current 走到 target（不含 target）還缺哪些必要項目與簽核 */
export function unmet(checks: GateCheck[], sign: SignMap, stages: GateStage[], current: number, target: number): Unmet {
  const code = (i: number) => stages.find((s) => s.idx === i)?.code ?? String(i + 1);
  const list: Unmet["list"] = [];
  let rec = 0;
  for (const c of checks) {
    if (c.stage >= current && c.stage < target && !c.done) {
      if (c.req) list.push({ text: c.text, tag: code(c.stage) + (c.dept ? ` · ${c.dept}` : "") });
      else rec++;
    }
  }
  for (let i = current; i < target; i++) {
    if (i !== current && !stageApplies(checks, i)) continue;
    const st = stages.find((s) => s.idx === i);
    for (const r of missingSigners(sign, stages, i)) list.push({ text: `${code(i)} ${st?.name ?? ""} 關卡簽核：${r}`, tag: "簽核" });
  }
  return { list, rec };
}

const DAY = 86_400_000;
const dayNum = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : NaN;
};

/** 距離到期還有幾天（負數＝逾期）；沒有到期日回 null */
export const daysLeft = (due: string, today: string) => {
  const a = dayNum(due), b = dayNum(today);
  return Number.isNaN(a) || Number.isNaN(b) ? null : a - b;
};

export type Light = "red" | "yellow" | "green" | "";
export function light(due: string, status: string, today: string, yellow = YELLOW_DAYS): Light {
  if (status === "已完成") return "";
  const d = daysLeft(due, today);
  return d === null ? "" : d < 0 ? "red" : d <= yellow ? "yellow" : "green";
}
export function remainText(due: string, status: string, today: string) {
  const d = status === "已完成" ? null : daysLeft(due, today);
  return d === null ? "" : d < 0 ? `逾期 ${-d} 天` : d === 0 ? "今天到期" : `剩 ${d} 天`;
}

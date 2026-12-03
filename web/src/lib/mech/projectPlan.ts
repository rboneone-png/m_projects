import type { StagePlan } from "./plan";

export function planOf(json: string): StagePlan {
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

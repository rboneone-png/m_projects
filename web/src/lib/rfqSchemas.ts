import { z } from "zod/v4";

export const CriterionBody = z
  .object({
    name: z.string().trim().min(1, "請填寫評分項目名稱").max(40, "名稱最多 40 字"),
    weight: z.number().int("權重要是整數").min(0, "權重不能是負的").max(1000, "權重最多 1000"),
    type: z.enum(["price", "lead", "manual"]).default("manual"),
  })
  .strict();

export const QuoteBody = z
  .object({
    vendor: z.string().trim().min(1, "請填寫供應商名稱").max(80, "供應商名稱最多 80 字"),
    price: z.number().min(0, "報價不能是負的").max(1e12, "報價太大").nullable(),
    currency: z.string().trim().min(1).max(8, "幣別最多 8 字"),
    leadDays: z.number().int("交期要是整數天").min(0, "交期不能是負的").max(3650, "交期太長").nullable(),
    note: z.string().trim().max(1000, "備註最多 1000 字"),
    scores: z.record(z.string(), z.number().min(0, "分數是 0–10").max(10, "分數是 0–10")),
  })
  .strict();


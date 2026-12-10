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


const date = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "日期格式是 YYYY-MM-DD");
const text = (label: string, max: number) => z.string().trim().max(max, `${label}最多 ${max} 字`);

/** RFQ 基本資料欄位（建立與修改共用）：編號、產業、客戶、專案、部門、評估人員、業務、開始日、目標、年用量、報價(USD)、成本(USD) */
export const RfqFields = {
  code: text("RFQ編號", 40),
  title: z.string().trim().min(1, "請填寫專案名稱").max(120, "專案名稱最多 120 字"),
  industry: text("產業", 60),
  customer: text("客戶", 80),
  dept: text("部門", 60),
  evaluator: text("評估人員", 60),
  sales: text("業務", 60),
  startDate: date,
  target: text("目標", 200),
  annualVolume: z.number().int("年用量要是整數").min(0, "年用量不能是負的").max(1e12, "年用量太大").nullable(),
  quotePrice: z.number().min(0, "報價不能是負的").max(1e12, "報價太大").nullable(),
  cost: z.number().min(0, "成本不能是負的").max(1e12, "成本太大").nullable(),
};

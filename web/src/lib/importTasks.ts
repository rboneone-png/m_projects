import "server-only";
import { db } from "@/lib/db";
import { parseDateOnly } from "@/lib/dates";
import { MAX_LABELS_PER_PROJECT } from "@/lib/labels";
import { IMPORT_LIMITS, parseCsv, parseTaskRows, type ImportResult } from "@/lib/csv";

export type ImportPreview = ImportResult & { newLabels: string[]; tooManyLabels: boolean };

/** 解析 CSV 並對照專案成員與既有標籤。不會寫入資料。 */
export async function previewImport(projectId: string, csv: string): Promise<ImportPreview> {
  const [members, labels] = await Promise.all([
    db.projectMember.findMany({ where: { projectId }, include: { user: { select: { id: true, name: true, email: true } } } }),
    db.label.findMany({ where: { projectId }, select: { name: true } }),
  ]);
  const parsed = parseTaskRows(parseCsv(csv.slice(0, IMPORT_LIMITS.csvChars)), members.map((m) => m.user));
  const have = new Set(labels.map((l) => l.name));
  const newLabels = [...new Set(parsed.tasks.flatMap((t) => t.labels))].filter((n) => !have.has(n));
  return { ...parsed, newLabels, tooManyLabels: have.size + newLabels.length > MAX_LABELS_PER_PROJECT };
}

/** 匯入通過檢查的列（有錯誤的列略過）；缺少的標籤自動建立。不發通知。呼叫前需已確認編輯權限。 */
export async function importTasks(projectId: string, actorId: string, csv: string) {
  const preview = await previewImport(projectId, csv);
  if (preview.tooManyLabels) throw Object.assign(new Error(`匯入後標籤會超過上限 ${MAX_LABELS_PER_PROJECT} 個，請減少標籤種類`), { badInput: true });
  if (!preview.tasks.length) return { created: 0, skipped: preview.errors.length, newLabels: [] as string[] };
  const created = await db.$transaction(async (tx) => {
    const ids = new Map((await tx.label.findMany({ where: { projectId }, select: { id: true, name: true } })).map((l) => [l.name, l.id]));
    for (const name of preview.newLabels) ids.set(name, (await tx.label.create({ data: { projectId, name }, select: { id: true } })).id);
    const base = Date.now();
    for (const [i, t] of preview.tasks.entries()) {
      await tx.task.create({
        data: {
          projectId,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          assigneeId: t.assigneeId,
          estimateHours: t.estimateHours,
          dueDate: t.dueDate ? parseDateOnly(t.dueDate) : null,
          position: base + i,
          labels: { create: t.labels.map((n) => ({ labelId: ids.get(n)! })) },
          activities: { create: { actorId, field: "created", fromValue: "import", toValue: t.title } },
        },
      });
    }
    return preview.tasks.length;
  }, { timeout: 60_000 });
  return { created, skipped: preview.errors.length, newLabels: preview.newLabels };
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReviewDetail } from "@/lib/perf";

const LEVELS: Record<number, string> = { 5: "傑出", 4: "優良", 3: "符合", 2: "待改善", 1: "不合格" };
const pc = (w: number) => `${Math.round(w * 100 * 100) / 100}%`;
const inp = "rounded border bg-white px-2 py-1 text-sm";

/** 一份評核：評分表（黃色格子填 1–5）、即時計算得分／總分／等第、構面彙總、評語、定稿 */
export default function PerfReviewView({ initial, people }: { initial: ReviewDetail; people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [error, setError] = useState("");
  const [comment, setComment] = useState(initial.comment);
  const [level, setLevel] = useState(initial.level);
  const [period, setPeriod] = useState(initial.period);
  const [confirmDel, setConfirmDel] = useState(false);
  const c = d.computed;

  const reload = async () => {
    const res = await fetch(`/api/perf/reviews/${d.id}`);
    if (res.ok) setD(await res.json());
  };
  const patch = async (body: object) => {
    setError("");
    const res = await fetch(`/api/perf/reviews/${d.id}`, { method: "PATCH", body: JSON.stringify(body) });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "儲存失敗"); return false; }
    await reload();
    return true;
  };
  const score = async (itemId: string, v: string) => {
    setError("");
    const res = await fetch(`/api/perf/reviews/${d.id}/scores`, { method: "PUT", body: JSON.stringify({ itemId, score: v === "" ? null : Number(v) }) });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "儲存失敗");
    setD(await res.json());
  };
  const dims = [...new Set(d.items.map((i) => i.dimension))];

  return (
    <div className="space-y-4" data-testid="perf-review">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{d.employeeName} <span className="text-base font-normal text-slate-500">· {d.templateName}</span></h1>
        <span className={`rounded px-2 py-0.5 text-xs ${d.status === "final" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`} data-testid="review-status">{d.status === "final" ? "定稿（不能再改分數）" : "評核中"}</span>
        <a href={`/api/perf/reviews/${d.id}/export`} className="ml-auto rounded border px-2 py-1 text-sm hover:bg-slate-50">⬇️ 匯出 CSV</a>
      </div>
      {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">⚠️ {error}</p>}

      <div className="grid gap-3 rounded-lg border bg-white p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><div className="text-xs text-slate-500">姓名</div>{d.employeeName}</div>
        <label><div className="text-xs text-slate-500">職級</div>
          {d.canManage && d.status !== "final" ? <input aria-label="職級" value={level} maxLength={40} onChange={(e) => setLevel(e.target.value)} onBlur={() => level !== d.level && patch({ level })} className={`${inp} w-full`} /> : <div>{d.level || "—"}</div>}
        </label>
        <label><div className="text-xs text-slate-500">評核期間</div>
          {d.canManage && d.status !== "final" ? <input aria-label="評核期間" value={period} maxLength={40} onChange={(e) => setPeriod(e.target.value)} onBlur={() => period.trim() && period !== d.period && patch({ period })} className={`${inp} w-full`} /> : <div>{d.period}</div>}
        </label>
        <label><div className="text-xs text-slate-500">評核主管（可評分的人）</div>
          {d.canManage ? (
            <select aria-label="評核主管" value={d.raterId ?? ""} onChange={(e) => patch({ raterId: e.target.value || null })} className={`${inp} w-full`}>
              <option value="">未指定</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : <div>{d.raterName ?? "—"}</div>}
        </label>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_22rem]">
        <section className="rounded-lg border bg-white p-4" aria-label="評分表">
          <p className="mb-2 text-xs text-slate-500">{d.canScore ? "在黃色欄位選 1–5 分，其餘自動計算。得分＝佔比 × 分數 ÷ 5。" : d.status === "final" ? "這份評核已定稿，分數不能再改。" : "你只能查看這份評核。"}　4 分、2 分介於相鄰兩個標準之間。</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label="評分">
              <thead>
                <tr className="whitespace-nowrap text-left text-xs text-slate-500">
                  <th className="py-1 pr-2">評核項目</th><th className="pr-2 text-right">佔比</th><th className="pr-2">評分(1-5)</th><th className="pr-2 text-right">得分</th><th className="pr-2">評核標準說明</th><th className="pr-2">資料來源</th><th className="pr-2">評核人</th><th className="pr-2">5分（優）</th><th className="pr-2">3分（符合）</th><th>1分（差）</th>
                </tr>
              </thead>
              <tbody>
                {dims.map((dim) => (
                  <DimRows key={dim} dim={dim} d={d} onScore={score} />
                ))}
                <tr className="border-t-2 font-semibold">
                  <td className="py-1.5">合計</td>
                  <td className="pr-2 text-right" data-testid="weight-sum">{pc(c.weightSum)}</td>
                  <td colSpan={2} className="pr-2 text-right" data-testid="earned">{Math.round(c.earned * 100 * 100) / 100}</td>
                  <td colSpan={6} className={c.weightOk ? "text-green-700" : "text-red-600"}>{c.weightOk ? "佔比合計 100% ✔" : "⚠ 佔比合計不等於 100%（請到「評核項目」調整）"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <aside className="space-y-3">
          <section className="rounded-lg border bg-white p-4" aria-label="結果">
            <div className="text-xs text-slate-500">綜合得分（滿分 100）</div>
            <div className="text-3xl font-bold" data-testid="total">{c.total ?? "—"}</div>
            {c.total == null && <p className="text-xs text-amber-700">尚有未評分項目（{c.scoredCount}/{c.itemCount}）</p>}
            <div className="mt-2 text-xs text-slate-500">績效等第</div>
            <div className="text-xl font-semibold" data-testid="grade">{c.grade ?? "-"}</div>
            <p className="mt-2 text-xs text-slate-400">等第：{d.grades.map((g) => `${g.min}↑ ${g.label}`).join("、")}</p>
          </section>
          <section className="rounded-lg border bg-white p-4" aria-label="構面彙總">
            <h2 className="mb-1 text-sm font-semibold">構面彙總</h2>
            <table className="w-full text-xs">
              <thead><tr className="text-left text-slate-500"><th className="py-0.5">構面</th><th className="text-right">佔比</th><th className="text-right">得分</th><th className="text-right">達成率</th></tr></thead>
              <tbody>
                {c.dims.map((x) => (
                  <tr key={x.name} className="border-t" data-dim={x.name}>
                    <td className="py-0.5">{x.name}</td><td className="text-right">{pc(x.weight)}</td><td className="text-right" data-col="score">{pc(x.score)}</td><td className="text-right" data-col="rate">{x.rate == null ? "—" : `${Math.round(x.rate * 1000) / 10}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </aside>
      </div>

      <section className="space-y-1 rounded-lg border bg-white p-4" aria-label="主管評語">
        <h2 className="text-sm font-semibold">主管評語</h2>
        {d.canScore ? (
          <textarea aria-label="主管評語" rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} onBlur={() => comment !== d.comment && patch({ comment })} className="w-full rounded border px-2 py-1.5 text-sm" />
        ) : (
          <p className="whitespace-pre-line text-sm text-slate-600">{d.comment || "（沒有評語）"}</p>
        )}
      </section>

      {d.canManage && (
        <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4 text-sm" aria-label="管理">
          {d.status === "draft" ? (
            <button type="button" onClick={() => patch({ status: "final" })} className="rounded bg-slate-900 px-4 py-1.5 text-white">✅ 定稿（員工可看到結果、不能再改分數）</button>
          ) : (
            <button type="button" onClick={() => patch({ status: "draft" })} className="rounded border px-4 py-1.5 hover:bg-slate-50">↩︎ 重新開放評分</button>
          )}
          <span className="ml-auto" />
          {confirmDel ? (
            <>
              <span className="text-red-600">確定刪除這份評核與所有分數？</span>
              <button type="button" onClick={async () => { await fetch(`/api/perf/reviews/${d.id}`, { method: "DELETE" }); router.push("/perf"); router.refresh(); }} className="rounded bg-red-600 px-3 py-1 text-white">確定刪除</button>
              <button type="button" onClick={() => setConfirmDel(false)} className="rounded border px-3 py-1">取消</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="text-red-600 hover:underline">刪除這份評核</button>
          )}
        </section>
      )}
    </div>
  );
}

function DimRows({ dim, d, onScore }: { dim: string; d: ReviewDetail; onScore: (id: string, v: string) => void }) {
  const items = d.items.filter((i) => i.dimension === dim);
  const dd = d.computed.dims.find((x) => x.name === dim)!;
  return (
    <>
      <tr className="bg-slate-50 text-xs font-semibold text-slate-600">
        <td colSpan={10} className="px-1 py-1">{dim}　佔比 {pc(dd.weight)}　得分 {pc(dd.score)}</td>
      </tr>
      {items.map((i) => (
        <tr key={i.id} className="border-t align-top" data-item={i.name}>
          <td className="py-1.5 pr-2 font-medium">{i.name}</td>
          <td className="pr-2 text-right">{pc(i.weight)}</td>
          <td className="pr-2">
            {d.canScore ? (
              <select aria-label={`評分 ${i.name}`} value={i.score ?? ""} onChange={(e) => onScore(i.id, e.target.value)} className="rounded border bg-yellow-100 px-1.5 py-1">
                <option value="">—</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {LEVELS[n]}</option>)}
              </select>
            ) : (
              <span data-col="score">{i.score ?? "—"}</span>
            )}
          </td>
          <td className="pr-2 text-right" data-col="earned">{i.score == null ? "" : pc((i.weight * i.score) / 5)}</td>
          <td className="pr-2 text-slate-600">{i.criteria}</td>
          <td className="pr-2 text-slate-600">{i.source}</td>
          <td className="pr-2 text-slate-600">{i.rater}</td>
          <td className="pr-2 text-xs text-slate-500">{i.std5}</td>
          <td className="pr-2 text-xs text-slate-500">{i.std3}</td>
          <td className="text-xs text-slate-500">{i.std1}</td>
        </tr>
      ))}
    </>
  );
}

"use client";
import { useState, type ReactNode } from "react";
import type { DashboardData } from "@/lib/dashboard"; // 只匯入型別，不會把伺服器程式打包進前端

/**
 * 儀表板圖表。顏色依 dataviz 指引並以驗證工具檢查（色盲可辨識、相鄰色差足夠）：
 * - 任務狀態：類別色 1–3（藍／橘／青綠）；橘、青綠對白底對比 < 3:1，所以一律有數字標籤與表格檢視
 * - 工作量：未逾期用類別色 1（藍），逾期用狀態色 critical（紅），並有圖例與文字標示
 * 文字一律用文字色，不用資料色；資料色只出現在色塊上。
 */
const C = {
  todo: "#257de0",
  in_progress: "#f47230",
  done: "#00b894",
  onTrack: "#257de0",
  overdue: "#dc3c3d",
  grid: "#e5e7eb",
};

const STATUS = [
  { key: "todo", label: "待辦" },
  { key: "in_progress", label: "進行中" },
  { key: "done", label: "完成" },
] as const;

/** 滑鼠移上或鍵盤聚焦時顯示的提示 */
function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const bind = (text: string) => ({
    tabIndex: 0,
    "aria-label": text,
    onMouseMove: (e: React.MouseEvent) => {
      const box = (e.currentTarget.closest("[data-chart]") as HTMLElement).getBoundingClientRect();
      setTip({ x: e.clientX - box.left, y: e.clientY - box.top, text });
    },
    onFocus: (e: React.FocusEvent) => {
      const box = (e.currentTarget.closest("[data-chart]") as HTMLElement).getBoundingClientRect();
      const r = e.currentTarget.getBoundingClientRect();
      setTip({ x: r.left - box.left + r.width / 2, y: r.top - box.top, text });
    },
    onMouseLeave: () => setTip(null),
    onBlur: () => setTip(null),
  });
  const node = tip && (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white shadow"
      style={{ left: tip.x, top: tip.y - 8 }}
    >
      {tip.text}
    </div>
  );
  return { bind, node };
}

function Card({ title, subtitle, children, table }: { title: string; subtitle?: string; children: ReactNode; table: ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label={title}>
      <div>
        <h2 className="font-semibold">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-900">以表格檢視</summary>
        <div className="mt-2 overflow-x-auto">{table}</div>
      </details>
    </section>
  );
}

const Swatch = ({ color }: { color: string }) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden />;

export function StatTiles({ d }: { d: DashboardData }) {
  const rate = d.total ? Math.round((d.done / d.total) * 100) : 0;
  const tiles = [
    { label: "未完成", value: d.open },
    { label: "最近 7 天完成", value: d.completedThisWeek },
    { label: "已逾期", value: d.overdue, warn: d.overdue > 0 },
    { label: "完成率", value: `${rate}%`, sub: `${d.done} / ${d.total}` },
    ...(d.avgCycleDays !== null ? [{ label: "平均完成耗時", value: `${d.avgCycleDays} 天`, sub: "最近 8 週完成的任務" }] : []),
    ...(d.openHours > 0 ? [{ label: "未完成預估工時", value: `${d.openHours}h` }] : []),
    ...(d.actualHours > 0 ? [{ label: "已記錄實際工時", value: `${d.actualHours}h`, sub: d.estimateOfActual > 0 ? `這些任務原估 ${d.estimateOfActual}h` : undefined }] : []),
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-lg border bg-white px-4 py-3" data-testid="tile">
          <div className="text-sm text-slate-500">{t.label}</div>
          <div className="flex items-center gap-1 text-2xl font-semibold tabular-nums">
            {t.warn && <span aria-hidden>⚠️</span>}
            {t.value}
          </div>
          {t.sub && <div className="text-xs text-slate-500 tabular-nums">{t.sub}</div>}
        </div>
      ))}
    </div>
  );
}

/** 任務狀態：一條分段長條（整體 = 全部任務） */
export function StatusChart({ d }: { d: DashboardData }) {
  const { bind, node } = useTip();
  const parts = STATUS.map((s) => ({ ...s, value: d.status[s.key], color: C[s.key] })).filter((p) => p.value > 0);
  return (
    <Card
      title="任務狀態"
      subtitle={`共 ${d.total} 個任務`}
      table={
        <table className="text-sm">
          <tbody className="tabular-nums">
            {STATUS.map((s) => (
              <tr key={s.key}>
                <th className="pr-4 text-left font-normal">{s.label}</th>
                <td className="text-right">{d.status[s.key]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative" data-chart>
        {d.total === 0 ? (
          <p className="text-sm text-slate-400">還沒有任務</p>
        ) : (
          <div className="flex h-6 gap-0.5 overflow-hidden rounded" data-testid="status-bar">
            {parts.map((p) => (
              <div
                key={p.key}
                {...bind(`${p.label}：${p.value} 個（${Math.round((p.value / d.total) * 100)}%）`)}
                data-testid={`status-${p.key}`}
                className="h-full outline-offset-2"
                style={{ background: p.color, flexGrow: p.value, flexBasis: 0, minWidth: 4 }}
              />
            ))}
          </div>
        )}
        {node}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="圖例">
        {STATUS.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <Swatch color={C[s.key]} />
            <span className="text-slate-600">{s.label}</span>
            <span className="font-medium tabular-nums">{d.status[s.key]}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
/** 座標軸刻度：取好讀的整數上限 */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / step) * step;
}

/** 每週完成數：直條圖（單一系列，不需要圖例） */
export function WeeklyChart({ d }: { d: DashboardData }) {
  const { bind, node } = useTip();
  const max = niceMax(Math.max(...d.weekly.map((w) => w.completed), 0));
  const ticks = [0, max / 2, max];
  const H = 140;
  const peak = Math.max(...d.weekly.map((w) => w.completed));
  return (
    <Card
      title="每週完成任務數"
      subtitle="最近 8 週（週一開始）"
      table={
        <table className="text-sm">
          <thead>
            <tr className="text-slate-500">
              <th className="pr-4 text-left font-normal">週</th>
              <th className="text-right font-normal">完成</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {d.weekly.map((w) => (
              <tr key={w.week}>
                <td className="pr-4">{w.week} 起</td>
                <td className="text-right">{w.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <div className="relative flex gap-2" data-chart>
        {/* Y 軸刻度 */}
        <div className="relative w-6 shrink-0 text-right text-xs text-slate-500 tabular-nums" style={{ height: H }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: H - (t / max) * H }}>
              {t}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: H }}>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 h-px" style={{ top: H - (t / max) * H, background: C.grid }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex items-end justify-around">
              {d.weekly.map((w, i) => {
                const h = (w.completed / max) * H;
                // 選擇性標數字：只標最新一週與最高的那週
                const label = w.completed > 0 && (i === d.weekly.length - 1 || w.completed === peak);
                return (
                  <div key={w.week} className="relative flex h-full w-full items-end justify-center" data-testid="week">
                    {label && (
                      <span className="absolute text-xs font-medium tabular-nums" style={{ bottom: h + 2 }}>
                        {w.completed}
                      </span>
                    )}
                    <div
                      {...bind(`${w.week} 起的一週：完成 ${w.completed} 個`)}
                      className="w-full max-w-6 rounded-t"
                      style={{ height: Math.max(h, w.completed ? 2 : 0), background: C.todo }}
                    />
                    {/* 數值為 0 的週也要能滑過去看提示 */}
                    {w.completed === 0 && <div {...bind(`${w.week} 起的一週：完成 0 個`)} className="absolute inset-x-0 bottom-0 h-4" />}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-1 flex justify-around text-xs text-slate-500 tabular-nums" aria-hidden>
            {d.weekly.map((w, i) => (
              // 窄螢幕只顯示隔週（含最新一週）的日期，避免文字重疊
              <span key={w.week} className={`w-full text-center ${(d.weekly.length - 1 - i) % 2 ? "invisible sm:visible" : ""}`}>
                {md(w.week)}
              </span>
            ))}
          </div>
        </div>
        {node}
      </div>
    </Card>
  );
}

/** 成員工作量：每人一條橫向分段長條（未逾期／逾期） */
export function WorkloadChart({ d }: { d: DashboardData }) {
  const { bind, node } = useTip();
  const max = Math.max(...d.workload.map((w) => w.onTrack + w.overdue), 1);
  return (
    <Card
      title="成員工作量"
      subtitle="指派給每個人、尚未完成的任務"
      table={
        <table className="text-sm">
          <thead>
            <tr className="text-slate-500">
              <th className="pr-4 text-left font-normal">成員</th>
              <th className="pr-4 text-right font-normal">未逾期</th>
              <th className="text-right font-normal">逾期</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {d.workload.map((w) => (
              <tr key={w.name}>
                <td className="pr-4">{w.name}</td>
                <td className="pr-4 text-right">{w.onTrack}</td>
                <td className="text-right">{w.overdue}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      <ul className="flex flex-wrap gap-x-4 text-sm" aria-label="圖例">
        <li className="flex items-center gap-1.5"><Swatch color={C.onTrack} /><span className="text-slate-600">未逾期</span></li>
        <li className="flex items-center gap-1.5"><Swatch color={C.overdue} /><span className="text-slate-600">⚠️ 逾期</span></li>
      </ul>
      {d.workload.length === 0 ? (
        <p className="text-sm text-slate-400">目前沒有未完成的任務</p>
      ) : (
        <div className="relative space-y-2" data-chart>
          {d.workload.map((w) => {
            const total = w.onTrack + w.overdue;
            return (
              <div key={w.name} className="flex items-center gap-2 text-sm" data-testid="workload-row">
                <span className="w-20 shrink-0 truncate text-slate-600" title={w.name}>{w.name}</span>
                {/* 軌道寬度固定（右邊留給數字），長條長度＝數量／最大值，才會等比例 */}
                <div className="relative min-w-0 flex-1 pr-32">
                  <div className="flex h-4 gap-0.5" style={{ width: `${(total / max) * 100}%` }} data-testid="workload-bar">
                    {w.onTrack > 0 && (
                      <div
                        {...bind(`${w.name}：未逾期 ${w.onTrack} 個`)}
                        className={`h-full ${w.overdue ? "" : "rounded-r"}`}
                        style={{ background: C.onTrack, flexGrow: w.onTrack, flexBasis: 0, minWidth: 4 }}
                      />
                    )}
                    {w.overdue > 0 && (
                      <div
                        {...bind(`${w.name}：逾期 ${w.overdue} 個`)}
                        className="h-full rounded-r"
                        style={{ background: C.overdue, flexGrow: w.overdue, flexBasis: 0, minWidth: 4 }}
                      />
                    )}
                  </div>
                  <span
                    className="absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-2 text-xs tabular-nums"
                    style={{ left: `calc((100% - 8rem) * ${total / max})` }}
                    data-testid="workload-value"
                  >
                    {total}
                    {w.overdue > 0 && <span className="text-slate-500">（逾期 {w.overdue}）</span>}
                    {w.hours > 0 && <span className="text-slate-500"> · 預估 {w.hours}h</span>}
                  </span>
                </div>
              </div>
            );
          })}
          {node}
        </div>
      )}
    </Card>
  );
}

/** 標籤分佈：每個標籤還有幾個未完成任務 */
export function LabelsChart({ d }: { d: DashboardData }) {
  const max = Math.max(...d.labels.map((l) => l.count), 1);
  return (
    <Card
      title="標籤分佈"
      subtitle="各標籤尚未完成的任務數（最多 10 個）"
      table={
        <table className="text-sm">
          <tbody className="tabular-nums">
            {d.labels.map((l) => (
              <tr key={l.name}><td className="pr-4">{l.name}</td><td className="text-right">{l.count}</td></tr>
            ))}
          </tbody>
        </table>
      }
    >
      {d.labels.length === 0 ? (
        <p className="text-sm text-slate-400">未完成的任務還沒有標籤</p>
      ) : (
        <ul className="space-y-1.5" data-testid="labels-chart">
          {d.labels.map((l) => (
            <li key={l.name} className="flex items-center gap-2 text-sm" data-testid="label-row">
              <span className="w-24 shrink-0 truncate text-slate-600" title={l.name}>{l.name}</span>
              <div className="h-3 rounded-r bg-slate-400" style={{ width: `${(l.count / max) * 60}%`, minWidth: 4 }} />
              <span className="tabular-nums text-xs">{l.count}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** 最近 7 天每位成員完成的任務數 */
export function DoneByMemberChart({ d }: { d: DashboardData }) {
  const max = Math.max(...d.doneByMember.map((m) => m.count), 1);
  return (
    <Card
      title="本週完成"
      subtitle="最近 7 天每個人標為完成的任務數"
      table={
        <table className="text-sm">
          <tbody className="tabular-nums">
            {d.doneByMember.map((m) => (
              <tr key={m.name}><td className="pr-4">{m.name}</td><td className="text-right">{m.count}</td></tr>
            ))}
          </tbody>
        </table>
      }
    >
      {d.doneByMember.length === 0 ? (
        <p className="text-sm text-slate-400">最近 7 天還沒有人完成任務</p>
      ) : (
        <ul className="space-y-1.5" data-testid="done-by-member">
          {d.doneByMember.map((m) => (
            <li key={m.name} className="flex items-center gap-2 text-sm" data-testid="done-member-row">
              <span className="w-24 shrink-0 truncate text-slate-600" title={m.name}>{m.name}</span>
              <div className="h-3 rounded-r bg-slate-400" style={{ width: `${(m.count / max) * 60}%`, minWidth: 4 }} />
              <span className="tabular-nums text-xs">{m.count}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

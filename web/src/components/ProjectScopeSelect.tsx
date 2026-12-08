"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** 整合頁的專案篩選下拉：選了就把 ?project= 放進網址（保留其他篩選、回到第一頁） */
export default function ProjectScopeSelect({ projects, selected }: { projects: { id: string; name: string }[]; selected: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <select
      aria-label="專案篩選"
      value={selected}
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        q.delete("before");
        if (e.target.value) q.set("project", e.target.value);
        else q.delete("project");
        const s = q.toString();
        router.push(s ? `${pathname}?${s}` : pathname);
      }}
      className="rounded border bg-white px-2 py-1 text-sm"
    >
      <option value="">所有專案</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function NewProjectForm({ industries = [] }: { industries?: string[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await fetch("/api/projects", { method: "POST", body: JSON.stringify({ name, industry }) });
        setName("");
        setIndustry("");
        router.refresh();
      }}
    >
      <input
        className="min-w-0 flex-1 rounded border px-3 py-2"
        placeholder="新專案名稱"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <select aria-label="產業" value={industry} onChange={(e) => setIndustry(e.target.value)} className="w-32 shrink-0 rounded border bg-white px-2 py-2 sm:w-40">
        <option value="">產業（不指定）</option>
        {industries.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <button className="shrink-0 whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-white">建立</button>
    </form>
  );
}

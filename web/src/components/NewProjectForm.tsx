"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function NewProjectForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await fetch("/api/projects", { method: "POST", body: JSON.stringify({ name }) });
        setName("");
        router.refresh();
      }}
    >
      <input
        className="min-w-0 flex-1 rounded border px-3 py-2"
        placeholder="新專案名稱"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button className="shrink-0 whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-white">建立</button>
    </form>
  );
}

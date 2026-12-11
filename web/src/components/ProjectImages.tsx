"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Img = { id: string; filename: string };

/** 專案圖片區：貼上（Ctrl+V）、拖放或選檔上傳；點縮圖開大圖，「複製」把圖放進剪貼簿 */
export default function ProjectImages({ projectId, images, canEdit }: { projectId: string; images: Img[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const src = (id: string) => `/api/projects/${projectId}/images/${id}`;

  const upload = async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setBusy(true);
    setError("");
    for (const f of list) {
      const fd = new FormData();
      fd.append("file", f, f.name || "貼上的圖片.png");
      const res = await fetch(`/api/projects/${projectId}/images`, { method: "POST", body: fd });
      if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? "上傳失敗"); break; }
    }
    setBusy(false);
    router.refresh();
  };
  const copy = async (img: Img) => {
    setError("");
    setNote("");
    try {
      const blob = await (await fetch(src(img.id))).blob();
      // 剪貼簿只穩定支援 PNG：其他格式先轉成 PNG
      const png = blob.type === "image/png" ? blob : await toPng(blob);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setNote(`已複製「${img.filename}」`);
    } catch {
      setError("瀏覽器不允許複製圖片，請改用「開啟大圖」再按右鍵複製");
    }
  };
  const remove = async (img: Img) => {
    setError("");
    const res = await fetch(src(img.id), { method: "DELETE" });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "刪除失敗");
    router.refresh();
  };

  return (
    <div className="rounded-lg border bg-white p-4" data-testid="project-images">
      <h2 className="mb-3 font-semibold">🖼️ 圖片區 <span className="text-xs font-normal text-slate-500">（{images.length} 張）</span></h2>
      {canEdit && (
        <div
          tabIndex={0}
          role="group"
          aria-label="貼上圖片"
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.items).flatMap((i) => (i.kind === "file" && i.type.startsWith("image/") ? [i.getAsFile()] : [])).filter((f): f is File => !!f);
            if (files.length) { e.preventDefault(); upload(files); }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); upload(Array.from(e.dataTransfer.files)); }}
          className="mb-3 rounded border-2 border-dashed p-3 text-center text-sm text-slate-500 focus:border-blue-400 focus:outline-none"
        >
          {busy ? "上傳中…" : <>點這裡後按 <kbd className="rounded border px-1">Ctrl</kbd>+<kbd className="rounded border px-1">V</kbd> 貼上圖片，或拖放到這裡，或 <button type="button" className="text-blue-600 underline" onClick={() => fileRef.current?.click()}>選擇檔案</button></>}
          <input ref={fileRef} type="file" accept="image/*" multiple hidden aria-label="選擇專案圖片" onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </div>
      )}
      {error && <p role="alert" className="mb-2 text-sm text-red-600">{error}</p>}
      {note && <p role="status" className="mb-2 text-sm text-green-700">{note}</p>}
      {images.length === 0 ? (
        <p className="text-sm text-slate-400">還沒有圖片</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {images.map((img) => (
            <li key={img.id} className="rounded border p-1 text-xs" data-image={img.id}>
              <a href={src(img.id)} target="_blank" rel="noreferrer" aria-label={`開啟大圖 ${img.filename}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(img.id)} alt={img.filename} className="h-24 w-full rounded object-cover" />
              </a>
              <div className="mt-1 flex items-center justify-between gap-1">
                <button type="button" onClick={() => copy(img)} className="rounded border px-1.5 py-0.5 hover:bg-slate-50" aria-label={`複製圖片 ${img.filename}`}>📋 複製</button>
                {canEdit && <button type="button" onClick={() => remove(img)} className="text-red-600" aria-label={`刪除圖片 ${img.filename}`}>刪除</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function toPng(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}

"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import LocalTime from "./LocalTime";

export type AttachmentItem = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  uploader: { id: string; name: string } | null;
  createdAt: string;
};

// 和伺服器 INLINE_TYPES 一致：只有這些圖片會顯示縮圖
const PREVIEW = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** 任務附件：成員都能上傳（按鈕或拖曳）；上傳者本人或擁有者可以刪除 */
export default function Attachments({
  taskId,
  items,
  currentUserId,
  isOwner,
}: {
  taskId: string;
  items: AttachmentItem[];
  currentUserId: string;
  isOwner: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  const upload = async (files: FileList | File[]) => {
    const list = [...files];
    if (!list.length || uploading) return;
    const failed: string[] = [];
    for (const [i, f] of list.entries()) {
      setUploading(list.length > 1 ? `上傳中（${i + 1}/${list.length}）${f.name}` : `上傳中 ${f.name}`);
      const form = new FormData();
      form.append("file", f);
      try {
        const res = await fetch(`/api/tasks/${taskId}/attachments`, { method: "POST", body: form });
        if (!res.ok) failed.push(`${f.name}：${(await res.json().catch(() => ({}))).error ?? `上傳失敗（${res.status}）`}`);
      } catch {
        failed.push(`${f.name}：網路錯誤`);
      }
    }
    setUploading(null);
    setErrors(failed);
    if (input.current) input.current.value = "";
    router.refresh();
  };

  // 貼上（Ctrl+V）：剪貼簿裡有檔案或截圖就上傳。游標在輸入框／留言框時不攔截（那裡是貼文字）
  const uploadRef = useRef(upload);
  useEffect(() => {
    uploadRef.current = upload;
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      void uploadRef.current(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const remove = async (a: AttachmentItem) => {
    if (!confirm(`刪除附件「${a.filename}」？`)) return;
    const res = await fetch(`/api/attachments/${a.id}`, { method: "DELETE" });
    if (!res.ok) setErrors([(await res.json().catch(() => ({}))).error ?? "刪除失敗"]);
    router.refresh();
  };

  return (
    <section
      aria-label="附件"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files);
      }}
      className={`space-y-3 rounded-lg border bg-white p-4 ${dragging ? "border-blue-500 bg-blue-50" : ""}`}
    >
      <div className="flex items-center gap-3">
        <h2 className="font-semibold">
          附件 <span className="text-slate-400">{items.length}</span>
        </h2>
        <button
          onClick={() => input.current?.click()}
          disabled={!!uploading}
          className="ml-auto rounded border px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-50"
        >
          📎 上傳檔案
        </button>
        <input ref={input} type="file" multiple hidden aria-label="選擇檔案" onChange={(e) => e.target.files && upload(e.target.files)} />
      </div>
      {uploading && <p className="text-sm text-slate-500" role="status">{uploading}</p>}
      {errors.map((e) => (
        <p key={e} className="text-sm text-red-600">⚠️ {e}</p>
      ))}
      {items.length === 0 && !uploading && <p className="text-sm text-slate-400">沒有附件，可以把檔案拖曳到這裡，或按 Ctrl+V 貼上截圖／複製的檔案</p>}

      <ul className="space-y-2">
        {items.map((a) => {
          const url = `/api/attachments/${a.id}`;
          const canDelete = a.uploader?.id === currentUserId || isOwner;
          return (
            <li key={a.id} data-testid="attachment" className="flex items-center gap-3 text-sm">
              {PREVIEW.includes(a.mimeType) ? (
                <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 需要登入的私人檔案，不經過 next/image 最佳化 */}
                  <img src={`${url}?inline=1`} alt={a.filename} className="h-12 w-12 rounded border object-cover" />
                </a>
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded border bg-slate-50 text-lg" aria-hidden>📄</span>
              )}
              <div className="min-w-0 flex-1">
                <a href={url} download={a.filename} className="block truncate font-medium hover:underline">{a.filename}</a>
                <span className="text-xs text-slate-500">
                  {formatSize(a.size)} · {a.uploader?.name ?? "已刪除的使用者"} · <LocalTime iso={a.createdAt} />
                </span>
              </div>
              {canDelete && (
                <button onClick={() => remove(a)} aria-label={`刪除附件「${a.filename}」`} className="text-xs text-slate-500 hover:text-red-600">
                  刪除
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

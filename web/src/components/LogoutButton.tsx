"use client";
export default function LogoutButton() {
  return (
    <button
      className="whitespace-nowrap text-sm text-slate-500 hover:text-slate-900"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.assign("/login"); // 整頁導向，確保清掉前端的頁面快取
      }}
    >
      登出
    </button>
  );
}

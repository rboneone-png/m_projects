import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isMgr, loadReview, perfRole } from "@/lib/perf";
import { db } from "@/lib/db";
import PerfReviewView from "@/components/perf/PerfReviewView";

export const dynamic = "force-dynamic";
export const metadata = { title: "績效評核 · M Projects" };

export default async function PerfReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const role = await perfRole(user);
  if (!role) notFound();
  const { id } = await params;
  const detail = await loadReview(user, role, id).catch(() => null);
  if (!detail) notFound();
  const people = isMgr(role) ? await db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  return (
    <div className="mx-auto max-w-7xl space-y-3">
      <Link href="/perf" className="text-sm text-slate-500 hover:underline">← 績效管理</Link>
      <PerfReviewView initial={detail} people={people} />
    </div>
  );
}

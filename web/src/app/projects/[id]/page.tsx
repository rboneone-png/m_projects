import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import Board from "@/components/Board";
import AgentChat from "@/components/AgentChat";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await db.project.findUnique({
    where: { id },
    include: { tasks: { include: { assignee: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!project) notFound();

  const tasks = project.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    assignee: t.assignee?.name ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
  }));

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <section className="min-w-0 flex-1 space-y-4">
        <div>
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <p className="text-slate-500">{project.description}</p>
        </div>
        <Board projectId={project.id} tasks={tasks} />
      </section>
      <aside className="w-full lg:w-96">
        <AgentChat projectId={project.id} />
      </aside>
    </div>
  );
}

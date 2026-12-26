import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { visibleLeads } from "@/lib/lead-data";
import { today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listTasks, team, wonJobs } from "@/lib/studio-data";
import { Card, PageHeader } from "@/components/ui";
import { Section, Stat } from "../procurement/parts";
import { TaskForm } from "./form";
import { TaskList } from "./list";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const me = ctx.user.id;
  const [rows, people, open, won] = await Promise.all([
    listTasks(ctx),
    team(ctx.studio.id),
    db.select({ id: leads.id, title: leads.title }).from(leads).where(and(visibleLeads(ctx), ne(leads.stage, "lost"), ne(leads.stage, "won"))).orderBy(asc(leads.title)),
    can(ctx.role, "view_procurement") ? wonJobs(ctx.studio.id) : db.select({ id: leads.id, title: leads.title }).from(leads).where(and(visibleLeads(ctx), eq(leads.stage, "won"))),
  ]);
  const now = today();
  const mine = rows.filter((t) => !t.doneAt && t.assigneeId === me);
  const others = rows.filter((t) => !t.doneAt && t.assigneeId !== me);
  const done = rows.filter((t) => t.doneAt);
  const late = [...mine, ...others].filter((t) => t.dueOn && t.dueOn < now);
  return (
    <>
      <PageHeader title="Tasks" description="Who does what, and by when. Everyone is told the moment a task is theirs." actions={<Link href="/tasks/helpers" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">Done for you</Link>} />
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label="For me" value={String(mine.length)} hint={`${mine.filter((t) => t.dueOn === now).length} due today`} />
        <Stat label="With others" value={String(others.length)} />
        <Stat label="Late" value={String(late.length)} alert={late.length > 0} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <Section title="For me"><TaskList rows={mine} me={me} empty="Nothing on your list." /></Section>
          <Section title="With others"><TaskList rows={others} me={me} empty="Tasks you give to others show up here." /></Section>
          {done.length > 0 && <Section title="Done this week"><TaskList rows={done.slice(0, 30)} me={me} empty="" /></Section>}
        </div>
        <Card className="p-5 lg:sticky lg:top-20">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">New task</h2>
          <TaskForm people={people} me={me} jobs={[...open, ...won]} />
        </Card>
      </div>
    </>
  );
}

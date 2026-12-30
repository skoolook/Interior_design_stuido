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
import { tongue } from "@/lib/tongue";
import { longer } from "@/components/long";
import { Card, PageHeader } from "@/components/ui";
import { Section, Stat } from "../procurement/parts";
import { TaskForm } from "./form";
import { TaskList } from "./list";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const me = ctx.user.id;
  const say = await tongue(), { t } = say;
  const [rows, people, open, won] = await Promise.all([
    listTasks(ctx),
    team(ctx.studio.id),
    db.select({ id: leads.id, title: leads.title }).from(leads).where(and(visibleLeads(ctx), ne(leads.stage, "lost"), ne(leads.stage, "won"))).orderBy(asc(leads.title)),
    can(ctx.role, "view_procurement") ? wonJobs(ctx.studio.id) : db.select({ id: leads.id, title: leads.title }).from(leads).where(and(visibleLeads(ctx), eq(leads.stage, "won"))),
  ]);
  const now = today();
  const mine = rows.filter((r) => !r.doneAt && r.assigneeId === me);
  const others = rows.filter((t) => !t.doneAt && t.assigneeId !== me);
  const done = rows.filter((t) => t.doneAt);
  const cut = longer(await searchParams, t), text = (x: (typeof rows)[number]) => [x.title, x.job, x.assignee].join(" "), ours = cut("mine", mine, { text, step: 50 }), theirs = cut("others", others, { text, step: 50 });
  const late = [...mine, ...others].filter((t) => t.dueOn && t.dueOn < now);
  return (
    <div {...say.around}>
      <PageHeader title={t("Tasks")} description={t("Who does what, and by when. Everyone is told the moment a task is theirs.")} actions={<Link href="/tasks/helpers" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">{t("Done for you")}</Link>} />
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label={t("For me")} value={String(mine.length)} hint={t("{n} due today", { n: mine.filter((r) => r.dueOn === now).length })} />
        <Stat label={t("With others")} value={String(others.length)} />
        <Stat label={t("Late")} value={String(late.length)} alert={late.length > 0} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <Section title={t("For me")}>{ours.find}{!ours.none && <TaskList rows={ours.rows} me={me} say={say} empty={t("Nothing on your list.")} />}{ours.more}</Section>
          <Section title={t("With others")}>{theirs.find}{!theirs.none && <TaskList rows={theirs.rows} me={me} say={say} empty={t("Tasks you give to others show up here.")} />}{theirs.more}</Section>
          {done.length > 0 && <Section title={t("Done this week")}><TaskList rows={done.slice(0, 30)} me={me} say={say} empty="" /></Section>}
        </div>
        <Card className="p-5 lg:sticky lg:top-20">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">{t("New task")}</h2>
          <TaskForm say={say} people={people} me={me} jobs={[...open, ...won]} />
        </Card>
      </div>
    </div>
  );
}

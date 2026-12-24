import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { getStudioSettings, visibleLeads } from "@/lib/lead-data";
import { OPEN_STAGES, STAGE_LABEL, SELLING_ROLES, aed, isCashCow, isOverdue } from "@/lib/leads";
import { today } from "@/lib/procurement";
import { listOrders, workLog } from "@/lib/procurement-data";
import { auditBills } from "@/lib/procurement-service";
import { can } from "@/lib/roles";
import { listJobs, listQuotes, listTasks } from "@/lib/studio-data";
import { greeting, tasksFor, weekOf } from "@/lib/today";
import { Material } from "@/components/material";
import { Alert, Card, PageHeader } from "@/components/ui";
import { ScoreBadge } from "../leads/badges";
import { Today } from "./today";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { user, studio, role } = ctx;
  const { denied } = await searchParams;

  const settings = await getStudioSettings(studio.id);
  const orders = can(role, "view_procurement") ? await listOrders(studio.id) : [];
  const bills = can(role, "approve_spend") ? await auditBills(db, studio.id) : [];
  const [quotes, todos, jobs] = await Promise.all([listQuotes(ctx), listTasks(ctx, { mine: true }), listJobs(ctx)]);
  const now = today();
  const days = weekOf(now);
  const rows = await db
    .select({
      id: leads.id,
      title: leads.title,
      clientName: clients.name,
      phone: clients.phone,
      stage: leads.stage,
      community: leads.community,
      score: leads.score,
      budgetMaxAed: leads.budgetMaxAed,
      wonValueAed: leads.wonValueAed,
      createdAt: leads.createdAt,
      assignedAt: leads.assignedAt,
      firstContactAt: leads.firstContactAt,
      closedAt: leads.closedAt,
      ownerId: leads.ownerId,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(visibleLeads(ctx))
    .orderBy(desc(leads.score));

  const open = rows.filter((r) => OPEN_STAGES.includes(r.stage));
  const overdue = open.filter((r) => isOverdue(r, settings.speedToLeadMinutes));
  const cashCows = open.filter((r) => isCashCow(r.score, r.budgetMaxAed));
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const wonThisMonth = rows.filter((r) => r.stage === "won" && r.closedAt && r.closedAt >= monthStart);
  const closed = rows.filter((r) => r.stage === "won" || r.stage === "lost");
  const winRate = closed.length ? Math.round((rows.filter((r) => r.stage === "won").length / closed.length) * 100) : null;

  const pipeline = OPEN_STAGES.map((stage) => {
    const inStage = open.filter((r) => r.stage === stage);
    return { stage, count: inStage.length, value: inStage.reduce((sum, r) => sum + (r.budgetMaxAed ?? 0), 0) };
  });
  const tasks = tasksFor({ me: { id: user.id, role }, minutes: settings.speedToLeadMinutes, leads: open, orders, bills, quotes, todos: todos.filter((t) => !t.doneAt), jobs, today: now });
  const mine = await workLog(studio.id, user.id, days[0]);
  const doneOn = (day: string) => mine.filter((at) => today(at) === day).length;
  const biggest = Math.max(1, ...pipeline.map((s) => s.value));

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(" ")[0]}`}
        description={new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" }).format(new Date())}
        actions={
          SELLING_ROLES.includes(role) && (
            <Link href="/leads/new" className="press rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700">Add lead</Link>
          )
        }
      />
      {denied && (
        <div className="mb-6">
          <Alert kind="error">Your role doesn&apos;t have access to that page.</Alert>
        </div>
      )}

      <Today tasks={tasks} done={doneOn(now)} week={days.map((day) => ({ day, count: doneOn(day) }))} today={now} />

      {cashCows.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">Your best opportunities</h2>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {cashCows.slice(0, 4).map((r) => (
              <li key={r.id}>
                <Link href={`/leads/${r.id}`} className="lift block overflow-hidden rounded-2xl border border-black/5 bg-white shadow-card">
                  <Material id={r.id} className="h-24 sm:h-28" />
                  <span className="block p-4">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{r.clientName}</span>
                      <ScoreBadge score={r.score} />
                    </span>
                    <span className="mt-1 block truncate text-sm text-neutral-600">{STAGE_LABEL[r.stage]}{r.community && `, ${r.community}`}</span>
                    <span className="mt-2 block text-sm font-medium tabular-nums">{aed(r.budgetMaxAed)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Open leads" value={String(open.length)} hint={aed(open.reduce((s, r) => s + (r.budgetMaxAed ?? 0), 0)) + " in budgets"} />
        <Stat label="Not contacted in time" value={String(overdue.length)} hint={`Target: ${settings.speedToLeadMinutes} min`} alert={overdue.length > 0} />
        <Stat label="Won this month" value={aed(wonThisMonth.reduce((s, r) => s + (r.wonValueAed ?? 0), 0))} hint={`${wonThisMonth.length} jobs`} />
        <Stat label="Win rate" value={winRate == null ? "—" : `${winRate}%`} hint={`${closed.length} closed leads`} />
      </div>

      {open.length === 0 && (
        <Card className="mb-8">
          <h2 className="font-semibold">Get started</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-neutral-700">
            <li>
              <Link href="/leads/new" className="link">Add your first lead</Link> — it&apos;s scored and
              assigned automatically.
            </li>
            {can(role, "manage_team") && (
              <li>
                <Link href="/team" className="link">Invite your team and referral partners</Link>.
              </li>
            )}
            {can(role, "manage_settings") && (
              <li>
                <Link href="/settings" className="link">Set your branding, margin and response time</Link>.
              </li>
            )}
          </ol>
        </Card>
      )}

      {open.length > 0 && (
        <Card className="mb-8">
          <h2 className="text-lg font-semibold tracking-tight">Pipeline</h2>
          <ul className="mt-5 space-y-4">
            {pipeline.map((s) => (
              <li key={s.stage} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-4 text-sm">
                <span>{STAGE_LABEL[s.stage]} <span className="text-neutral-500">{s.count}</span></span>
                <span className="h-2 rounded-full bg-neutral-100">
                  <span className="grow-x block h-2 rounded-full bg-neutral-900" style={{ width: `${(s.value / biggest) * 100}%` }} />
                </span>
                <span className="w-28 text-right tabular-nums text-neutral-600">{s.value ? aed(s.value) : "—"}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Stat({ label, value, hint, alert }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return (
    <Card className={`p-4 sm:p-5 ${alert ? "border-red-200" : ""}`}>
      <p className="text-sm text-neutral-500">{label}</p>
      <p className={`mt-1 whitespace-nowrap text-lg font-semibold tracking-tight tabular-nums sm:text-2xl ${alert ? "text-red-700" : ""}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </Card>
  );
}

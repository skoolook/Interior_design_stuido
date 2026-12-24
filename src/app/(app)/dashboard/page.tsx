import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { dayOf } from "@/lib/day";
import { OPEN_STAGES, SALES_DESK, STAGE_LABEL, aed, isCashCow, isOverdue } from "@/lib/leads";
import { plural, today } from "@/lib/procurement";
import { workLog } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { board, sellers } from "@/lib/team-data";
import { isDemo } from "@/lib/demo-account";
import { greeting, hourNow, weekOf } from "@/lib/today";
import { Material } from "@/components/material";
import { WindowScene } from "@/components/window-scene";
import { Doors } from "./doors";
import { Alert, Card } from "@/components/ui";
import { ScoreBadge } from "../leads/badges";
import { RolePanels } from "./panels";
import { Setup } from "./setup";
import { Today } from "./today";

export const metadata: Metadata = { title: "My day" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { user, studio, role } = ctx;
  const { denied } = await searchParams;

  const desk = SALES_DESK.includes(role);
  const [day, people, moves] = await Promise.all([dayOf(ctx), can(role, "manage_team") ? sellers(studio.id) : role === "salesperson" ? sellers(studio.id, user.id) : [], board(ctx)]);
  const { settings, orders, quotes, jobs, collect, rows, open, tasks, later, now } = day;
  const days = weekOf(now);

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
  const mine = await workLog(studio.id, user.id, days[0]);
  const doneOn = (day: string) => mine.filter((at) => today(at) === day).length;
  const biggest = Math.max(1, ...pipeline.map((s) => s.value));

  return (
    <>
      <WindowScene hour={hourNow()}>
        <p className="font-medium text-[var(--soft)]">{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" }).format(new Date())}</p>
        <h1 className="mt-2 text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.035em] sm:text-6xl">{greeting()}, {user.name.split(" ")[0]}</h1>
        <p className="mt-4 max-w-sm text-pretty text-lg text-[var(--soft)]">{tasks.length ? <>{plural(tasks.length, "thing")} for you today. First: {tasks[0].title.charAt(0).toLowerCase() + tasks[0].title.slice(1)}.</> : "Nothing is waiting for you."}</p>
        {tasks[0] && <Link href="/focus" className="press mt-6 inline-flex rounded-full bg-[var(--ink)] px-6 py-3 text-sm font-medium text-[var(--wall)] hover:opacity-85">{tasks.length > 1 ? "Go through them one by one" : "Start with this"}</Link>}
      </WindowScene>
      {denied && (
        <div className="mb-6">
          <Alert kind="error">Your role doesn&apos;t have access to that page.</Alert>
        </div>
      )}

      {can(role, "manage_settings") && !isDemo(user.email) && <Setup ctx={ctx} />}
      <Doors role={role} />
      <Today tasks={tasks} later={later} done={doneOn(now)} week={days.map((day) => ({ day, count: doneOn(day) }))} today={now} />

      <RolePanels role={role} userId={user.id} moves={moves} quotes={quotes} jobs={jobs} orders={orders} people={people} collect={collect} today={now} />

      {desk && cashCows.length > 0 && (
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

      {desk && <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Open leads" value={String(open.length)} hint={aed(open.reduce((s, r) => s + (r.budgetMaxAed ?? 0), 0)) + " in budgets"} />
        <Stat label="Not contacted in time" value={String(overdue.length)} hint={`Target: ${settings.speedToLeadMinutes} min`} alert={overdue.length > 0} />
        <Stat label="Won this month" value={aed(wonThisMonth.reduce((s, r) => s + (r.wonValueAed ?? 0), 0))} hint={plural(wonThisMonth.length, "job")} />
        <Stat label="Win rate" value={winRate == null ? "—" : `${winRate}%`} hint={plural(closed.length, "closed lead")} />
      </div>}

      {desk && open.length > 0 && (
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

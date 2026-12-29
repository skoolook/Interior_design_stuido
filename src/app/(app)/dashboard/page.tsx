import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { readMore, readable } from "@/lib/made";
import { alone } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { dayOf } from "@/lib/day";
import { SALES_DESK, SELLING_ROLES, STAGE_LABEL, aed, isCashCow, isOverdue } from "@/lib/leads";
import { addDays, moneyShort, plural, today } from "@/lib/procurement";
import { workLog } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { board, sellers } from "@/lib/team-data";
import { isDemo } from "@/lib/demo-account";
import { greeting, hourNow, weekOf } from "@/lib/today";
import { Material } from "@/components/material";
import { habitsOf } from "@/lib/habit-service";
import { habitText } from "@/lib/habits";
import { actorOf } from "@/lib/procurement-data";
import { cardOf, ideasOf } from "@/lib/idea-service";
import { CHIPS } from "@/lib/ask";
import { Ask } from "./ask";
import { Ideas } from "./ideas";
import { departments } from "@/lib/department-service";
import { Departments } from "./departments";
import { companyOf } from "@/lib/coach-service";
import { CompanyCard } from "../overview/track";
import { visitsAhead } from "@/lib/move-service";
import { RouteCard } from "../logistics/route-card";
import { Doors } from "./doors";
import { HabitCard } from "./habit-card";
import { Rooms } from "./rooms";
import { Slabs } from "./slabs";
import { StudioRoom, type Pin } from "./studio-room";
import { Climb, Coming, DayRing } from "./pulse";
import { Alert, Card } from "@/components/ui";
import { ScoreBadge } from "../leads/badges";
import { RolePanels } from "./panels";
import { Setup } from "./setup";
import { Today } from "./today";
import { Assistant } from "./assistant";
import { cashWeeks } from "@/lib/cash";
import { deskOf } from "@/lib/assistant-service";

export const metadata: Metadata = { title: "My day" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { user, studio, role } = ctx;
  const { denied } = await searchParams;
  const speaks = await tongue(), { t, around, lang, list } = speaks;

  const desk = SALES_DESK.includes(role);
  const [day, habits, people, moves] = await Promise.all([dayOf(ctx), habitsOf(actorOf(ctx)), can(role, "manage_team") ? sellers(studio.id) : role === "salesperson" ? sellers(studio.id, user.id) : [], board(ctx)]);
  const { settings, orders, quotes, jobs, collect, rows, open, later, now } = day;
  const routes = SELLING_ROLES.includes(role) ? await visitsAhead(ctx) : [];
  const [ideas, depts] = await Promise.all([ideasOf(ctx, day).then((l) => l.map(cardOf)), can(role, "manage_team") ? departments(ctx, day) : null]);
  const company = depts ? await companyOf(ctx, { day, depts }) : null;
  const assistant = await deskOf(ctx, { tasks: day.tasks.filter((t) => !ideas.some((i) => i.covers === t.key)), ready: ideas.length });
  // What a yes settles isn't listed a second time.
  const tasks = day.tasks.filter((t) => !ideas.some((i) => i.covers === t.key));
  const days = weekOf(now);

  const overdue = open.filter((r) => isOverdue(r, settings.speedToLeadMinutes));
  const cashCows = open.filter((r) => isCashCow(r.score, r.budgetMaxAed));
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const wonThisMonth = rows.filter((r) => r.stage === "won" && r.closedAt && r.closedAt >= monthStart);
  const closed = rows.filter((r) => r.stage === "won" || r.stage === "lost");
  const winRate = closed.length ? Math.round((rows.filter((r) => r.stage === "won").length / closed.length) * 100) : null;

  const mine = await workLog(studio.id, user.id, days[0]);
  const doneOn = (day: string) => mine.filter((at) => today(at) === day).length;

  const hour = hourNow();
  const date = new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" }).format(new Date());
  // What the things in the room stand for, as far as this person may see it.
  const pin = (on: Pin["on"], href: string, n: number, one: string, many: string, hot = false): Pin | false => n > 0 && { on, href, n, label: t(n === 1 ? one : many), hot };
  const running = orders.filter((o) => o.open);
  const pins = [
    desk && pin("window", "/leads", open.length, "open deal", "open deals"),
    pin("shelf", "/procurement/orders", running.length, "order on its way", "orders on their way", running.some((o) => o.daysLate > 0)),
    pin("art", "/projects", jobs.filter((j) => !j.over && j.health).length, "job being built", "jobs being built"),
    pin("table", "/quotes", quotes.filter((q) => ["requested", "pricing", "approval"].includes(q.status)).length, "quotation to finish", "quotations to finish"),
    pin("sofa", "/focus", tasks.length, "thing for you today", "things for you today", tasks.some((x) => x.late)),
  ].filter((p): p is Pin => !!p);
  const weeks = collect && cashWeeks(collect.rows.map((p) => ({ dueOn: p.dueOn, fils: p.grossFils })), [], now);
  const [y, m, d] = now.split("-").map(Number);
  const seller = role === "salesperson" ? people.find((p) => p.id === user.id) : undefined;
  const climb = people.length > 0 ? {
    wins: rows.filter((r) => r.stage === "won" && r.closedAt && today(r.closedAt).startsWith(now.slice(0, 7))).map((r) => ({ day: Number(today(r.closedAt!).slice(8)), aed: r.wonValueAed ?? 0 })),
    targetAed: people.reduce((s, p) => s + (p.targetAed ?? 0), 0), day: d, days: new Date(Date.UTC(y, m, 0)).getUTCDate(), own: role === "salesperson",
    note: company?.pace?.likelyFils ? readable(speaks, `Open quotations usually bring about ${moneyShort(company.pace.likelyFils)} more.`) : seller ? readable(speaks, `${plural(seller.quotes, "quotation")} sent, ${plural(seller.talks, "call or visit", "calls and visits")} logged, ${plural(seller.wonCount, "job")} won.`) : undefined,
    call: seller?.goal.toCall,
  } : null;

  const panels = <RolePanels role={role} userId={user.id} moves={moves} quotes={quotes} orders={orders} people={people} collect={collect} today={now} speaks={speaks} />;
  return (
    <div {...around}>
      <div data-hour={hour < 11 ? "morning" : hour < 16 ? "day" : "evening"}>
        <Ask
          chips={CHIPS[role] ?? CHIPS.salesperson!}
          hello={{ date, title: lang === "ar" ? `${t(greeting())}، ${alone(user.name.split(" ")[0])}` : `${greeting()}, ${user.name.split(" ")[0]}`, lines: assistant.lines.map((l) => readable(speaks, l)), ring: <DayRing t={t} done={doneOn(now)} open={tasks.length} late={tasks.filter((t) => t.late).length} />, start: tasks.length > 1 ? t("Go through them one by one") : tasks.length ? t("Start with this") : undefined }}
        >
          <StudioRoom hour={hour} pins={pins} t={t} />
        </Ask>
      </div>
      {denied && (
        <div className="mb-6">
          <Alert kind="error">{t("Your role doesn't have access to that page.")}</Alert>
        </div>
      )}

      {can(role, "manage_settings") && !isDemo(user.email) && <Setup ctx={ctx} speaks={speaks} />}
      {(climb || collect) && (
        <div className="mb-8 grid gap-4 lg:grid-cols-6 lg:gap-5">
          {climb && <Climb {...climb} t={t} wide={!collect} />}
          {collect && <Coming rows={weeks!.rows} total={collect.rows.reduce((s, p) => s + p.grossFils, 0)} wide={!climb} speaks={speaks} />}
        </div>
      )}
      {desk && <Slabs deals={open} speaks={speaks} />}
      {company && (company.people.length > 0 || company.moves.length > 0) && <CompanyCard c={company} speaks={speaks} />}
      <Ideas ideas={ideas} speaks={speaks} />
      <Assistant desk={assistant} speaks={speaks} />
      {habits[0] && <HabitCard key={habits[0].key} id={habits[0].key} seen={readable(speaks, habitText(habits[0]).seen)} offer={readable(speaks, habitText(habits[0]).offer)} />}
      <Today tasks={tasks} later={later} done={doneOn(now)} week={days.map((day) => ({ day, count: doneOn(day) }))} today={now} speaks={speaks} />

      {routes.length > 0 && <div className="mb-8 grid gap-4 *:min-w-0 md:grid-cols-2">{routes.slice(0, 2).map((r) => <RouteCard key={r.day} r={r} speaks={speaks} />)}</div>}
      {depts && <Departments rows={depts.rows} runs={depts.runs.filter((r) => !r.problem && r.dept !== "all" && r.createdAt >= new Date(`${addDays(now, -6)}T00:00:00+04:00`)).length} speaks={speaks} />}
      {role === "salesperson" && panels}
      {role !== "salesperson" && role !== "sales_coordinator" && role !== "accountant" && role !== "estimator" && <Rooms jobs={jobs} speaks={speaks} />}

      <details className="group mb-8">
        <summary className="press mx-auto flex w-fit cursor-pointer list-none items-center gap-2 rounded-full border border-black/10 bg-white px-6 py-3 font-medium shadow-card [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">{t("Show everything")}</span><span className="hidden group-open:inline">{t("Show less")}</span></summary>
        <div className="mt-8">
      <Doors role={role} t={t} />
      {role !== "salesperson" && panels}

      {desk && cashCows.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">{t("Your best opportunities")}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {cashCows.slice(0, 4).map((r) => (
              <li key={r.id}>
                <Link href={`/leads/${r.id}`} className="lift block overflow-hidden rounded-2xl border border-black/5 bg-white shadow-card">
                  <Material id={r.id} className="h-24 sm:h-28" />
                  <span className="block p-4">
                    <span className="flex items-start justify-between gap-2">
                      <span dir="auto" className="min-w-0 truncate font-medium">{r.clientName}</span>
                      <ScoreBadge score={r.score} t={t} />
                    </span>
                    <span className="mt-1 block truncate text-sm text-neutral-600">{list([readMore(speaks, STAGE_LABEL[r.stage]), r.community])}</span>
                    <span className="mt-2 block text-sm font-medium tabular-nums">{aed(r.budgetMaxAed)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {desk && <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Open leads")} value={String(open.length)} hint={t("{money} in budgets", { money: aed(open.reduce((s, r) => s + (r.budgetMaxAed ?? 0), 0)) })} />
        <Stat label={t("Not contacted in time")} value={String(overdue.length)} hint={t("Target: {n} min", { n: settings.speedToLeadMinutes })} alert={overdue.length > 0} />
        <Stat label={t("Won this month")} value={aed(wonThisMonth.reduce((s, r) => s + (r.wonValueAed ?? 0), 0))} hint={readable(speaks, plural(wonThisMonth.length, "job"))} />
        <Stat label={t("Win rate")} value={winRate == null ? "—" : `${winRate}%`} hint={readable(speaks, plural(closed.length, "closed lead"))} />
      </div>}

        </div>
      </details>
    </div>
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

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { getStudioSettings, visibleLeads } from "@/lib/lead-data";
import { OPEN_STAGES, aed, isCashCow, isOverdue, timeAgo } from "@/lib/leads";
import { listOrders } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { Alert, Card, PageHeader } from "@/components/ui";
import { ScoreBadge } from "../leads/badges";

export const metadata: Metadata = { title: "Dashboard" };

const roadmap = [
  { week: "Week 4", title: "AI sales assistant", text: "Voice-note qualification and client profile, including taste inputs and competitors." },
  { week: "Week 5–6", title: "Site survey app", text: "Photo checklist, double-checked measurements, authority and logistics." },
  { week: "Week 7", title: "Rate library", text: "Import past quotations from PDF and Excel." },
  { week: "Week 8–9", title: "Design options", text: "Two to three options with layouts, renders and materials." },
  { week: "Week 10–11", title: "Quotation and proposal", text: "Negotiable quotes and proposals with client comments and approval." },
];

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { user, studio, role } = ctx;
  const { denied } = await searchParams;

  const settings = await getStudioSettings(studio.id);
  const orders = can(role, "view_procurement") ? await listOrders(studio.id) : [];
  const lateOrders = orders.filter((o) => o.daysLate > 0).length;
  const toApprove = can(role, "approve_spend") ? orders.filter((o) => o.status === "pending_approval").length : 0;
  const rows = await db
    .select({
      id: leads.id,
      title: leads.title,
      clientName: clients.name,
      stage: leads.stage,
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

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description={`You're working in ${studio.name}.`} />
      {denied && (
        <div className="mb-6">
          <Alert kind="error">Your role doesn&apos;t have access to that page.</Alert>
        </div>
      )}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open leads" value={String(open.length)} hint={aed(open.reduce((s, r) => s + (r.budgetMaxAed ?? 0), 0)) + " in budgets"} />
        <Stat label="Not contacted in time" value={String(overdue.length)} hint={`Target: ${settings.speedToLeadMinutes} min`} alert={overdue.length > 0} />
        <Stat label="Won this month" value={aed(wonThisMonth.reduce((s, r) => s + (r.wonValueAed ?? 0), 0))} hint={`${wonThisMonth.length} jobs`} />
        <Stat label="Win rate" value={winRate == null ? "—" : `${winRate}%`} hint={`${closed.length} closed leads`} />
      </div>

      {(lateOrders > 0 || toApprove > 0) && (
        <Card className="mb-8 flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/60 p-5 text-sm">
          <p>
            <span className="font-semibold">Procurement: </span>
            {[
              toApprove > 0 && `${toApprove} ${toApprove === 1 ? "order needs" : "orders need"} your approval`,
              lateOrders > 0 && `${lateOrders} ${lateOrders === 1 ? "delivery is" : "deliveries are"} late`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
          <Link href="/procurement" className="font-medium text-teal-700 hover:underline">Open procurement</Link>
        </Card>
      )}

      {(overdue.length > 0 || cashCows.length > 0) && (
        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          {overdue.length > 0 && (
            <LeadList title="Reach these now" tone="red" rows={overdue} note={(r) => `waiting ${timeAgo(r.assignedAt ?? r.createdAt).replace(" ago", "")}`} />
          )}
          {cashCows.length > 0 && (
            <LeadList title="Cash cows" tone="amber" rows={cashCows.slice(0, 6)} note={(r) => `up to ${aed(r.budgetMaxAed)}`} />
          )}
        </div>
      )}

      {open.length === 0 && (
        <Card className="mb-8 border-teal-200 bg-teal-50/50">
          <h2 className="font-semibold">Get started</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-stone-700">
            <li>
              <Link href="/leads/new" className="font-medium text-teal-700 hover:underline">Add your first lead</Link> — it&apos;s scored and
              assigned automatically.
            </li>
            {can(role, "manage_team") && (
              <li>
                <Link href="/team" className="font-medium text-teal-700 hover:underline">Invite your team and referral partners</Link>.
              </li>
            )}
            {can(role, "manage_settings") && (
              <li>
                <Link href="/settings" className="font-medium text-teal-700 hover:underline">Set your branding, margin and response time</Link>.
              </li>
            )}
          </ol>
        </Card>
      )}

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-stone-500">Coming next</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {roadmap.map((r) => (
          <Card key={r.title} className="p-5">
            <p className="text-xs font-medium text-teal-700">{r.week}</p>
            <h3 className="mt-1 font-semibold">{r.title}</h3>
            <p className="mt-2 text-sm text-stone-600">{r.text}</p>
          </Card>
        ))}
      </div>
    </>
  );
}

function Stat({ label, value, hint, alert }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return (
    <Card className={`p-5 ${alert ? "border-red-200 bg-red-50/40" : ""}`}>
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${alert ? "text-red-700" : ""}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </Card>
  );
}

type Row = { id: string; title: string; clientName: string; score: number; budgetMaxAed: number | null; assignedAt: Date | null; createdAt: Date };

function LeadList({ title, tone, rows, note }: { title: string; tone: "red" | "amber"; rows: Row[]; note: (r: Row) => string }) {
  return (
    <Card className="p-0">
      <h2 className={`border-b px-5 py-3 font-semibold ${tone === "red" ? "border-red-100 text-red-800" : "border-amber-100 text-amber-900"}`}>
        {title}
      </h2>
      <ul>
        {rows.map((r) => (
          <li key={r.id} className="border-b border-stone-100 last:border-0">
            <Link href={`/leads/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-stone-50">
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.clientName}</span>
                <span className="block truncate text-xs text-stone-500">{note(r)}</span>
              </span>
              <ScoreBadge score={r.score} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

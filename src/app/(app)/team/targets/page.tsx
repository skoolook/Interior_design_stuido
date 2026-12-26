import type { Metadata } from "next";
import Link from "next/link";
import { saveTargets, shareTarget } from "@/app/actions/customers";
import { setCommission } from "@/app/actions/lifecycle";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { funnelRows, monthName, targetsOf } from "@/lib/contact-service";
import { funnelOf, needFor } from "@/lib/funnel";
import { aed } from "@/lib/leads";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { SEGMENTS, SEGMENT_KEYS } from "@/lib/segments";
import { sellers } from "@/lib/team-data";
import { Empty } from "../../procurement/parts";

export const metadata: Metadata = { title: "Sales targets" };
const next = (m: string, by: number) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function TargetsPage({ searchParams }: PageProps<"/team/targets">) {
  const ctx = await requirePermission("manage_team");
  const now = today().slice(0, 7);
  const months = [now, next(now, 1), next(now, 2)];
  const asked = (await searchParams).month;
  const month = typeof asked === "string" && months.includes(asked) ? asked : now;
  const [people, rows] = await Promise.all([sellers(ctx.studio.id), funnelRows(actorOf(ctx), 365)]);
  const team = people.filter((p) => p.role === "salesperson" || p.targetAed);
  const goals = await targetsOf(ctx.studio.id, month, team.map((p) => p.id));
  const all = funnelOf(rows);
  const total = team.reduce((s, p) => s + (goals.get(p.id)?.total?.wonAed ?? p.targetAed ?? 0), 0);
  const it = needFor(total, all);
  return (
    <>
      <PageHeader title="Targets and commission" description="What each person should sell, for which customers, and the calls and quotations it takes to get there." />
      <nav aria-label="Month" className="mb-6 flex flex-wrap gap-2">{months.map((m) => <Link key={m} href={`/team/targets?month=${m}`} aria-current={m === month} className={cx("press rounded-full border px-4 py-2 text-sm font-medium", m === month ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>{monthName(m)}</Link>)}</nav>
      <div className="mb-6 grid items-start gap-6 lg:grid-cols-2">
        <Card className="bg-neutral-900 text-white">
          <p className="text-sm text-neutral-300">The team, {monthName(month)}</p>
          <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{aed(total)}</p>
          <dl className="mt-6 grid grid-cols-3 gap-4 text-sm [&_dd]:text-2xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-300"><div><dt>Jobs to win</dt><dd>{it.wins}</dd></div><div><dt>Quotations</dt><dd>{it.quotes}</dd></div><div><dt>New leads</dt><dd>{it.leads}</dd></div></dl>
          <p className="mt-5 text-sm text-neutral-300">{it.guess ? "Counted with usual figures: one lead in five is won. Your own take over after ten finished leads with three wins." : `Counted from your last 12 months: ${all.winRate}% of finished leads were won, at ${aed(it.average)} each.`}</p>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold tracking-tight">Share out the studio&apos;s goal</h2>
          <ActionForm action={shareTarget} hidden={{ month }} className="mt-4" buttons={[{ label: "Share it out", confirm: `Replace the totals of ${monthName(month)}?` }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sales for the month, AED" hint="Before VAT"><Input name="total" inputMode="numeric" required defaultValue={total || ""} key={total} /></Field>
              <Field label="How"><Select name="how" defaultValue="won"><option value="won">By what each won in 6 months</option><option value="even">The same for everyone</option></Select></Field>
            </div>
            <p className="text-sm text-neutral-600">Each salesperson also gets the number of quotations and calls it takes. You can change any of them below.</p>
          </ActionForm>
        </Card>
      </div>
      {!team.length && <Card className="p-0"><Empty>Invite a salesperson first. Targets are for people who sell.</Empty></Card>}
      <ul className="space-y-5">
        {team.map((p) => {
          const g = goals.get(p.id)!;
          const mine = funnelOf(rows.filter((r) => r.ownerId === p.id));
          return (
            <li key={p.id}>
              <Card>
                <h2 className="text-lg font-semibold tracking-tight">{p.name}</h2>
                <p className="text-sm text-neutral-600">In 12 months: {mine.won} {mine.won === 1 ? "job" : "jobs"} won, {aed(mine.wonAed)}{mine.winRate != null && `, ${mine.winRate}% of finished leads`}</p>
                <ActionForm key={month + JSON.stringify(g)} action={saveTargets} hidden={{ userId: p.id, month }} className="mt-5" buttons={[{ label: "Save", variant: "secondary" }]}>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Sales, AED"><Input name="wonAed" inputMode="numeric" defaultValue={g.total?.wonAed ?? p.targetAed ?? ""} /></Field>
                    <Field label="Quotations to send"><Input name="quotes" inputMode="numeric" defaultValue={g.total?.quotes ?? ""} /></Field>
                    <Field label="Calls and visits"><Input name="talks" inputMode="numeric" defaultValue={g.total?.talks ?? ""} /></Field>
                  </div>
                  <details open={g.parts.length > 0}>
                    <summary className="text-sm font-medium">Split it by kind of customer</summary>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{SEGMENT_KEYS.map((k) => <Field key={k} label={SEGMENTS[k].label}><Input name={`s-${k}`} inputMode="numeric" defaultValue={g.parts.find((x) => x.segment === k)?.wonAed ?? ""} /></Field>)}</div>
                  </details>
                </ActionForm>
                <ActionForm action={setCommission} hidden={{ userId: p.id }} className="mt-5 border-t border-neutral-200 pt-5" buttons={[{ label: "Save commission", variant: "secondary" }]}>
                  <Field label="Commission on what they sell, in percent" hint="Before VAT, earned when the client pays. Leave empty for none."><Input name="pct" inputMode="decimal" defaultValue={p.bps ? p.bps / 100 : ""} className="max-w-32" /></Field>
                </ActionForm>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

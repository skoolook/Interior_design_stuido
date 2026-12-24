import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { saveTarget } from "@/app/actions/work";
import { requireStudio } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { SELLING_ROLES, aed } from "@/lib/leads";
import { pctText } from "@/lib/lifecycle";
import { moneyShort } from "@/lib/procurement";
import { ROLE_LABELS, can } from "@/lib/roles";
import { segmentInfo } from "@/lib/segments";
import { sellers } from "@/lib/team-data";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, cx } from "@/components/ui";
import { Empty } from "../../procurement/parts";
import { TargetBar } from "../target";

export const metadata: Metadata = { title: "Sales results" };

const wait = (min: number | null) => (min == null ? "—" : min < 60 ? `${min} min` : min < 2_880 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1_440)} days`);

export default async function ResultsPage() {
  const ctx = await requireStudio();
  const manage = can(ctx.role, "manage_team");
  if (!manage && !SELLING_ROLES.includes(ctx.role)) redirect("/dashboard?denied=1");
  const [rows, settings] = await Promise.all([sellers(ctx.studio.id, manage ? undefined : ctx.user.id), getStudioSettings(ctx.studio.id)]);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "Asia/Dubai" }).format(new Date());
  // Managers and owners who don't sell only add noise.
  const shown = rows.filter((r) => !manage || r.role === "salesperson" || r.open || r.wonCount || r.quotes || r.targetAed);
  return (
    <>
      <PageHeader title={manage ? "Sales results" : "My results"} description={`${month} so far. Everything here is counted from the work itself.`} />
      <div className="grid gap-5 lg:grid-cols-2">
        {shown.map((p) => {
          const slow = p.firstCallMin != null && p.firstCallMin > settings.speedToLeadMinutes;
          return (
            <Card key={p.id}>
              <div className="flex items-center gap-4">
                <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-neutral-900 text-lg font-semibold text-white">{p.name.slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0"><h2 className="truncate text-lg font-semibold tracking-tight">{p.name}</h2><p className="text-sm text-neutral-600">{ROLE_LABELS[p.role]}</p></div>
              </div>
              <div className="mt-5"><TargetBar wonAed={p.wonAed} targetAed={p.targetAed} /></div>
              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3 [&_dd]:mt-0.5 [&_dd]:text-lg [&_dd]:font-semibold [&_dd]:tracking-tight [&_dd]:tabular-nums [&_dt]:text-neutral-600">
                <div><dt>First call, typical</dt><dd className={cx(slow && "text-red-700")}>{wait(p.firstCallMin)}</dd></div>
                <div><dt>Calls and visits</dt><dd>{p.talks}{p.goal.total?.talks ? <span className="text-sm font-normal text-neutral-600"> of {p.goal.total.talks}</span> : null}</dd></div>
                <div><dt>Win rate</dt><dd>{p.winRate == null ? "—" : `${p.winRate}%`}</dd></div>
                <div><dt>Quotations sent</dt><dd>{p.quotes}{p.goal.total?.quotes ? <span className="text-sm font-normal text-neutral-600"> of {p.goal.total.quotes}</span> : null}{p.quotes > 0 && <span className="block text-xs font-normal text-neutral-600">{moneyShort(p.quotedFils)}</span>}</dd></div>
                <div><dt>Jobs won</dt><dd>{p.wonCount}</dd></div>
                <div><dt>Open leads</dt><dd>{p.open}{p.openAed > 0 && <span className="block text-xs font-normal text-neutral-600">{aed(p.openAed)} in budgets</span>}</dd></div>
                {p.bps > 0 && <div><dt>Commission earned</dt><dd>{moneyShort(p.earnedFils)}<span className="block text-xs font-normal text-neutral-600">{pctText(p.bps)} of what clients paid this month{p.comingFils > 0 && `. ${moneyShort(p.comingFils)} from this month's jobs comes as they pay`}</span></dd></div>}
              </dl>
              {p.goal.parts.length > 0 && <ul className="mt-6 space-y-3 border-t border-neutral-200 pt-5 text-sm" aria-label="By kind of customer">{p.goal.parts.map((s) => <li key={s.segment}><span className="flex justify-between gap-4"><span>{segmentInfo(s.segment).label}</span><span className="tabular-nums text-neutral-600">{aed(s.doneAed)} of {aed(s.wonAed)}</span></span><span className="mt-1.5 block h-1.5 rounded-full bg-neutral-200"><span className="block h-1.5 rounded-full bg-neutral-900" style={{ width: `${Math.min(100, (s.doneAed / s.wonAed) * 100)}%` }} /></span></li>)}</ul>}
              {manage && (
                <details className="mt-5 border-t border-neutral-200 pt-4">
                  <summary className="text-sm font-medium">{p.targetAed ? "Change the usual target" : "Set a usual target"}</summary>
                  <ActionForm action={saveTarget} hidden={{ id: p.membershipId }} buttons={[{ label: "Save target" }]} className="mt-4">
                    <Field label="Sales to win each month, in AED" hint="Before VAT. Used in months without a target of their own. Leave empty for none."><Input name="target" inputMode="numeric" defaultValue={p.targetAed ?? ""} /></Field>
                  </ActionForm>
                </details>
              )}
            </Card>
          );
        })}
      </div>
      {shown.length === 0 && <Card className="p-0"><Empty>Invite a salesperson to see their results here.</Empty></Card>}
      {shown.length > 0 && <p className="mt-6 text-sm text-neutral-600">First call is the usual wait of the last 60 days. Your target is {settings.speedToLeadMinutes} minutes.</p>}
    </>
  );
}

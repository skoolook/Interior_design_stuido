import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { decideSpending, dropSpending, noteSpending, payBack, sendReceipt } from "@/app/actions/spending";
import { ActionForm } from "@/components/action-form";
import { ReceiptField } from "@/components/receipt-field";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { listExpenses, type ExpenseRow } from "@/lib/expense-service";
import { KINDS, isKind } from "@/lib/expenses";
import { addDays, dayText, money, moneyShort, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listJobs } from "@/lib/studio-data";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, linkClass } from "../procurement/parts";

export const metadata: Metadata = { title: "Spending" };

const SHOWN = 60;

export default async function SpendingPage({ searchParams }: PageProps<"/spending">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { job } = await searchParams;
  const [{ rows, owed, all }, jobs] = await Promise.all([listExpenses(ctx), listJobs(ctx)]);
  const now = today(), me = ctx.user.id;
  const decide = can(ctx.role, "approve_spend"), pays = can(ctx.role, "manage_money");
  const open = rows.filter((e) => e.status === "pending");
  const rest = rows.filter((e) => e.status !== "pending");
  const month = rows.filter((e) => e.status !== "rejected" && e.spentOn.slice(0, 7) === now.slice(0, 7));
  const sum = (l: ExpenseRow[]) => l.reduce((s, e) => s + e.grossFils, 0);
  const mine = owed.find((o) => o.id === me);

  const line = (e: ExpenseRow) => {
    const own = e.byId === me;
    return (
      <li key={e.id} id={e.id} className="scroll-mt-24 px-5 py-4 target:bg-amber-50/60">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <p className="font-medium">{e.what}{e.paidTo && <span className="font-normal text-neutral-600">, {e.paidTo}</span>}</p>
            <p className="text-sm text-neutral-600">{[dayText(e.spentOn), e.job ?? "Office", isKind(e.kind) ? KINDS[e.kind] : e.kind, all && (own ? "You" : (e.by ?? "Former colleague"))].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold tabular-nums">{money(e.grossFils)}</p>
            {e.vatFils > 0 && <p className="text-xs text-neutral-600">VAT {money(e.vatFils)}</p>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {e.status === "rejected" ? <Tag tone="red">Not approved</Tag> : e.status === "pending" ? <Tag tone="amber">Waiting for a yes</Tag> : !e.ownPocket ? <Tag>Approved</Tag> : e.repaidOn ? <Tag>Paid back {dayText(e.repaidOn)}</Tag> : <Tag tone="outline">To pay back</Tag>}
          {!e.ownPocket && <span className="text-neutral-600">With the studio&apos;s money</span>}
          {e.hasReceipt ? <a className={linkClass} href={`/receipt/${e.id}`} target="_blank" rel="noreferrer">Receipt</a> : <span className="text-neutral-600">No receipt yet</span>}
        </div>
        {e.reason && <p className="mt-2 text-sm text-red-700">{e.reason}</p>}
        {e.warn && decide && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">{e.warn}</p>}
        {!e.hasReceipt && e.status !== "rejected" && (own || pays) && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">Add the receipt</summary>
            <ActionForm action={sendReceipt} hidden={{ id: e.id }} buttons={[{ label: "Send" }]} className="mt-3 max-w-md space-y-3">
              <ReceiptField required />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxInvoice" /> It is a tax invoice with 5% VAT</label>
            </ActionForm>
          </details>
        )}
        <div className="mt-3 flex flex-wrap items-start gap-3 empty:hidden">
          {e.status === "pending" && decide && (!own || ctx.role === "owner") && (
            <>
              <ActionForm action={decideSpending} hidden={{ id: e.id }} buttons={[{ label: "Approve", intent: "yes" }]} />
              <details>
                <summary className="cursor-pointer gap-3 px-2 py-2 text-sm font-medium">No</summary>
                <ActionForm action={decideSpending} hidden={{ id: e.id }} buttons={[{ label: "Send it back", intent: "no", variant: "secondary" }]} className="mt-2 space-y-3">
                  <Field label="Why not?"><Input name="reason" required maxLength={200} /></Field>
                </ActionForm>
              </details>
            </>
          )}
          {own && (e.status !== "approved" || (ctx.role === "owner" && !e.repaidOn)) && <ActionForm action={dropSpending} hidden={{ id: e.id }} buttons={[{ label: "Take it off", variant: "ghost", confirm: "Take this off the list?" }]} />}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Spending" description={all ? "What people paid without an order: taxis, screws, extra hands. It goes into each job's costs by itself." : "What you paid for the studio, and what you get back."} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Waiting for a yes" value={moneyShort(sum(open))} hint={`${open.length} ${open.length === 1 ? "entry" : "entries"}`} />
        <Stat label={all ? "To pay back" : "You get back"} value={moneyShort(all ? owed.reduce((s, o) => s + o.fils, 0) : (mine?.fils ?? 0))} hint={all ? `To ${owed.length} ${owed.length === 1 ? "person" : "people"}` : "Approved"} />
        <Stat label="Spent this month" value={moneyShort(sum(month))} hint={all ? "By everyone" : "By you"} />
        <Stat label="Without a receipt" value={String(rows.filter((e) => !e.hasReceipt && e.status !== "rejected").length)} hint="No VAT comes back without one" />
      </div>

      <Card className="mb-6">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">What did you pay for?</h2>
        <ActionForm action={noteSpending} resetOnOk buttons={[{ label: "Note it" }]} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Amount on the receipt (AED)"><Input name="amount" inputMode="decimal" required /></Field>
            <Field label="For what?"><Input name="what" required maxLength={120} placeholder="Taxi to the site" /></Field>
            <Field label="Kind"><Select name="kind" defaultValue="transport">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Job"><Select name="leadId" defaultValue={typeof job === "string" ? job : ""}><option value="">Office, not for a job</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
            <Field label="Day"><Input name="spentOn" type="date" required defaultValue={now} max={now} min={addDays(now, -365)} /></Field>
            <Field label="Who paid?"><Select name="from"><option value="me">I did, from my own pocket</option><option value="studio">The studio&apos;s cash or card</option></Select></Field>
            <Field label="Paid to" hint="Optional"><Input name="paidTo" maxLength={120} /></Field>
            <ReceiptField />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxInvoice" /> The receipt is a tax invoice with 5% VAT</label>
        </ActionForm>
      </Card>

      {pays && owed.length > 0 && (
        <Section title="Pay back">
          <ul className="divide-y divide-neutral-100">
            {owed.map((o) => (
              <li key={o.id} className="flex flex-wrap items-end justify-between gap-4 px-5 py-4">
                <div><p className="font-medium">{o.name}</p><p className="text-sm text-neutral-600">{money(o.fils)} for {o.n} {o.n === 1 ? "thing" : "things"}</p></div>
                <ActionForm action={payBack} hidden={{ byId: o.id, fils: String(o.fils) }} buttons={[{ label: "Paid back", variant: "secondary", confirm: `Did ${o.name} get ${money(o.fils)}?` }]} className="flex flex-wrap items-end gap-3">
                  <Field label="Paid on"><Input name="on" type="date" required defaultValue={now} max={now} /></Field>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {open.length > 0 && <Section title="Waiting for a yes"><ul className="divide-y divide-neutral-100">{open.map(line)}</ul></Section>}
      <Section title="The last six months" aside={pays && <Link className={`${linkClass} text-sm`} href="/accounts/export">Export</Link>}>
        {rest.length ? <ul className="divide-y divide-neutral-100">{rest.slice(0, SHOWN).map(line)}</ul> : <Empty>{all ? "Nobody has noted any spending yet." : "Nothing noted yet."}</Empty>}
        {rest.length > SHOWN && <p className="px-5 py-3 text-sm text-neutral-600">And {rest.length - SHOWN} older ones, in the export.</p>}
      </Section>
    </>
  );
}

import type { Metadata } from "next";
import { dropOpen, sortLine } from "@/app/actions/bank";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader, Select } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { LABELS, type Paper } from "@/lib/bank";
import { bankOf } from "@/lib/bank-service";
import { dayText, money, plural } from "@/lib/procurement";
import { Section, Stat } from "../../procurement/parts";
import { StatementReader } from "./reader";

export const metadata: Metadata = { title: "Bank" };

const nameOf = (p: Paper) => (p.no ? `${p.no}, ${p.who}` : p.who);
const SAYS = { client: "Invoice", refund: "Credit note", bill: "Bill", expense: "Spending" };

export default async function BankPage() {
  const { studio } = await requirePermission("manage_money");
  const b = await bankOf(studio.id);
  return (
    <>
      <PageHeader title="Bank" description="Add your bank statement. Fitwise finds what each line paid, and you say yes." />
      <Card className="mb-6"><StatementReader /></Card>
      {b.all > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label="Sorted out" value={`${b.sorted} of ${b.all}`} hint={`${dayText(b.from!)} to ${dayText(b.to!)}`} />
          <Stat label="To sort out" value={String(b.open)} />
          <Stat label="Paid, not in the bank" value={String(b.unseen.length)} />
        </div>
      )}
      {b.all > 0 && (
        <Section title="To sort out" aside={b.open > b.todo.length && <span className="text-sm text-neutral-600">The newest {b.todo.length} of {b.open}</span>}>
          {b.todo.length === 0 ? <p className="p-5 text-sm text-neutral-700">Every line is explained.</p> : (
            <ul className="divide-y divide-neutral-100">
              {b.todo.map((l) => (
                <li key={l.id} className="p-5 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0"><p className="break-words font-medium">{l.text}</p><p className="text-neutral-600">{dayText(l.day)}, {l.fils > 0 ? "money in" : "money out"}</p></div>
                    <p className="shrink-0 text-base font-semibold tabular-nums">{money(l.fils)}</p>
                  </div>
                  {l.options.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-2 text-neutral-700">{l.likely ? "This looks like it" : "The amount fits more than one"}</p>
                      <ul className="space-y-2">
                        {(l.likely ? l.options.slice(0, 1) : l.options).map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
                            <span className="min-w-0"><span className="block font-medium">{nameOf(p)}</span><span className="text-neutral-600">{SAYS[p.kind]}, {p.settledOn ? `marked as paid ${dayText(p.settledOn)}` : `made ${dayText(p.from)}, not paid yet`}</span></span>
                            <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: p.settledOn ? "Yes, that's it" : "Yes, mark it paid", intent: `${p.kind}:${p.id}`, variant: l.likely ? "primary" : "secondary" }]} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {l.several && (
                    <div className="mt-3 rounded-2xl bg-neutral-50 px-4 py-3">
                      <p className="mb-1 text-neutral-700">Together these are exactly this amount</p>
                      <ul className="mb-3">{l.several.map((p) => <li key={p.id} className="flex justify-between gap-3 py-1"><span className="font-medium">{nameOf(p)}</span><span className="shrink-0 tabular-nums">{money(p.fils)}</span></li>)}</ul>
                      <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: `Yes, mark all ${l.several.length} paid`, intent: l.several.map((p) => `${p.kind}:${p.id}`).join(",") }]} />
                    </div>
                  )}
                  {l.parts.length > 1 && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">It paid several</summary>
                      <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Mark these paid", intent: "several", variant: "secondary" }]} className="mt-3">
                        <ul className="mb-3">{l.parts.map((p) => <li key={p.id}><label className="flex min-h-11 items-center gap-3 py-1"><input type="checkbox" name="pick" value={`${p.kind}:${p.id}`} className="h-5 w-5 shrink-0 accent-neutral-900" /><span className="min-w-0 flex-1">{nameOf(p)}</span><span className="shrink-0 tabular-nums">{money(p.fils)}</span></label></li>)}</ul>
                      </ActionForm>
                    </details>
                  )}
                  <details className="mt-3">
                    <summary className="text-neutral-700">{l.options.length || l.several ? "It is something else" : "Say what it was"}</summary>
                    <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Save", intent: "name", variant: "secondary" }]} className="mt-3 max-w-sm space-y-3">
                      <Field label="What was it?"><Select name="label" defaultValue={/charge|fee|commission/i.test(l.text) ? "fee" : /salar|wps|payroll/i.test(l.text) ? "salary" : "other"}>{Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                    </ActionForm>
                    {l.fils < 0 && <p className="mt-3 text-neutral-600">A purchase that isn&apos;t in Fitwise yet? Note it under Spending first, so it counts in your costs.</p>}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {b.unseen.length > 0 && (
        <Section title="Marked as paid, but not in the bank">
          <p className="px-5 pt-4 text-sm text-neutral-700">Check these. The money may have moved in cash, through another account, or not at all.</p>
          <ul className="divide-y divide-neutral-100">{b.unseen.slice(0, 50).map((p) => <li key={p.id} className="flex items-start justify-between gap-4 px-5 py-4 text-sm"><span><span className="block font-medium">{nameOf(p)}</span><span className="text-neutral-600">{SAYS[p.kind]}, {dayText(p.settledOn!)}</span></span><span className="shrink-0 tabular-nums">{money(p.fils)}</span></li>)}</ul>
        </Section>
      )}
      {b.done.length > 0 && (
        <Section title="Sorted out">
          <details className="p-5 text-sm">
            <summary>The latest {plural(b.done.length, "line")}</summary>
            <ul className="mt-3 divide-y divide-neutral-100">
              {b.done.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-medium">{l.label ? LABELS[l.label] : l.papers.map((p) => (p ? nameOf(p) : "Removed since")).join(" and ")}</span><span className="break-words text-neutral-600">{dayText(l.day)}, {l.text}</span></span>
                  <span className="tabular-nums">{money(l.fils)}</span>
                  <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Undo", intent: "undo", variant: "ghost", confirm: l.label ? undefined : "The line goes back to the list. What is marked as paid stays marked as paid." }]} />
                </li>
              ))}
            </ul>
          </details>
        </Section>
      )}
      {b.open > 0 && <ActionForm action={dropOpen} buttons={[{ label: "Take out the lines that aren't sorted", variant: "ghost", confirm: `Take out ${plural(b.open, "line")}? For when you added the wrong file. You can add the statement again.` }]} />}
    </>
  );
}

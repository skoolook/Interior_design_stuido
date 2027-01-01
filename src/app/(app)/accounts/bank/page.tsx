import type { Metadata } from "next";
import { dropOpen, sortLine } from "@/app/actions/bank";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader, Select } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { LABELS, type Paper } from "@/lib/bank";
import { bankOf } from "@/lib/bank-service";
import { readable } from "@/lib/made";
import { money, plural } from "@/lib/procurement";
import { tongue } from "@/lib/tongue";
import { Section, Stat } from "../../procurement/parts";
import { StatementReader } from "./reader";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Bank" };

const nameOf = (p: Paper) => (p.no ? `${p.no}, ${p.who}` : p.who);
const SAYS = { client: "Invoice", part: "Part of an invoice", refund: "Credit note", bill: "Bill", expense: "Spending" };

export default async function BankPage({ searchParams }: PageProps<"/accounts/bank">) {
  const { studio } = await requirePermission("manage_money");
  const b = await bankOf(studio.id), speaks = await tongue(), { t, day, around } = speaks, cut = longer(await searchParams, t);
  const unseen = cut("unseen", b.unseen, { text: nameOf }), done = cut("done", b.done, { box: "py-4", text: (l) => `${l.text} ${l.fils / 100}` }), todo = cut("todo", b.todo, { text: (l) => `${l.text} ${l.fils / 100}` });
  return (
    <div {...around}>
      <PageHeader title={t("Bank")} description={t("Add your bank statement. Fitwise finds what each line paid, and you say yes.")} />
      <Card className="mb-6"><StatementReader /></Card>
      {b.all > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label={t("Sorted out")} value={t("{n} of {all}", { n: b.sorted, all: b.all })} hint={t("{from} to {to}", { from: day(b.from!), to: day(b.to!) })} />
          <Stat label={t("To sort out")} value={String(b.open)} />
          <Stat label={t("Paid, not in the bank")} value={String(b.unseen.length)} />
        </div>
      )}
      {b.all > 0 && (
        <Section title={t("To sort out")} aside={b.open > b.todo.length && <span className="text-sm text-neutral-600">{t("The newest {n} of {all}", { n: b.todo.length, all: b.open })}</span>}>
          {b.todo.length === 0 ? <p className="p-5 text-sm text-neutral-700">{t("Every line is explained.")}</p> : (
            <>{todo.find}<ul className="divide-y divide-neutral-100">
              {todo.rows.map((l) => (
                <li key={l.id} className="p-5 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0"><p className="break-words font-medium"><bdi>{l.text}</bdi></p><p className="text-neutral-600">{t(l.fils > 0 ? "{day}, money in" : "{day}, money out", { day: day(l.day) })}</p></div>
                    <p className="shrink-0 text-base font-semibold tabular-nums"><bdi dir="ltr">{money(l.fils)}</bdi></p>
                  </div>
                  {l.options.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-2 text-neutral-700">{t(l.likely ? "This looks like it" : "The amount fits more than one")}</p>
                      <ul className="space-y-2">
                        {(l.likely ? l.options.slice(0, 1) : l.options).map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
                            <span className="min-w-0"><span className="block font-medium"><bdi>{nameOf(p)}</bdi></span><span className="text-neutral-600">{t(SAYS[p.kind])}{t(", ")}{p.settledOn ? t("marked as paid {day}", { day: day(p.settledOn) }) : t("made {day}, not paid yet", { day: day(p.from) })}</span></span>
                            <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: p.settledOn ? "Yes, that's it" : "Yes, mark it paid", intent: `${p.kind}:${p.id}`, variant: l.likely ? "primary" : "secondary" }]} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {l.several && (
                    <div className="mt-3 rounded-2xl bg-neutral-50 px-4 py-3">
                      <p className="mb-1 text-neutral-700">{t("Together these are exactly this amount")}</p>
                      <ul className="mb-3">{l.several.map((p) => <li key={p.id} className="flex justify-between gap-3 py-1"><span className="font-medium"><bdi>{nameOf(p)}</bdi></span><span className="shrink-0 tabular-nums"><bdi dir="ltr">{money(p.fils)}</bdi></span></li>)}</ul>
                      <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: t("Yes, mark all {n} paid", { n: l.several.length }), intent: l.several.map((p) => `${p.kind}:${p.id}`).join(",") }]} />
                    </div>
                  )}
                  {l.partOf.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-2 text-neutral-700">{t("It can be a part of this")}</p>
                      <ul className="space-y-2">
                        {l.partOf.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
                            <span className="min-w-0"><span className="block font-medium"><bdi>{nameOf(p)}</bdi></span><span className="text-neutral-600">{t("{sum} to pay, {left} after this", { sum: money(p.fils), left: money(p.fils - l.fils) })}</span></span>
                            <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Yes, a part of it", intent: `part:${p.id}`, variant: "secondary" }]} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {l.parts.length > 1 && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">{t("It paid several")}</summary>
                      <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Mark these paid", intent: "several", variant: "secondary" }]} className="mt-3">
                        <ul className="mb-3">{l.parts.map((p) => <li key={p.id}><label className="flex min-h-11 items-center gap-3 py-1"><input type="checkbox" name="pick" value={`${p.kind}:${p.id}`} className="h-5 w-5 shrink-0 accent-neutral-900" /><span className="min-w-0 flex-1"><bdi>{nameOf(p)}</bdi></span><span className="shrink-0 tabular-nums"><bdi dir="ltr">{money(p.fils)}</bdi></span></label></li>)}</ul>
                      </ActionForm>
                    </details>
                  )}
                  <details className="mt-3">
                    <summary className="text-neutral-700">{t(l.options.length || l.several ? "It is something else" : "Say what it was")}</summary>
                    <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Save", intent: "name", variant: "secondary" }]} className="mt-3 max-w-sm space-y-3">
                      <Field label={t("What was it?")}><Select name="label" defaultValue={/charge|fee|commission/i.test(l.text) ? "fee" : /salar|wps|payroll/i.test(l.text) ? "salary" : "other"}>{Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
                    </ActionForm>
                    {l.fils < 0 && <p className="mt-3 text-neutral-600">{t("A purchase that isn't in Fitwise yet? Note it under Spending first, so it counts in your costs.")}</p>}
                  </details>
                </li>
              ))}
            </ul>{todo.more}</>
          )}
        </Section>
      )}
      {b.unseen.length > 0 && (
        <Section title={t("Marked as paid, but not in the bank")}>
          <p className="px-5 pt-4 text-sm text-neutral-700">{t("Check these. The money may have moved in cash, through another account, or not at all.")}</p>
          {unseen.find}<ul className="divide-y divide-neutral-100">{unseen.rows.map((p) => <li key={p.id} className="flex items-start justify-between gap-4 px-5 py-4 text-sm"><span><span className="block font-medium"><bdi>{nameOf(p)}</bdi></span><span className="text-neutral-600">{t(SAYS[p.kind])}{t(", ")}{day(p.settledOn!)}</span></span><span className="shrink-0 tabular-nums"><bdi dir="ltr">{money(p.fils)}</bdi></span></li>)}</ul>{unseen.more}
        </Section>
      )}
      {b.done.length > 0 && (
        <Section title={t("Sorted out")}>
          <details open={done.on} className="p-5 text-sm">
            <summary>{readable(speaks, `The latest ${plural(b.done.length, "line")}`)}</summary>
            {done.find}
            <ul className="mt-3 divide-y divide-neutral-100">
              {done.rows.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-medium">{l.label ? t(LABELS[l.label]) : <bdi>{l.papers.map((p) => (p ? nameOf(p) : t("Removed since"))).join(speaks.lang === "ar" ? " + " : " and ")}</bdi>}</span><span className="break-words text-neutral-600">{day(l.day)}{t(", ")}<bdi>{l.text}</bdi></span></span>
                  <span className="tabular-nums"><bdi dir="ltr">{money(l.fils)}</bdi></span>
                  <ActionForm action={sortLine} hidden={{ lineId: l.id }} buttons={[{ label: "Undo", intent: "undo", variant: "ghost", confirm: l.label ? undefined : "The line goes back to the list. What is marked as paid stays marked as paid." }]} />
                </li>
              ))}
            </ul>
            {done.more}
          </details>
        </Section>
      )}
      {b.open > 0 && <ActionForm action={dropOpen} buttons={[{ label: "Take out the lines that aren't sorted", variant: "ghost", confirm: readable(speaks, `Take out ${plural(b.open, "line")}? For when you added the wrong file. You can add the statement again.`) }]} />}
    </div>
  );
}

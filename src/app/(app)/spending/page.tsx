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
import { addDays, money, moneyShort, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listJobs } from "@/lib/studio-data";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, linkClass } from "../procurement/parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Spending" };

export default async function SpendingPage({ searchParams }: PageProps<"/spending">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const speaks = await tongue(), { t, day, list, around } = speaks;
  const params = await searchParams, { job } = params;
  const [{ rows, owed, all }, jobs] = await Promise.all([listExpenses(ctx), listJobs(ctx)]);
  const now = today(), me = ctx.user.id;
  const decide = can(ctx.role, "approve_spend"), pays = can(ctx.role, "manage_money");
  const open = rows.filter((e) => e.status === "pending");
  const rest = rows.filter((e) => e.status !== "pending");
  const month = rows.filter((e) => e.status !== "rejected" && e.spentOn.slice(0, 7) === now.slice(0, 7));
  const sum = (l: ExpenseRow[]) => l.reduce((s, e) => s + e.grossFils, 0);
  const cut = longer(params, t), text = (e: ExpenseRow) => [e.what, e.paidTo, e.job, e.by, e.grossFils / 100].join(" "), id = (e: ExpenseRow) => e.id;
  const asks = cut("open", open, { text, id }), before = cut("rest", rest, { text, id }), back = cut("owed", owed, { text: (o) => o.name ?? "" });
  const mine = owed.find((o) => o.id === me);

  const line = (e: ExpenseRow) => {
    const own = e.byId === me;
    return (
      <li key={e.id} id={e.id} className="scroll-mt-24 px-5 py-4 target:bg-amber-50/60">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <p className="font-medium"><bdi>{e.what}</bdi>{e.paidTo && <span className="font-normal text-neutral-600">, <bdi>{e.paidTo}</bdi></span>}</p>
            <p className="text-sm text-neutral-600">{list([day(e.spentOn), e.job ?? t("For the office"), isKind(e.kind) ? t(KINDS[e.kind]) : e.kind, all && (own ? t("You") : (e.by ?? t("Former colleague")))])}</p>
          </div>
          <div className="text-end">
            <p className="font-semibold tabular-nums">{money(e.grossFils)}</p>
            {e.vatFils > 0 && <p className="text-xs text-neutral-600">{t("VAT {money}", { money: money(e.vatFils) })}</p>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {e.status === "rejected" ? <Tag tone="red">{t("Not approved")}</Tag> : e.status === "pending" ? <Tag tone="amber">{t("Waiting for a yes")}</Tag> : !e.ownPocket ? <Tag>{t("Approved")}</Tag> : e.repaidOn ? <Tag>{t("Paid back {day}", { day: day(e.repaidOn) })}</Tag> : <Tag tone="outline">{t("To pay back")}</Tag>}
          {!e.ownPocket && <span className="text-neutral-600">{t("With the studio's money")}</span>}
          {e.hasReceipt ? <a className={linkClass} href={`/receipt/${e.id}`} target="_blank" rel="noreferrer">{t("Receipt")}</a> : <span className="text-neutral-600">{t("No receipt yet")}</span>}
        </div>
        {e.reason && <p className="mt-2 text-sm text-red-700" dir="auto">{e.reason}</p>}
        {e.warn && decide && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">{readable(speaks, e.warn)}</p>}
        {!e.hasReceipt && e.status !== "rejected" && (own || pays) && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">{t("Add the receipt")}</summary>
            <ActionForm action={sendReceipt} hidden={{ id: e.id }} buttons={[{ label: "Send" }]} className="mt-3 max-w-md space-y-3">
              <ReceiptField required />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxInvoice" /> {t("It is a tax invoice with 5% VAT")}</label>
            </ActionForm>
          </details>
        )}
        <div className="mt-3 flex flex-wrap items-start gap-3 empty:hidden">
          {e.status === "pending" && decide && (!own || ctx.role === "owner") && (
            <>
              <ActionForm action={decideSpending} hidden={{ id: e.id }} buttons={[{ label: "Approve", intent: "yes" }]} />
              <details>
                <summary className="cursor-pointer gap-3 px-2 py-2 text-sm font-medium">{t("No")}</summary>
                <ActionForm action={decideSpending} hidden={{ id: e.id }} buttons={[{ label: "Send it back", intent: "no", variant: "secondary" }]} className="mt-2 space-y-3">
                  <Field label={t("Why not?")}><Input name="reason" required maxLength={200} /></Field>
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
    <div {...around}>
      <PageHeader title={t("Spending")} description={all ? t("What people paid without an order: taxis, screws, extra hands. It goes into each job's costs by itself.") : t("What you paid for the studio, and what you get back.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Waiting for a yes")} value={moneyShort(sum(open))} hint={t(open.length === 1 ? "{n} entry" : "{n} entries", { n: open.length })} />
        <Stat label={all ? t("To pay back") : t("You get back")} value={moneyShort(all ? owed.reduce((s, o) => s + o.fils, 0) : (mine?.fils ?? 0))} hint={all ? t(owed.length === 1 ? "To {n} person" : "To {n} people", { n: owed.length }) : t("Approved")} />
        <Stat label={t("Spent this month")} value={moneyShort(sum(month))} hint={all ? t("By everyone") : t("By you")} />
        <Stat label={t("Without a receipt")} value={String(rows.filter((e) => !e.hasReceipt && e.status !== "rejected").length)} hint={t("No VAT comes back without one")} />
      </div>

      <Card className="mb-6">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">{t("What did you pay for?")}</h2>
        <ActionForm action={noteSpending} resetOnOk buttons={[{ label: "Note it" }]} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={t("Amount on the receipt (AED)")}><Input name="amount" inputMode="decimal" required /></Field>
            <Field label={t("For what?")}><Input name="what" required maxLength={120} placeholder={t("Taxi to the site")} /></Field>
            <Field label={t("Kind")}><Select name="kind" defaultValue="transport">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select></Field>
            <Field label={t("Job")}><Select name="leadId" defaultValue={typeof job === "string" ? job : ""}><option value="">{t("Office, not for a job")}</option>{[...jobs].sort((a, b) => Number(a.over) - Number(b.over)).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
            <Field label={t("Day")}><Input name="spentOn" type="date" required defaultValue={now} max={now} min={addDays(now, -365)} /></Field>
            <Field label={t("Who paid?")}><Select name="from"><option value="me">{t("I did, from my own pocket")}</option><option value="studio">{t("The studio's cash or card")}</option></Select></Field>
            <Field label={t("Paid to")} hint={t("Optional")}><Input name="paidTo" maxLength={120} /></Field>
            <ReceiptField />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxInvoice" /> {t("The receipt is a tax invoice with 5% VAT")}</label>
        </ActionForm>
      </Card>

      {pays && owed.length > 0 && (
        <Section title={t("Pay back")}>
          <ul className="divide-y divide-neutral-100">
            {back.rows.map((o) => (
              <li key={o.id} className="flex flex-wrap items-end justify-between gap-4 px-5 py-4">
                <div><p className="font-medium"><bdi>{o.name}</bdi></p><p className="text-sm text-neutral-600">{t(o.n === 1 ? "{money} for {n} thing" : "{money} for {n} things", { money: money(o.fils), n: o.n })}</p></div>
                <ActionForm action={payBack} hidden={{ byId: o.id, fils: String(o.fils) }} buttons={[{ label: "Paid back", variant: "secondary", confirm: t("Did {who} get {money}?", { who: o.name, money: money(o.fils) }) }]} className="flex flex-wrap items-end gap-3">
                  <Field label={t("Paid on")}><Input name="on" type="date" required defaultValue={now} max={now} /></Field>
                </ActionForm>
              </li>
            ))}
          </ul>
          {back.more}
        </Section>
      )}
      {open.length > 0 && <Section title={t("Waiting for a yes")}>{asks.find}<ul className="divide-y divide-neutral-100">{asks.rows.map(line)}</ul>{asks.more}</Section>}
      <Section title={t("The last six months")} aside={pays && <Link className={`${linkClass} text-sm`} href="/accounts/export">{t("Export")}</Link>}>
        {before.find}
        {rest.length ? <ul className="divide-y divide-neutral-100">{before.rows.map(line)}</ul> : <Empty>{all ? t("Nobody has noted any spending yet.") : t("Nothing noted yet.")}</Empty>}
        {before.more}
      </Section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { movePay, payPay, savePayLine, savePayPerson, startPay } from "@/app/actions/pay";
import { ActionForm } from "@/components/action-form";
import { Field, Input, PageHeader, cx } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { readable } from "@/lib/made";
import { hoursText, PAY_SAYS } from "@/lib/pay";
import { salariesOf, type PayLineRow } from "@/lib/pay-service";
import { money, moneyShort, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ROLE_LABELS } from "@/lib/roles";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, linkClass } from "../../procurement/parts";
import { longer } from "@/components/long";
import { Choices, Pick } from "@/components/pick";

export const metadata: Metadata = { title: "Salaries" };

const aed = (fils: number) => (fils ? String(fils / 100) : "");
const summary = "cursor-pointer text-sm font-medium";

export default async function SalariesPage({ searchParams }: PageProps<"/accounts/salaries">) {
  const ctx = await requirePermission("view_pay");
  const speaks = await tongue(), { t, day, list, month, around } = speaks;
  const params = await searchParams, { run: wanted } = params, cut = longer(params, t);
  const { people, team, runs, run, beforeFils } = await salariesOf(actorOf(ctx), typeof wanted === "string" ? wanted : undefined);
  const now = today(), owner = ctx.role === "owner";
  const here = people.filter((p) => !p.leftOn || p.leftOn >= now), left = people.filter((p) => p.leftOn && p.leftOn < now);
  const owed = here.reduce((s, p) => s + p.owedFils, 0), usual = here.reduce((s, p) => s + p.basicFils + p.allowanceFils, 0);
  const wrong = run?.lines.some((l) => l.netFils < 0) ?? false;

  const lines = cut("lines", run?.lines ?? [], { text: (l) => `${l.name} ${l.job ?? ""}` });
  const staff = cut("people", here, { text: (p) => `${p.name} ${p.job ?? ""}` }), gone = cut("left", left, { text: (p) => p.name, box: "py-4" });

  const line = (l: PayLineRow) => {
    const parts: [string, number][] = [
      [t("Basic pay and allowances"), l.earnedFils], [t("Unpaid days"), -l.unpaidFils], [t("Extra hours"), l.overtimeFils],
      [t("Commission"), l.commissionFils], [t("Extra"), l.extraFils], [t("Deduction"), -l.lessFils],
    ];
    const shown = parts.filter(([, fils], i) => i === 0 || fils);
    return (
      <li key={l.id} className="px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <p className="font-medium"><bdi>{l.name}</bdi></p>
            <p className="text-sm text-neutral-600">{l.job && <><bdi>{l.job}</bdi>{t(", ")}</>}<Link href={`/payslip/${l.id}`} className={linkClass}>{t("Payslip")}</Link></p>
          </div>
          <p className={cx("font-semibold tabular-nums", l.netFils < 0 && "text-red-700")}>{money(l.netFils)}</p>
        </div>
        {run!.status === "draft" && l.notes.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{l.notes.map((n) => <Tag key={n} tone="amber">{readable(speaks, n)}</Tag>)}</div>}
        {shown.length > 1 && <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {shown.map(([name, fils]) => <div key={name}><dt className="text-neutral-600">{name}</dt><dd className="tabular-nums" dir="ltr">{money(fils)}</dd></div>)}
        </dl>}
        {l.note && <p className="mt-2 text-sm text-neutral-600" dir="auto">{l.note}</p>}
          {run!.status === "draft" && (
            <details className="mt-2">
              <summary className={summary}>{t("Unpaid days, extra hours and more")}</summary>
              <ActionForm action={savePayLine} hidden={{ id: l.id }} buttons={[{ label: "Save" }]} className="mt-4 max-w-2xl space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Unpaid days")} hint={t("Half days count too, like 1.5")}><Input name="unpaid" inputMode="decimal" defaultValue={l.unpaidHalves ? l.unpaidHalves / 2 : ""} /></Field>
                  <Field label={t("Extra hours")} hint={t("Paid at the basic hour and a quarter more. Add more under Extra for nights and rest days.")}><Input name="overtime" inputMode="decimal" defaultValue={l.overtimeMinutes ? hoursText(l.overtimeMinutes) : ""} /></Field>
                  <Field label={t("Extra, in AED")}><Input name="extra" inputMode="decimal" defaultValue={aed(l.extraFils)} /></Field>
                  <Field label={t("Deduction, in AED")}><Input name="less" inputMode="decimal" defaultValue={aed(l.lessFils)} /></Field>
                </div>
                <Field label={t("What the extra or the deduction is for")} hint={t("It is on the payslip")}><Input name="note" maxLength={300} defaultValue={l.note ?? ""} /></Field>
              </ActionForm>
            </details>
          )}
      </li>
    );
  };

  const personForm = (p?: (typeof people)[number]) => (
    <ActionForm action={savePayPerson} hidden={p ? { id: p.id } : undefined} resetOnOk={!p} className="mt-4 max-w-3xl space-y-4"
      buttons={[{ label: p ? "Save" : "Add this person" }, ...(p ? [{ label: "Remove", intent: "drop", variant: "ghost" as const, confirm: t("Remove {name} from the list?", { name: p.name }) }] : [])]}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")}><Input name="name" maxLength={120} required defaultValue={p?.name} /></Field>
        <Field label={t("Job title")}><Input name="job" maxLength={120} defaultValue={p?.job ?? ""} /></Field>
        <Field label={t("Their sign-in")} hint={t("They open their own payslips with it. Leave it empty for fitters and drivers without one.")}>
          <Pick name="userId" from="team" none={t("No sign-in")} defaultValue={p?.userId ?? ""} />
        </Field>
        <Field label={t("Hours a day")}><Input name="hours" inputMode="numeric" defaultValue={p?.hoursPerDay ?? 8} /></Field>
        <Field label={t("Basic pay a month, in AED")}><Input name="basic" inputMode="decimal" required defaultValue={p ? aed(p.basicFils) : ""} /></Field>
        <Field label={t("Allowances a month, in AED")} hint={t("Housing, transport and the like")}><Input name="allowance" inputMode="decimal" defaultValue={p ? aed(p.allowanceFils) : ""} /></Field>
        <Field label={t("First day")}><Input name="joinedOn" type="date" required defaultValue={p?.joinedOn} /></Field>
        <Field label={t("Last day")} hint={t("Only when they leave")}><Input name="leftOn" type="date" defaultValue={p?.leftOn ?? ""} /></Field>
      </div>
    </ActionForm>
  );
  const person = (p: (typeof people)[number]) => (
    <li key={p.id} className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium"><bdi>{p.name}</bdi></p>
          <p className="text-sm text-neutral-600">{list([p.job, t("since {day}", { day: day(p.joinedOn) }), p.leftOn && t("last day {day}", { day: day(p.leftOn) })])}</p>
        </div>
        <div className="text-end text-sm">
          <p className="font-semibold tabular-nums">{t("{money} a month", { money: money(p.basicFils + p.allowanceFils) })}</p>
          {p.owedFils > 0 && <p className="text-neutral-600">{t("End of service so far: {money}", { money: moneyShort(p.owedFils) })}</p>}
        </div>
      </div>
      <details className="mt-2"><summary className={summary}>{t("Change")}</summary>{personForm(p)}</details>
    </li>
  );

  return (
    <Choices lists={{ team: team.map((m) => [m.id, `${m.name}, ${t(ROLE_LABELS[m.role])}`]) }}>
    <div {...around}>
      <PageHeader title={t("Salaries")} description={t("Worked out for you each month. The owner says yes, then you pay them.")} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={run ? month(run.month) : t("This month")} value={run ? moneyShort(run.fils) : "–"} hint={run ? t(PAY_SAYS[run.status]) : t("Not worked out yet")} />
        <Stat label={t("Month before")} value={beforeFils == null ? "–" : moneyShort(beforeFils)} />
        <Stat label={t("Usual month")} value={moneyShort(usual)} hint={t(here.length === 1 ? "{n} person" : "{n} people", { n: here.length })} />
        <Stat label={t("End of service so far")} value={moneyShort(owed)} hint={t("An estimate to set aside")} />
      </div>

      {here.length > 0 && !runs.some((r) => r.month === now.slice(0, 7)) && (
        <Section title={month(now.slice(0, 7))}>
          <div className="p-5"><p className="mb-4 text-sm text-neutral-700">{t("Fitwise works this out by itself from the 25th. You can also do it now.")}</p>
            <ActionForm action={startPay} hidden={{ month: now.slice(0, 7) }} buttons={[{ label: "Work it out now" }]} /></div>
        </Section>
      )}

      {run && (
        <Section title={month(run.month)} aside={<Tag tone={run.status === "paid" ? "solid" : "amber"}>{t(PAY_SAYS[run.status])}</Tag>}>
          {runs.length > 1 && <nav aria-label={t("Months")} className="flex flex-wrap gap-2 border-b border-neutral-100 px-5 py-3">{runs.slice(0, 13).map((r) => <Link key={r.id} href={`/accounts/salaries?run=${r.id}`} aria-current={r.id === run.id ? "page" : undefined} className={cx("press rounded-full border px-3 py-1 text-sm", r.id === run.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300")}>{month(r.month)}</Link>)}</nav>}
          {lines.find}
          <ul className="divide-y divide-neutral-100">{lines.rows.map(line)}</ul>
          {lines.more}
          <div className="space-y-4 border-t border-neutral-200 px-5 py-5">
            <p className="flex items-baseline justify-between gap-4 text-lg font-semibold"><span>{t("Total to pay")}</span><span className="tabular-nums">{money(run.fils)}</span></p>
            {run.approvedBy && <p className="text-sm text-neutral-600">{t("Approved by {name}", { name: run.approvedBy })}{run.paidOn && <>{t(", ")}{t("paid {day}", { day: day(run.paidOn) })}{t(", ")}<bdi>{run.ref}</bdi></>}</p>}
            {run.status === "draft" && !wrong && <ActionForm action={movePay} hidden={{ id: run.id, saw: String(run.fils) }} buttons={[
              owner ? { label: "Approve these salaries", intent: "yes", confirm: t("Approve {money} for {n} people?", { money: money(run.fils), n: run.lines.length }) } : { label: "Send to the owner", intent: "ask" },
              { label: "Remove this month", intent: "drop", variant: "ghost", confirm: t("Remove this month and everything entered for it?") }]} />}
            {wrong && <p className="text-sm text-red-700">{t("One deduction is more than the salary. Correct it first.")}</p>}
            {run.status === "approved" && <ActionForm action={payPay} hidden={{ id: run.id }} buttons={[{ label: "Mark as paid" }]} className="max-w-xl space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label={t("Paid on")}><Input name="on" type="date" max={now} defaultValue={now} required /></Field><Field label={t("Bank reference")}><Input name="ref" maxLength={100} required /></Field></div></ActionForm>}
            {run.status === "approved" && owner && <ActionForm action={movePay} hidden={{ id: run.id }} buttons={[{ label: "Open again for changes", intent: "back", variant: "secondary" }]} />}
            {run.status !== "draft" && <p className="text-sm"><a className={linkClass} href={`/accounts/salaries/file?run=${run.id}`}>{t("Download the list")}</a> <span className="text-neutral-600">{t("Names and amounts for your bank or exchange house. It isn't the wage protection file itself, which needs the bank details they hold.")}</span></p>}
          </div>
        </Section>
      )}

      <Section title={t("People")} aside={<span className="text-sm text-neutral-600">{t("Only the owner and the accountant see this page")}</span>}>
        {people.length === 0 && <Empty>{t("Add the people you pay. From then on each month works itself out.")}</Empty>}
        {staff.find}
        <ul className="divide-y divide-neutral-100">{staff.rows.map(person)}</ul>
        {staff.more}
        {left.length > 0 && <details open={gone.on} className="border-t border-neutral-100 px-5 py-4"><summary className={summary}>{t("People who left: {n}", { n: left.length })}</summary>{gone.find}<ul className="-mx-5 mt-2 divide-y divide-neutral-100">{gone.rows.map(person)}</ul>{gone.more}</details>}
        <details className="border-t border-neutral-100 px-5 py-4" open={people.length === 0}><summary className={summary}>{t("Add a person")}</summary>{personForm()}</details>
      </Section>
      <p className="text-sm text-neutral-600">{t("Commission is what clients paid in the month before, at the rate set for each person under Team. End of service is an estimate from the basic pay. Unpaid days are not taken off, so check it with your accountant before you pay it.")}</p>
    </div>
    </Choices>
  );
}

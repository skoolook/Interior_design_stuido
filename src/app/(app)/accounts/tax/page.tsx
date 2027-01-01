import type { Metadata } from "next";
import { fileTax, saveTax, saveTaxStart } from "@/app/actions/pay";
import { ActionForm } from "@/components/action-form";
import { Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { FREE_FILS, RELIEF_FILS } from "@/lib/company-tax";
import { taxOf } from "@/lib/company-tax-service";
import { money, moneyShort, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Section } from "../../procurement/parts";

export const metadata: Metadata = { title: "Corporate tax" };

export default async function TaxPage() {
  const ctx = await requirePermission("view_pay");
  const { t, day, month, around } = await tongue();
  const { start, now, last } = await taxOf(actorOf(ctx));
  const D = today();
  const sum = (fils: number) => <span dir="ltr" className="tabular-nums">{fils < 0 ? "−" : ""}{money(Math.abs(fils))}</span>;

  const year = (y: typeof now, over: boolean) => {
    const rows: [string, number][] = [
      [t("Invoiced to clients, less credit notes"), y.incomeFils], [t("Supplier bills"), -y.suppliersFils], [t("Other spending"), -y.spentFils],
      [t("Salaries"), -y.salariesFils], [t("Costs that aren't in Fitwise"), -y.otherFils],
    ];
    return (
      <Section key={y.from} title={t("{day} to {day2}", { day: day(y.from), day2: day(y.to) })} aside={y.filedOn ? <Tag tone="solid">{t("Filed {day}", { day: day(y.filedOn) })}</Tag> : over && y.dueOn < D ? <Tag tone="red">{t("Was due {day}", { day: day(y.dueOn) })}</Tag> : <Tag tone={over ? "amber" : undefined}>{t("Due {day}", { day: day(y.dueOn) })}</Tag>}>
        <dl className="divide-y divide-neutral-100 px-5 text-sm">
          {rows.map(([name, fils]) => <div key={name} className="flex justify-between gap-6 py-3"><dt className="text-neutral-700">{name}</dt><dd>{sum(fils)}</dd></div>)}
          <div className="flex justify-between gap-6 py-3 font-semibold"><dt>{t(over ? "Profit" : "Profit so far")}</dt><dd>{sum(y.profitFils)}</dd></div>
          <div className="flex justify-between gap-6 py-3"><dt className="text-neutral-700">{y.relief && y.reliefOpen ? t("Tax with small business relief") : t("9% of what is above {money}", { money: moneyShort(FREE_FILS) })}</dt><dd className="font-semibold">{sum(y.taxFils)}</dd></div>
        </dl>
        {y.relief && !y.reliefOpen && <p className="mx-5 mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{t("Revenue is above {money}, so small business relief is no longer open and the full tax counts.", { money: moneyShort(RELIEF_FILS) })}</p>}
        <div className="border-t border-neutral-100 px-5 py-5">
          <ActionForm action={saveTax} hidden={{ from: y.from }} buttons={[{ label: "Save", variant: "secondary" }]} className="max-w-xl space-y-4">
            <Field label={t("Costs that aren't in Fitwise, in AED")} hint={t("Rent, licences, visas, insurance and the like for this year")}><Input name="other" inputMode="decimal" defaultValue={y.otherFils ? y.otherFils / 100 : ""} /></Field>
            <label className={cx("flex items-start gap-3 text-sm", !y.reliefOpen && "text-neutral-600")}><input type="checkbox" name="relief" defaultChecked={y.relief} className="mt-0.5" /><span>{t("We choose small business relief. It is for companies whose revenue was {money} or less this year and in every year before.", { money: moneyShort(RELIEF_FILS) })}</span></label>
          </ActionForm>
          {over && !y.filedOn && <ActionForm action={fileTax} hidden={{ from: y.from }} buttons={[{ label: "The return is filed" }]} className="mt-6 max-w-xs space-y-4 border-t border-neutral-100 pt-5"><Field label={t("Filed on")}><Input name="on" type="date" max={D} defaultValue={D} required /></Field></ActionForm>}
        </div>
      </Section>
    );
  };

  return (
    <div {...around}>
      <PageHeader title={t("Corporate tax")} description={t("What to set aside, worked out from your invoices, bills and salaries.")} />
      <section aria-label={t("To set aside so far")} className="paper mb-6 rounded-3xl border border-black/5 p-6 shadow-card sm:p-8">
        <p className="text-neutral-600">{t("To set aside so far")}</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl"><bdi dir="ltr">{moneyShort(now.taxFils)}</bdi></p>
        <p className="mt-2 text-neutral-600">{now.relief && now.reliefOpen ? t("With small business relief there is no tax to pay, but the return is still due.") : now.profitFils <= FREE_FILS ? t("The first {money} of profit is free of tax.", { money: moneyShort(FREE_FILS) }) : t("9% of what is above {money}", { money: moneyShort(FREE_FILS) })}</p>
      </section>
      {year(now, false)}
      {last && year(last, true)}
      <Section title={t("Your financial year")}>
        <ActionForm action={saveTaxStart} buttons={[{ label: "Save", variant: "secondary" }]} className="max-w-xs space-y-4 p-5">
          <Field label={t("It starts in")}><Select name="month" defaultValue={start}>{Array.from({ length: 12 }, (_, m) => <option key={m} value={m + 1}>{month(`2026-${String(m + 1).padStart(2, "0")}`).replace(/ ?2026/, "")}</option>)}</Select></Field>
        </ActionForm>
      </Section>
      <p className="text-sm text-neutral-600">{t("This is an estimate to plan with, not a tax return. Some costs don't count in full, invoices are counted on their date, and free zone companies follow other rules. The rules were checked in December 2026, so confirm the figures with your tax adviser.")}</p>
    </div>
  );
}

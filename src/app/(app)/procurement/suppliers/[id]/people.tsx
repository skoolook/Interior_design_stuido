import { removePerson, savePerson } from "@/app/actions/supply";
import { TRADES, TRADE_LABEL, today } from "@/lib/procurement";
import type { peopleWithRecord } from "@/lib/supply-service";
import type { Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Section } from "../../parts";

type Row = Awaited<ReturnType<typeof peopleWithRecord>>[number];
function PersonForm({ supplierId, p, t }: { supplierId: string; p?: Row; t: Tongue["t"] }) {
  return (
    <ActionForm action={savePerson} hidden={{ supplierId, ...(p ? { id: p.id } : {}) }} resetOnOk={!p} buttons={[{ label: p ? "Save" : "Add this person" }]} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")}><Input name="name" required maxLength={120} defaultValue={p?.name} /></Field>
        <Field label={t("WhatsApp number")} hint={t("Include the country code, e.g. +971 50 123 4567")}><Input name="phone" type="tel" dir="ltr" required defaultValue={p?.phone} /></Field>
        <Field label={t("Write to them in")}><Select name="lang" defaultValue={p?.lang ?? "en"}><option value="en">{t("English")}</option><option value="ar">{t("Arabic")}</option></Select></Field>
        <Field label={t("Away until")} hint={t("Their colleagues are asked until then.")}><Input name="awayUntil" type="date" defaultValue={p?.awayUntil ?? ""} /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">{t("What they sell (none means everything)")}</legend>
        <div className="flex flex-wrap gap-2">
          {TRADES.map((k) => <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-3 py-1 text-sm has-checked:border-neutral-900 has-checked:bg-neutral-100"><input type="checkbox" name="trades" value={k} defaultChecked={p?.trades.includes(k)} className="accent-neutral-900" />{t(TRADE_LABEL[k])}</label>)}
        </div>
      </fieldset>
      <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" name="whatsapp" defaultChecked={p?.whatsapp} className="mt-0.5 h-4 w-4 accent-neutral-900" /><span>{t("They agreed to get WhatsApp messages about prices and orders that Fitwise sends by itself")}</span></label>
    </ActionForm>
  );
}
/** The people who sell for this supplier. Each request goes to the one who sells that kind of thing. */
export function People({ supplierId, main, rows, edit, speaks }: { speaks: Tongue; supplierId: string; main: { name: string | null; phone: string | null }; rows: Row[]; edit: boolean }) {
  const { t, day, lang } = speaks, now = today(), summary = "gap-4 text-sm";
  return (
    <Section title={t("Their salespeople")} aside={<span className="text-sm text-neutral-600">{t("Each request goes to the one who sells it. If they don't answer, a colleague is asked.")}</span>}>
      <ul className="divide-y divide-neutral-200">
        <li className="px-5 py-4 text-sm"><span className="font-medium">{main.name ? <bdi>{main.name}</bdi> : t("Main contact")}</span> <Tag>{t("Main contact")}</Tag><span className="block text-neutral-600">{main.phone ? <bdi dir="ltr">{main.phone}</bdi> : t("No number yet")}{t(", change it under Details")}</span></li>
        {rows.map((p) => {
          const what = <span><span className="font-medium"><bdi>{p.name}</bdi></span>{p.awayUntil && p.awayUntil >= now && <> <Tag tone="amber">{t("Away until {day}", { day: day(p.awayUntil) })}</Tag></>}<span className="block text-neutral-600"><bdi dir="ltr">{p.phone}</bdi>{lang === "ar" ? "، " : ", "}{p.trades.length ? p.trades.map((k) => t(TRADE_LABEL[k])).join(lang === "ar" ? "، " : ", ") : t("sells everything")}</span>{p.sent > 0 && <span className="block text-neutral-600">{t("Messages sent on WhatsApp: {n}. Answered: {m}.", { n: p.sent, m: p.answers })}</span>}</span>;
          return (
            <li key={p.id} className="px-5 py-4 text-sm">
              {edit ? <details><summary className={summary}>{what}</summary><div className="space-y-4 pt-4"><PersonForm t={t} supplierId={supplierId} p={p} /><ActionForm action={removePerson} hidden={{ id: p.id }} buttons={[{ label: "Remove", variant: "danger", confirm: t("Remove {name}?", { name: p.name }) }]} /></div></details> : what}
            </li>
          );
        })}
        {edit && <li className="px-5 py-4"><details open={!rows.length}><summary className={`${summary} font-medium`}>{t("Add a salesperson")}</summary><div className="pt-4"><PersonForm t={t} supplierId={supplierId} /></div></details></li>}
      </ul>
    </Section>
  );
}

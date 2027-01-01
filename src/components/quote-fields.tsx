"use client";

import { useState } from "react";
import { lineTotal, money } from "@/lib/procurement";
import { useTongue } from "@/components/say";
import { Field, Input, Textarea } from "@/components/ui";

type Line = { id: string; name: string; spec: string | null; unit: string; quantity: number; /** The supplier's own code for it. */ code?: string | null; /** Names of what isn't known yet and they are asked to write. */ asks?: string[] };
export type QuoteValues = {
  lines: { rfqItemId: string; rateFils: number; note: string | null }[];
  deliveryFils: number;
  leadTimeDays: number | null;
  validUntil: string | null;
  paymentTerms: string | null;
  note: string | null;
};

const toFils = (v: string) => Math.round(Number(v.replace(/,/g, "")) * 100) || 0;

/** The fields of a supplier's quote, with a running total. Used by suppliers and by the studio. */
export function QuoteFields({ items, value }: { items: Line[]; value: QuoteValues }) {
  const { t, qty, list } = useTongue();
  const was = (id: string) => value.lines.find((l) => l.rfqItemId === id);
  const [rates, setRates] = useState<Record<string, string>>(
    Object.fromEntries(items.map((i) => [i.id, was(i.id) ? String(was(i.id)!.rateFils / 100) : ""])),
  );
  const [delivery, setDelivery] = useState(value.deliveryFils ? String(value.deliveryFils / 100) : "");
  const goods = items.reduce((s, i) => s + lineTotal(i.quantity, toFils(rates[i.id])), 0);
  return (
    <>
      <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200">
        {items.map((i) => (
          <li key={i.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_8rem_1fr_7rem] sm:items-end">
            <div className="text-sm">
              <p className="font-medium"><bdi>{i.name}</bdi></p>
              {i.spec && <p className="text-neutral-600"><bdi>{i.spec}</bdi></p>}
              {i.code && <p className="text-neutral-600">{t("Your code")}: <bdi>{i.code}</bdi></p>}
              {!!i.asks?.length && <p className="mt-1 font-medium">{t("Please write: {list}", { list: list(i.asks.map((a) => t(a))) })}</p>}
              <p className="tabular-nums text-neutral-500">{qty(i.quantity, i.unit)}</p>
            </div>
            <Field label={t("AED per {unit}", { unit: t(i.unit) })}>
              <Input
                name={`rate:${i.id}`}
                inputMode="decimal"
                value={rates[i.id]}
                onChange={(e) => setRates({ ...rates, [i.id]: e.target.value })}
                aria-label={t("Rate for {name}, AED per {unit}", { name: i.name, unit: t(i.unit) })}
              />
            </Field>
            <Field label={t(i.asks?.length ? "Your answer, brand or remark" : "Brand, alternative or remark")}>
              <Input name={`lineNote:${i.id}`} defaultValue={was(i.id)?.note ?? ""} aria-label={t("Remark for {name}", { name: i.name })} />
            </Field>
            <p className="text-end text-sm font-medium tabular-nums">{money(lineTotal(i.quantity, toFils(rates[i.id])))}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">{t("Rates are before VAT. Leave a rate blank if the item can't be supplied.")}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("Delivery to site (AED)")} hint={t("Include freight and customs.")}>
          <Input name="deliveryFils" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
        </Field>
        <Field label={t("Lead time (days)")}>
          <Input name="leadTimeDays" type="number" min={0} max={730} defaultValue={value.leadTimeDays ?? ""} />
        </Field>
        <Field label={t("Quote valid until")}>
          <Input name="validUntil" type="date" defaultValue={value.validUntil ?? ""} />
        </Field>
      </div>
      <Field label={t("Payment terms")}>
        <Input name="paymentTerms" defaultValue={value.paymentTerms ?? ""} placeholder={t("For example 50% advance, 50% on delivery")} />
      </Field>
      <Field label={t("Notes")}>
        <Textarea name="note" rows={2} defaultValue={value.note ?? ""} />
      </Field>
      <p className="text-end font-semibold tabular-nums">{t("Total before VAT")}: {money(goods + toFils(delivery))}</p>
    </>
  );
}

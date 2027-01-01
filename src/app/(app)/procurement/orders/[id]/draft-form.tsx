"use client";

import { useState } from "react";
import { saveDraftPo } from "@/app/actions/procurement";
import { money, orderTotals, roundQty } from "@/lib/procurement";
import type { PurchaseOrder } from "@/db/schema";
import { useTongue } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Textarea } from "@/components/ui";

type Line = { id: string; name: string; spec: string | null; confirmed: string | null; unit: string; quantity: number; rateFils: number };
const n = (v: string) => Number(v.replace(/,/g, "")) || 0;

export function DraftForm({ po, lines }: { po: PurchaseOrder; lines: Line[] }) {
  const { t, lang } = useTongue();
  const unitOf = (u: string) => (lang === "ar" ? t(u) : u);
  const [values, setValues] = useState(
    Object.fromEntries(lines.map((l) => [l.id, { qty: String(l.quantity), rate: l.rateFils ? String(l.rateFils / 100) : "" }])),
  );
  const [discount, setDiscount] = useState(po.discountFils ? String(po.discountFils / 100) : "");
  const [delivery, setDelivery] = useState(po.deliveryFils ? String(po.deliveryFils / 100) : "");
  const set = (id: string, v: Partial<{ qty: string; rate: string }>) => setValues({ ...values, [id]: { ...values[id], ...v } });
  const totals = orderTotals({
    lines: lines.map((l) => ({ quantity: roundQty(n(values[l.id].qty)), rateFils: Math.round(n(values[l.id].rate) * 100) })),
    discountFils: Math.round(n(discount) * 100),
    deliveryFils: Math.round(n(delivery) * 100),
    vatPct: po.vatPct,
  });
  return (
    <ActionForm
      action={saveDraftPo}
      hidden={{ id: po.id }}
      buttons={[
        { label: "Save and submit", intent: "submit" },
        { label: "Save draft", intent: "save" },
      ]}
    >
      <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200">
        {lines.map((l) => (
          <li key={l.id} className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-[1fr_7rem_8rem] sm:items-end">
            <div className="col-span-2 text-sm sm:col-span-1">
              <p className="font-medium"><bdi>{l.name}</bdi></p>
              {l.spec && <p className="text-neutral-600"><bdi>{l.spec}</bdi></p>}
              {l.confirmed && <p className="text-neutral-600">{t("The supplier wrote")}: <bdi>{l.confirmed}</bdi></p>}
            </div>
            <Field label={t("Quantity ({unit})", { unit: unitOf(l.unit) })}>
              <Input name={`qty:${l.id}`} inputMode="decimal" value={values[l.id].qty} onChange={(e) => set(l.id, { qty: e.target.value })} aria-label={t("Quantity of {what}, {unit}", { what: l.name, unit: unitOf(l.unit) })} />
            </Field>
            <Field label={t("Rate (AED)")}>
              <Input name={`rate:${l.id}`} inputMode="decimal" value={values[l.id].rate} onChange={(e) => set(l.id, { rate: e.target.value })} aria-label={t("Rate for {what}", { what: l.name })} />
            </Field>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">{t("Set a quantity to 0 to take the line off this order.")}</p>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label={t("Discount (AED)")}><Input name="discountFils" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
        <Field label={t("Delivery (AED)")}><Input name="deliveryFils" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></Field>
        <Field label={t("Advance (%)")}><Input name="advancePct" type="number" min={0} max={100} defaultValue={po.advancePct} /></Field>
        <Field label={t("Deliver by")}><Input name="expectedOn" type="date" defaultValue={po.expectedOn ?? ""} /></Field>
      </div>
      {!po.rfqId && <Field label={t("Why this supplier, if nobody else was asked")} hint={t("For example the only maker, or the same as on site already. It goes to whoever approves.")}><Input name="singleReason" maxLength={500} defaultValue={po.singleReason ?? ""} /></Field>}
      <Field label={t("Payment terms")}><Input name="paymentTerms" defaultValue={po.paymentTerms ?? ""} /></Field>
      <Field label={t("Delivery address")}><Input name="deliveryAddress" defaultValue={po.deliveryAddress ?? ""} /></Field>
      <Field label={t("Notes to the supplier")}><Textarea name="notes" rows={2} defaultValue={po.notes ?? ""} /></Field>
      <p className="text-end text-sm tabular-nums">
        {t("{sum} before VAT", { sum: money(totals.netFils) })} · {t("VAT {n}%: {sum}", { n: po.vatPct, sum: money(totals.vatFils) })} · <strong><bdi>{money(totals.totalFils)}</bdi></strong>
      </p>
    </ActionForm>
  );
}

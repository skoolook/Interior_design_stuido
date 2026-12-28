import type { ProcurementItem } from "@/db/schema";
import type { Say } from "@/lib/say";
import { TRADES, TRADE_LABEL, UNITS } from "@/lib/procurement";
import { Field, Input, Select } from "@/components/ui";

export function ItemFields({ item: i, t }: { item?: ProcurementItem; t: Say }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Item")}><Input name="name" defaultValue={i?.name} required maxLength={300} placeholder={t("Porcelain floor tile")} /></Field>
        <Field label={t("Specification")}><Input name="spec" defaultValue={i?.spec ?? ""} placeholder={t("60 × 60 cm, matt, R10")} /></Field>
        <Field label={t("Trade")}>
          <Select name="trade" defaultValue={i?.trade ?? "other"}>
            {TRADES.map((k) => <option key={k} value={k}>{t(TRADE_LABEL[k])}</option>)}
          </Select>
        </Field>
        <Field label={t("Room")}><Input name="room" defaultValue={i?.room ?? ""} placeholder={t("Majlis")} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("Quantity")}><Input name="quantity" inputMode="decimal" defaultValue={i?.quantity} required /></Field>
        <Field label={t("Unit")}>
          <Input name="unit" list="units" defaultValue={i?.unit ?? "pcs"} required maxLength={20} />
        </Field>
        <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <Field label={t("Wastage (%)")}><Input name="wastagePct" type="number" min={0} max={100} defaultValue={i?.wastagePct ?? 0} /></Field>
        <Field label={t("Budget rate (AED, before VAT)")}>
          <Input name="budgetRateFils" inputMode="decimal" defaultValue={i?.budgetRateFils != null ? i.budgetRateFils / 100 : ""} />
        </Field>
        <Field label={t("Needed on site")}><Input name="requiredOn" type="date" defaultValue={i?.requiredOn ?? ""} /></Field>
        <Field label={t("Lead time (days)")} hint={t("Used to work out the last day to order.")}>
          <Input name="leadTimeDays" type="number" min={0} max={730} defaultValue={i?.leadTimeDays ?? ""} />
        </Field>
      </div>
    </>
  );
}

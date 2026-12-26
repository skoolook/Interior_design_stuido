import type { ProcurementItem } from "@/db/schema";
import { TRADES, TRADE_LABEL, UNITS } from "@/lib/procurement";
import { Field, Input, Select } from "@/components/ui";

export function ItemFields({ item: i }: { item?: ProcurementItem }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Item"><Input name="name" defaultValue={i?.name} required maxLength={300} placeholder="Porcelain floor tile" /></Field>
        <Field label="Specification"><Input name="spec" defaultValue={i?.spec ?? ""} placeholder="60 × 60 cm, matt, R10" /></Field>
        <Field label="Trade">
          <Select name="trade" defaultValue={i?.trade ?? "other"}>
            {TRADES.map((t) => <option key={t} value={t}>{TRADE_LABEL[t]}</option>)}
          </Select>
        </Field>
        <Field label="Room"><Input name="room" defaultValue={i?.room ?? ""} placeholder="Majlis" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Quantity"><Input name="quantity" inputMode="decimal" defaultValue={i?.quantity} required /></Field>
        <Field label="Unit">
          <Input name="unit" list="units" defaultValue={i?.unit ?? "pcs"} required maxLength={20} />
        </Field>
        <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <Field label="Wastage (%)"><Input name="wastagePct" type="number" min={0} max={100} defaultValue={i?.wastagePct ?? 0} /></Field>
        <Field label="Budget rate (AED, before VAT)">
          <Input name="budgetRateFils" inputMode="decimal" defaultValue={i?.budgetRateFils != null ? i.budgetRateFils / 100 : ""} />
        </Field>
        <Field label="Needed on site"><Input name="requiredOn" type="date" defaultValue={i?.requiredOn ?? ""} /></Field>
        <Field label="Lead time (days)" hint="Used to work out the last day to order.">
          <Input name="leadTimeDays" type="number" min={0} max={730} defaultValue={i?.leadTimeDays ?? ""} />
        </Field>
      </div>
    </>
  );
}

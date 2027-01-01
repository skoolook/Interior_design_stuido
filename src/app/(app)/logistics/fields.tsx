import { TRUCKS, TRUCK_KEYS } from "@/lib/logistics";
import type { Tongue } from "@/lib/say";
import { Field, Input, Select, Textarea } from "@/components/ui";

type Who = { plate?: string | null; driverName?: string | null; driverPhone?: string | null; driverIdNo?: string | null };
export function WhoFields({ w = {}, plate = true, t }: { w?: Who; plate?: boolean; t: Tongue["t"] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {plate && <Field label={t("Number plate")}><Input name="plate" defaultValue={w.plate ?? ""} maxLength={40} placeholder="Dubai A 12345" /></Field>}
      <Field label={t("Driver")}><Input name="driverName" defaultValue={w.driverName ?? ""} maxLength={120} /></Field>
      <Field label={t("Driver's mobile")}><Input name="driverPhone" type="tel" defaultValue={w.driverPhone ?? ""} maxLength={40} /></Field>
      <Field label={t("Driver's Emirates ID number")} hint={t("Only some gates ask. Removed 90 days after the trip.")}><Input name="driverIdNo" inputMode="numeric" defaultValue={w.driverIdNo ?? ""} maxLength={20} autoComplete="off" /></Field>
    </div>
  );
}
export const KindSelect = ({ value, t }: { value?: string; t: Tongue["t"] }) => (
  <Select name="kind" defaultValue={value ?? "three"}>{TRUCK_KEYS.map((k) => <option key={k} value={k}>{t("{truck}, up to {n} kg", { truck: t(TRUCKS[k].label), n: TRUCKS[k].kg.toLocaleString("en-US") })}</option>)}</Select>
);
export const ItemsField = ({ label, t }: { label?: string; t: Tongue["t"] }) => (
  <Field label={label ?? t("What it is")} hint={t("One thing on each line, with the number first.")}><Textarea name="items" rows={4} required placeholder={t("4 pcs Tool boxes\n2 pcs Ladders")} /></Field>
);

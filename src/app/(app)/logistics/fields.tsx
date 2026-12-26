import { TRUCKS, TRUCK_KEYS } from "@/lib/logistics";
import { Field, Input, Select, Textarea } from "@/components/ui";

type Who = { plate?: string | null; driverName?: string | null; driverPhone?: string | null; driverIdNo?: string | null };
export function WhoFields({ w = {}, plate = true }: { w?: Who; plate?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {plate && <Field label="Number plate"><Input name="plate" defaultValue={w.plate ?? ""} maxLength={40} placeholder="Dubai A 12345" /></Field>}
      <Field label="Driver"><Input name="driverName" defaultValue={w.driverName ?? ""} maxLength={120} /></Field>
      <Field label="Driver's mobile"><Input name="driverPhone" type="tel" defaultValue={w.driverPhone ?? ""} maxLength={40} /></Field>
      <Field label="Driver's Emirates ID number" hint="Only some gates ask. Removed 90 days after the trip."><Input name="driverIdNo" inputMode="numeric" defaultValue={w.driverIdNo ?? ""} maxLength={20} autoComplete="off" /></Field>
    </div>
  );
}
export const KindSelect = ({ value }: { value?: string }) => (
  <Select name="kind" defaultValue={value ?? "three"}>{TRUCK_KEYS.map((k) => <option key={k} value={k}>{TRUCKS[k].label}, up to {TRUCKS[k].kg.toLocaleString("en-US")} kg</option>)}</Select>
);
export const ItemsField = ({ label = "What it is" }: { label?: string }) => (
  <Field label={label} hint="One thing on each line, with the number first."><Textarea name="items" rows={4} required placeholder={"4 pcs Tool boxes\n2 pcs Ladders"} /></Field>
);

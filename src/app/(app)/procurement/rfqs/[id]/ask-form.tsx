"use client";

import { useState } from "react";
import { askSuppliers } from "@/app/actions/procurement";
import type { Ask } from "@/lib/bargain";
import { lineTotal, money, moneyShort, qtyText } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";

type Row = Ask & { supplier: string; name: string; unit: string; quantity: number };
const fils = (v: string) => Math.round(Number(v.replace(/,/g, "")) * 100) || 0;

/** Prices worth asking about, ticked and filled in. Every one can be changed or left out. */
type TermRow = { quoteId: string; supplier: string; days: number; now: number; why: "before" | "other" | "usual"; who: string | null };
export function AskForm({ rfqId, rows, terms }: { rfqId: string; rows: Row[]; terms: TermRow[] }) {
  const key = (r: Row) => `${r.quoteId}:${r.itemId}`;
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(rows.map((r) => [key(r), true])));
  const [want, setWant] = useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [key(r), String(r.targetFils / 100)])));
  const chosen = rows.filter((r) => on[key(r)]);
  return (
    <ActionForm action={askSuppliers} hidden={{ id: rfqId }} buttons={[{ label: !rows.length ? "Ask for more time to pay" : chosen.length === 1 ? "Ask for this price" : `Ask for these ${chosen.length} prices` }]} className="[&>div:last-child]:px-5 [&>div:last-child]:pb-5 [&>p]:mx-5">
      <ul className="divide-y divide-neutral-200">
        {rows.map((r) => {
          const target = fils(want[key(r)]);
          const saves = lineTotal(r.quantity, r.rateFils) - lineTotal(r.quantity, target);
          return (
            <li key={key(r)} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 text-sm sm:grid-cols-[1fr_9rem_9rem]">
              <label className="flex cursor-pointer gap-3">
                <input type="checkbox" name="line" value={key(r)} checked={on[key(r)]} onChange={(e) => setOn({ ...on, [key(r)]: e.target.checked })} className="mt-1 h-4 w-4 accent-neutral-900" />
                <span><span className="font-medium">{r.supplier}: {r.name}</span><span className="block text-neutral-600">{qtyText(r.quantity, r.unit)} at {money(r.rateFils)}. {r.why}.</span></span>
              </label>
              <span className="flex items-center gap-2 pl-7 sm:pl-0"><span className="text-neutral-600">Ask</span><Input name={`want:${key(r)}`} inputMode="decimal" value={want[key(r)]} disabled={!on[key(r)]} onChange={(e) => setWant({ ...want, [key(r)]: e.target.value })} aria-label={`Price to ask ${r.supplier} for ${r.name}, AED per ${r.unit}`} className="text-right tabular-nums" /></span>
              <span className="whitespace-nowrap pl-7 tabular-nums sm:pl-0 sm:text-right">{on[key(r)] && saves > 0 ? <>saves <strong>{moneyShort(saves)}</strong></> : ""}</span>
            </li>
          );
        })}
        {terms.map((x) => (
          <li key={x.quoteId} className="px-5 py-4 text-sm">
            <label className="flex cursor-pointer gap-3">
              <input type="checkbox" name="terms" value={`${x.quoteId}:${x.days}`} defaultChecked className="mt-1 h-4 w-4 accent-neutral-900" />
              <span><span className="font-medium">{x.supplier}: {x.days} days to pay</span><span className="block text-neutral-600">{x.now ? `They give ${x.now} days now.` : "They want the money at once."} {x.why === "before" ? "They gave you this before." : x.why === "other" ? `${x.who} gives more.` : "30 days is usual between companies."}</span></span>
            </label>
          </li>
        ))}
      </ul>
    </ActionForm>
  );
}

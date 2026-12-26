"use client";

import { answerBetterPrice } from "@/app/actions/supplier-portal";
import { money, qtyText } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";

type Row = { itemId: string; name: string; unit: string; quantity: number; rateFils: number; targetFils: number };
/** The studio's question, line by line. Leaving a line empty keeps the price. */
export function BetterPrice({ token, studio, rows }: { token: string; studio: string; rows: Row[] }) {
  return (
    <section aria-labelledby="better" className="mb-6 rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
      <h2 id="better" className="text-xl font-semibold tracking-tight">Can you do these prices?</h2>
      <p className="mt-1 text-neutral-600">{studio} would like to order from you at the prices below. Agree to all of them, or write your best price. Leave a line empty to keep your price.</p>
      <ActionForm action={answerBetterPrice} hidden={{ token }} className="mt-4" buttons={[{ label: rows.length === 1 ? "Agree to this price" : "Agree to all", intent: "all", confirm: `Agree to ${rows.length === 1 ? "this price" : `these ${rows.length} prices`}?` }, { label: "Send my prices", intent: "mine", variant: "secondary" }]}>
        <ul className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200">
          {rows.map((r) => (
            <li key={r.itemId} className="grid items-center gap-3 p-4 sm:grid-cols-[1fr_7rem_7rem_9rem]">
              <span><span className="font-medium">{r.name}</span><span className="block text-sm text-neutral-600">{qtyText(r.quantity, r.unit)}</span></span>
              <span className="text-sm"><span className="block text-neutral-600">Your price</span><span className="tabular-nums">{money(r.rateFils)}</span></span>
              <span className="text-sm"><span className="block text-neutral-600">They ask</span><strong className="tabular-nums">{money(r.targetFils)}</strong></span>
              <Input name={`rate:${r.itemId}`} inputMode="decimal" placeholder="My best price" aria-label={`Your best price for ${r.name}, AED per ${r.unit}`} />
            </li>
          ))}
        </ul>
      </ActionForm>
    </section>
  );
}

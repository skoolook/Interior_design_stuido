"use client";

import { answerBetterPrice } from "@/app/actions/supplier-portal";
import { money } from "@/lib/procurement";
import { useTongue } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";

type Row = { itemId: string; name: string; unit: string; quantity: number; rateFils: number; targetFils: number };
/** The studio's question, line by line. Leaving a line empty keeps the price. */
export function BetterPrice({ token, studio, rows }: { token: string; studio: string; rows: Row[] }) {
  const { t, qty, lang } = useTongue();
  return (
    <section aria-labelledby="better" className="mb-6 rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
      <h2 id="better" className="text-xl font-semibold tracking-tight">{t("Can you do these prices?")}</h2>
      <p className="mt-1 text-neutral-600">{t("{who} would like to order from you at the prices below. Agree to all of them, or write your best price. Leave a line empty to keep your price.", { who: studio })}</p>
      <ActionForm action={answerBetterPrice} hidden={{ token, l: lang }} className="mt-4" buttons={[{ label: rows.length === 1 ? "Agree to this price" : "Agree to all", intent: "all", confirm: rows.length === 1 ? "Agree to this price?" : t("Agree to these {n} prices?", { n: rows.length }) }, { label: "Send my prices", intent: "mine", variant: "secondary" }]}>
        <ul className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200">
          {rows.map((r) => (
            <li key={r.itemId} className="grid items-center gap-3 p-4 sm:grid-cols-[1fr_7rem_7rem_9rem]">
              <span><span className="font-medium"><bdi>{r.name}</bdi></span><span className="block text-sm text-neutral-600">{qty(r.quantity, r.unit)}</span></span>
              <span className="text-sm"><span className="block text-neutral-600">{t("Your price")}</span><span className="tabular-nums">{money(r.rateFils)}</span></span>
              <span className="text-sm"><span className="block text-neutral-600">{t("They ask")}</span><strong className="tabular-nums">{money(r.targetFils)}</strong></span>
              <Input name={`rate:${r.itemId}`} inputMode="decimal" placeholder={t("My best price")} aria-label={t("Your best price for {name}, AED per {unit}", { name: r.name, unit: t(r.unit) })} />
            </li>
          ))}
        </ul>
      </ActionForm>
    </section>
  );
}

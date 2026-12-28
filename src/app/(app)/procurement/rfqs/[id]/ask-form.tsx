"use client";

import { useState } from "react";
import { askSuppliers } from "@/app/actions/procurement";
import type { Ask } from "@/lib/bargain";
import { lineTotal, money, moneyShort } from "@/lib/procurement";
import { useTongue } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";

type Row = Ask & { supplier: string; name: string; unit: string; quantity: number };
const fils = (v: string) => Math.round(Number(v.replace(/,/g, "")) * 100) || 0;

/** Prices worth asking about, ticked and filled in. Every one can be changed or left out. */
type TermRow = { quoteId: string; supplier: string; days: number; now: number; why: "before" | "other" | "usual"; who: string | null };
export function AskForm({ rfqId, rows, terms }: { rfqId: string; rows: Row[]; terms: TermRow[] }) {
  const { t, qty, lang } = useTongue();
  const key = (r: Row) => `${r.quoteId}:${r.itemId}`;
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(rows.map((r) => [key(r), true])));
  const [want, setWant] = useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [key(r), String(r.targetFils / 100)])));
  const chosen = rows.filter((r) => on[key(r)]);
  return (
    <ActionForm action={askSuppliers} hidden={{ id: rfqId }} buttons={[{ label: !rows.length ? "Ask for more time to pay" : chosen.length === 1 ? "Ask for this price" : t("Ask for these {n} prices", { n: chosen.length }) }]} className="[&>div:last-child]:px-5 [&>div:last-child]:pb-5 [&>p]:mx-5">
      <ul className="divide-y divide-neutral-200">
        {rows.map((r) => {
          const target = fils(want[key(r)]);
          const saves = lineTotal(r.quantity, r.rateFils) - lineTotal(r.quantity, target);
          return (
            <li key={key(r)} className="grid items-center gap-x-6 gap-y-2 px-5 py-4 text-sm sm:grid-cols-[1fr_9rem_9rem]">
              <label className="flex cursor-pointer gap-3">
                <input type="checkbox" name="line" value={key(r)} checked={on[key(r)]} onChange={(e) => setOn({ ...on, [key(r)]: e.target.checked })} className="mt-1 h-4 w-4 accent-neutral-900" />
                <span><span className="font-medium"><bdi>{r.supplier}</bdi>: <bdi>{r.name}</bdi></span><span className="block text-neutral-600">{t("{qty} at {money}.", { qty: qty(r.quantity, r.unit), money: money(r.rateFils) })} {r.why}.</span></span>
              </label>
              <span className="flex items-center gap-2 ps-7 sm:ps-0"><span className="text-neutral-600">{t("Ask for")}</span><Input name={`want:${key(r)}`} inputMode="decimal" value={want[key(r)]} disabled={!on[key(r)]} onChange={(e) => setWant({ ...want, [key(r)]: e.target.value })} aria-label={t("Price to ask {supplier} for {item}, AED per {unit}", { supplier: r.supplier, item: r.name, unit: lang === "ar" ? t(r.unit) : r.unit })} className="text-end tabular-nums" /></span>
              <span className="whitespace-nowrap ps-7 tabular-nums sm:ps-0 sm:text-end">{on[key(r)] && saves > 0 ? t("saves {money}", { money: moneyShort(saves) }) : ""}</span>
            </li>
          );
        })}
        {terms.map((x) => (
          <li key={x.quoteId} className="px-5 py-4 text-sm">
            <label className="flex cursor-pointer gap-3">
              <input type="checkbox" name="terms" value={`${x.quoteId}:${x.days}`} defaultChecked className="mt-1 h-4 w-4 accent-neutral-900" />
              <span><span className="font-medium"><bdi>{x.supplier}</bdi>: {t("{n} days to pay", { n: x.days })}</span><span className="block text-neutral-600">{x.now ? t("They give {n} days now.", { n: x.now }) : t("They want the money at once.")} {x.why === "before" ? t("They gave you this before.") : x.why === "other" ? t("{name} gives more.", { name: x.who ?? "" }) : t("30 days is usual between companies.")}</span></span>
            </label>
          </li>
        ))}
      </ul>
    </ActionForm>
  );
}

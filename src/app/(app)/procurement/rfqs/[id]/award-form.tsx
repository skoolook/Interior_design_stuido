"use client";

import { useState } from "react";
import { awardRfq } from "@/app/actions/procurement";
import { awardFlags, dayText, lineTotal, lowestRates, money, qtyText, type AwardQuote } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Field, Textarea, cx } from "@/components/ui";
import { Tag } from "../../../leads/badges";

type Item = { id: string; name: string; spec: string | null; unit: string; quantity: number; budgetRateFils: number | null };
type Quote = AwardQuote & {
  supplier: string;
  score: number | null;
  deliveryFils: number;
  leadTimeDays: number | null;
  notes: Record<string, string | null>;
};

/** Side-by-side comparison. Each item can go to a different supplier. */
export function AwardForm({
  rfqId,
  items,
  quotes,
  minQuotes,
  todayDay,
  editable,
}: {
  rfqId: string;
  items: Item[];
  quotes: Quote[];
  minQuotes: number;
  todayDay: string;
  editable: boolean;
}) {
  const low = lowestRates(quotes);
  const cheapest = Object.fromEntries(
    items.flatMap((i) => {
      const q = quotes.find((x) => x.rates[i.id] === low[i.id] && low[i.id] != null);
      return q ? [[i.id, q.id]] : [];
    }),
  );
  const [picks, setPicks] = useState<Record<string, string>>(cheapest);
  const chosen = Object.fromEntries(Object.entries(picks).filter(([, q]) => q));
  const flags = awardFlags(chosen, quotes, minQuotes, todayDay);
  const goods = (q: Quote, only?: boolean) =>
    items.reduce((s, i) => (q.rates[i.id] && (!only || chosen[i.id] === q.id) ? s + lineTotal(i.quantity, q.rates[i.id]) : s), 0);
  const winners = quotes.filter((q) => Object.values(chosen).includes(q.id));
  const total = winners.reduce((s, q) => s + goods(q, true) + q.deliveryFils, 0);
  const cell = "px-4 py-3 align-top";

  const table = (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Quote comparison">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200">
            <th scope="col" className="min-w-48 px-4 py-3 font-medium text-neutral-500">Item</th>
            {quotes.map((q) => (
              <th key={q.id} scope="col" className="min-w-44 px-4 py-3 align-bottom font-semibold">
                {q.supplier}
                <span className="block text-xs font-normal text-neutral-500">{q.score == null ? "No track record yet" : `Score ${q.score} / 100`}</span>
              </th>
            ))}
            {editable && <th scope="col" className="px-4 py-3 font-medium text-neutral-500">Skip</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {items.map((i) => (
            <tr key={i.id}>
              <th scope="row" className={cx(cell, "font-normal")}>
                <span className="font-medium">{i.name}</span>
                <span className="block text-xs text-neutral-500">
                  {qtyText(i.quantity, i.unit)}
                  {i.budgetRateFils != null && ` · budget ${money(i.budgetRateFils)}`}
                </span>
              </th>
              {quotes.map((q) => {
                const rate = q.rates[i.id];
                if (!rate) return <td key={q.id} className={cx(cell, "text-neutral-500")}>Not quoted</td>;
                return (
                  <td key={q.id} className={cx(cell, chosen[i.id] === q.id && editable && "bg-neutral-100")}>
                    <label className={cx("flex items-start gap-2", editable && "cursor-pointer")}>
                      {editable && (
                        <input
                          type="radio"
                          name={`pick:${i.id}`}
                          value={q.id}
                          checked={picks[i.id] === q.id}
                          onChange={() => setPicks({ ...picks, [i.id]: q.id })}
                          aria-label={`${q.supplier} for ${i.name}`}
                          className="mt-1 accent-neutral-900"
                        />
                      )}
                      <span className="tabular-nums">
                        {money(rate)} {rate === low[i.id] && <Tag tone="solid">Lowest</Tag>}
                        <span className="block text-xs text-neutral-500">{money(lineTotal(i.quantity, rate))} in total</span>
                        {q.notes[i.id] && <span className="block text-xs text-neutral-600">{q.notes[i.id]}</span>}
                      </span>
                    </label>
                  </td>
                );
              })}
              {editable && (
                <td className={cell}>
                  <input
                    type="radio"
                    name={`pick:${i.id}`}
                    value=""
                    checked={!picks[i.id]}
                    onChange={() => setPicks({ ...picks, [i.id]: "" })}
                    aria-label={`Don't buy ${i.name} from this request`}
                    className="mt-1 accent-neutral-900"
                  />
                </td>
              )}
            </tr>
          ))}
          {(
            [
              ["Delivery", (q) => money(q.deliveryFils)],
              ["Total quoted", (q) => <strong>{money(goods(q) + q.deliveryFils)}</strong>],
              ["Items priced", (q) => `${items.filter((i) => q.rates[i.id]).length} of ${items.length}`],
              ["Lead time", (q) => (q.leadTimeDays == null ? "—" : `${q.leadTimeDays} days`)],
              [
                "Valid until",
                (q) => <>{dayText(q.validUntil)} {q.validUntil && q.validUntil < todayDay && <Tag tone="red">Expired</Tag>}</>,
              ],
            ] as [string, (q: Quote) => React.ReactNode][]
          ).map(([label, value]) => (
            <tr key={label} className="bg-neutral-50/60">
              <th scope="row" className="px-4 py-2 font-normal text-neutral-600">{label}</th>
              {quotes.map((q) => <td key={q.id} className="px-4 py-2 tabular-nums">{value(q)}</td>)}
              {editable && <td />}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (!editable) return table;
  return (
    <ActionForm
      action={awardRfq}
      hidden={{ id: rfqId }}
      className="[&>div:last-child]:px-5 [&>div:last-child]:pb-5 [&>p]:mx-5"
      buttons={[{ label: winners.length > 1 ? `Award and create ${winners.length} draft orders` : "Award and create draft order" }]}
    >
      {table}
      <div className="space-y-4 border-t border-neutral-200 px-5 pt-5">
        <p className="font-semibold tabular-nums">
          Your selection: {money(total)} before VAT
          {winners.length > 0 && <span className="font-normal text-neutral-600"> from {winners.map((w) => w.supplier).join(", ")}</span>}
        </p>
        {flags.length > 0 && (
          <Field label="Reason for this award" hint={`Needed because ${flags.join("; ")}. It's kept in the job's history.`}>
            <Textarea name="reason" rows={2} required />
          </Field>
        )}
      </div>
    </ActionForm>
  );
}

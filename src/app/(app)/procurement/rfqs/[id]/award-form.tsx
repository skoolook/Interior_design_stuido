"use client";

import { useState } from "react";
import { awardRfq } from "@/app/actions/procurement";
import type { Advice, Paid } from "@/lib/bargain";
import { awardFlags, lineTotal, lowestRates, money, type AwardQuote } from "@/lib/procurement";
import { useTongue } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { Field, Textarea, cx } from "@/components/ui";
import { Tag } from "../../../leads/badges";

type Item = { id: string; name: string; spec: string | null; unit: string; quantity: number; budgetRateFils: number | null; last: Paid | null };
type Quote = AwardQuote & {
  supplier: string;
  score: number | null;
  deliveryFils: number;
  leadTimeDays: number | null;
  notes: Record<string, string | null>;
  /** Their words held against what was asked for. */
  checks: Record<string, { bad: string; good: string; ask: string }>;
};

/** Side-by-side comparison. Each item can go to a different supplier. */
export function AwardForm({
  rfqId,
  items,
  quotes,
  minQuotes,
  todayDay,
  editable,
  advice,
  firsts,
}: {
  rfqId: string;
  items: Item[];
  quotes: Quote[];
  minQuotes: number;
  todayDay: string;
  editable: boolean;
  /** The mix worked out from price, record, dates and delivery. */
  advice: Advice | null;
  /** Prices before the supplier lowered them, by quote and item. */
  firsts: Record<string, number>;
}) {
  const { t, day, qty, lang } = useTongue();
  const low = lowestRates(quotes);
  const [picks, setPicks] = useState<Record<string, string>>(advice?.picks ?? {});
  const chosen = Object.fromEntries(Object.entries(picks).filter(([, q]) => q));
  const flags = awardFlags(chosen, quotes, minQuotes, todayDay, lang === "ar" ? t : undefined);
  const goods = (q: Quote, only?: boolean) =>
    items.reduce((s, i) => (q.rates[i.id] && (!only || chosen[i.id] === q.id) ? s + lineTotal(i.quantity, q.rates[i.id]) : s), 0);
  const asAdvised = !!advice && items.every((i) => (chosen[i.id] ?? "") === (advice.picks[i.id] ?? ""));
  const winners = quotes.filter((q) => Object.values(chosen).includes(q.id));
  const total = winners.reduce((s, q) => s + goods(q, true) + q.deliveryFils, 0);
  const cell = "px-4 py-3 align-top";

  const table = (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Quote comparison")}>
      <table className="w-full text-start text-sm [&_th]:text-start">
        <thead>
          <tr className="border-b border-neutral-200">
            <th scope="col" className="min-w-48 px-4 py-3 font-medium text-neutral-500">{t("Item")}</th>
            {quotes.map((q) => (
              <th key={q.id} scope="col" className="min-w-44 px-4 py-3 align-bottom font-semibold">
                <bdi>{q.supplier}</bdi>
                <span className="block text-xs font-normal text-neutral-500">{q.score == null ? t("No track record yet") : t("Score {n} / 100", { n: q.score })}</span>
              </th>
            ))}
            {editable && <th scope="col" className="px-4 py-3 font-medium text-neutral-500">{t("Skip")}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {items.map((i) => (
            <tr key={i.id}>
              <th scope="row" className={cx(cell, "font-normal")}>
                <span className="font-medium"><bdi>{i.name}</bdi></span>
                <span className="block text-xs text-neutral-500">
                  {qty(i.quantity, i.unit)}
                  {i.budgetRateFils != null && <> · {t("budget {money}", { money: money(i.budgetRateFils) })}</>}
                </span>
                {i.last && <span className="block text-xs text-neutral-600">{t("Last paid {money}, {name}, {day}", { money: money(i.last.rateFils), name: i.last.supplier, day: day(i.last.on) })}</span>}
              </th>
              {quotes.map((q) => {
                const rate = q.rates[i.id];
                if (!rate) return <td key={q.id} className={cx(cell, "text-neutral-500")}>{t("Not quoted")}</td>;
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
                          aria-label={t("{supplier} for {item}", { supplier: q.supplier, item: i.name })}
                          className="mt-1 accent-neutral-900"
                        />
                      )}
                      <span className="tabular-nums">
                        {money(rate)} {advice?.picks[i.id] === q.id && <Tag tone="solid">{t("Best buy")}</Tag>} {rate === low[i.id] && <Tag tone="outline">{t("Lowest")}</Tag>}
                        {firsts[`${q.id}:${i.id}`] > rate && <span className="block text-xs text-neutral-600">{t("was")} <s>{money(firsts[`${q.id}:${i.id}`])}</s></span>}
                        {i.last && i.last.rateFils !== rate && <span className={cx("block text-xs", rate > i.last.rateFils ? "text-red-700" : "text-neutral-600")}>{t(rate > i.last.rateFils ? "{n}% more than last time" : "{n}% less than last time", { n: Math.abs(Math.round((rate / i.last.rateFils - 1) * 1000) / 10) })}</span>}
                        <span className="block text-xs text-neutral-500">{t("{money} in total", { money: money(lineTotal(i.quantity, rate)) })}</span>
                        {q.notes[i.id] && <span className="block text-xs text-neutral-600" dir="auto">{q.notes[i.id]}</span>}
                        {q.checks[i.id]?.bad && <span className="mt-1 block text-xs font-medium text-amber-800">{t("Not as asked:")} {q.checks[i.id].bad}</span>}
                        {q.checks[i.id]?.good && <span className="block text-xs text-neutral-600">{t("As asked:")} {q.checks[i.id].good}</span>}
                        {q.checks[i.id]?.ask && <span className="block text-xs text-neutral-600">{t("They don't say:")} {q.checks[i.id].ask}</span>}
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
                    aria-label={t("Don't buy {item} from this request", { item: i.name })}
                    className="mt-1 accent-neutral-900"
                  />
                </td>
              )}
            </tr>
          ))}
          {(
            [
              [t("Delivery cost"), (q) => money(q.deliveryFils)],
              [t("Total quoted"), (q) => <strong>{money(goods(q) + q.deliveryFils)}</strong>],
              [t("Items priced"), (q) => t("{n} of {m}", { n: items.filter((i) => q.rates[i.id]).length, m: items.length })],
              [t("Lead time"), (q) => (q.leadTimeDays == null ? "—" : t("{n} days", { n: q.leadTimeDays }))],
              [
                t("Valid until"),
                (q) => <>{day(q.validUntil)} {q.validUntil && q.validUntil < todayDay && <Tag tone="red">{t("Expired")}</Tag>}</>,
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
      buttons={[{ label: winners.length > 1 ? t("Award and create {n} draft orders", { n: winners.length }) : "Award and create draft order" }]}
    >
      {table}
      <div className="space-y-4 border-t border-neutral-200 px-5 pt-5">
        <p className="font-semibold tabular-nums">
          {t("Your selection: {money} before VAT", { money: money(total) })}
          {winners.length > 0 && <span className="font-normal text-neutral-600"> {t("from {names}", { names: winners.map((w) => w.supplier).join(lang === "ar" ? "، " : ", ") })}</span>}
        </p>
        {!asAdvised && advice && <button type="button" onClick={() => setPicks(advice.picks)} className="link text-sm font-medium">{t("Go back to the best buy")}</button>}
        {flags.length > 0 && (
          <Field label={t("Reason for this award")} hint={t("Needed because {why}. It's kept in the job's history.", { why: flags.join(lang === "ar" ? "؛ " : "; ") })}>
            <Textarea key={String(asAdvised)} name="reason" rows={2} required defaultValue={asAdvised ? advice.reason : ""} />
          </Field>
        )}
      </div>
    </ActionForm>
  );
}

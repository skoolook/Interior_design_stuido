"use client";

import Link from "next/link";
import { useState } from "react";
import { createDirectPo, createRfq } from "@/app/actions/procurement";
import type { Trade } from "@/db/schema";
import { ITEM_STAGE_LABEL, TRADE_LABEL, lineTotal, moneyShort } from "@/lib/procurement";
import { MAKE_LABEL, WAY, hasSize, makeOf } from "@/lib/made-to-order";
import type { BuyGap } from "@/lib/buy-check";
import type { ScheduleRow } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { useTongue } from "@/components/say";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { Tag } from "../../../leads/badges";

type SupplierOption = { id: string; name: string; trades: Trade[] };
const STAGE_TONE = {
  to_buy: "quiet",
  quoting: "outline",
  preparing: "amber",
  part_ordered: "amber",
  ordered: "solid",
  part_delivered: "amber",
  delivered: "solid",
} as const;

export function Schedule({
  leadId,
  rows,
  gaps,
  suppliers,
  manage,
  costs,
  defaultDue,
}: {
  leadId: string;
  rows: ScheduleRow[];
  /** What isn't ready to be bought, by item. */
  gaps: Record<string, BuyGap[]>;
  suppliers: SupplierOption[];
  manage: boolean;
  costs: boolean;
  defaultDue: string;
}) {
  const { t, day, qty, list, lang } = useTongue();
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<"rfq" | "po">("rfq");
  const open = rows.filter((r) => r.toOrder > 0);
  // A row that was picked and then ordered elsewhere drops out on its own.
  const chosen = open.filter((r) => picked.includes(r.id));
  const made = chosen.filter((r) => makeOf(r) === "custom"), ready = chosen.length - made.length;
  const trades = new Set(chosen.map((r) => r.trade));
  // Suppliers for the picked trades first.
  const sorted = [...suppliers].sort(
    (a, b) => Number(b.trades.some((t) => trades.has(t))) - Number(a.trades.some((t) => trades.has(t))),
  );
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const must = (id: string) => (gaps[id] ?? []).filter((g) => g.must);
  const unsaid = chosen.filter((r) => must(r.id).some((g) => g.param)), wrong = chosen.flatMap((r) => must(r.id).filter((g) => !g.param).map((g) => ({ r, g })));
  const allPicked = open.length > 0 && chosen.length === open.length;

  return (
    <>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Material schedule")}>
        <table className="w-full text-start text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs text-neutral-500">
              {manage && (
                <th scope="col" className="py-2.5 ps-5">
                  <input
                    type="checkbox"
                    aria-label={t("Select everything still to order")}
                    checked={allPicked}
                    disabled={open.length === 0}
                    onChange={() => setPicked(allPicked ? [] : open.map((r) => r.id))}
                    className="accent-neutral-900"
                  />
                </th>
              )}
              <th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Item")}</th>
              <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Needed")}</th>
              <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Ordered")}</th>
              <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("On site")}</th>
              <th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Status")}</th>
              <th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Order by")}</th>
              {costs && <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Budget")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <tr key={r.id} className={picked.includes(r.id) && r.toOrder > 0 ? "bg-neutral-50" : undefined}>
                {manage && (
                  <td className="py-3 ps-5 align-top">
                    <input
                      type="checkbox"
                      aria-label={t("Select {what}", { what: r.name })}
                      checked={picked.includes(r.id) && r.toOrder > 0}
                      disabled={r.toOrder <= 0}
                      onChange={() => toggle(r.id)}
                      className="accent-neutral-900"
                    />
                  </td>
                )}
                <td className="min-w-52 px-4 py-3 align-top">
                  {manage ? (
                    <Link href={`/procurement/items/${r.id}`} className="link"><bdi>{r.name}</bdi></Link>
                  ) : (
                    <span className="font-medium"><bdi>{r.name}</bdi></span>
                  )}
                  <p className="text-xs text-neutral-500">{list([t(TRADE_LABEL[r.trade]), r.room, r.spec])}</p>
                  {makeOf(r) === "custom" && <p className="mt-1 text-xs"><Tag tone="outline">{t(MAKE_LABEL.custom)}</Tag>{!hasSize(r) && r.toOrder > 0 && <span className="ms-2 text-amber-800">{t("No size yet")}</span>}</p>}
                  {r.mockupOf && <p className="mt-1 text-xs"><Tag tone="outline">{t("Sample")}</Tag></p>}
                  {(gaps[r.id]?.length ?? 0) > 0 && <ul className="mt-1.5 space-y-0.5 text-xs">{gaps[r.id].slice(0, 4).map((g) => <li key={g.key} className={g.must ? "text-amber-800" : "text-neutral-600"}>{g.say}</li>)}{gaps[r.id].length > 4 && <li className="text-neutral-600">{t("and {n} more", { n: gaps[r.id].length - 4 })}</li>}</ul>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-end align-top tabular-nums">{qty(r.needed, r.unit)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-end align-top tabular-nums">{qty(r.placed)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-end align-top tabular-nums">{qty(r.delivered)}</td>
                <td className="whitespace-nowrap px-4 py-3 align-top"><Tag tone={STAGE_TONE[r.stage]}>{t(ITEM_STAGE_LABEL[r.stage])}</Tag>{r.stock > 0 && <p className="mt-1 text-xs text-neutral-600">{t("{n} from your store", { n: qty(r.stock, r.unit) })}</p>}</td>
                <td className="whitespace-nowrap px-4 py-3 align-top">
                  {r.unplaced > 0 ? day(r.orderByDay) : "—"}{" "}
                  {r.urgency === "late" && <Tag tone="red">{t("Late")}</Tag>}
                  {r.urgency === "soon" && <Tag tone="amber">{t("This week")}</Tag>}
                </td>
                {costs && (
                  <td className="whitespace-nowrap px-4 py-3 text-end align-top tabular-nums">
                    {r.budgetRateFils != null ? moneyShort(lineTotal(r.needed, r.budgetRateFils)) : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {manage && (
        <div className="border-t border-neutral-200 p-5">
          {chosen.length === 0 ? (
            <p className="text-sm text-neutral-600">{t("Tick the items you want to buy, then ask suppliers for quotes or order directly.")}</p>
          ) : suppliers.length === 0 ? (
            <p className="text-sm">
              <Link href="/procurement/suppliers/new" className="link">{t("Add a supplier")}</Link> {t("before you buy.")}
            </p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-4">
                <p className="font-medium">{t("Selected: {n}", { n: chosen.length })}</p>
                <div role="radiogroup" aria-label={t("How to buy")} className="flex gap-2 text-sm">
                  {(["rfq", "po"] as const).map((m) => (
                    <label key={m} className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-3 py-1 transition-colors has-checked:border-neutral-900 has-checked:bg-neutral-100">
                      <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="accent-neutral-900" />
                      {m === "rfq" ? t("Ask for quotes") : t("Order directly")}
                    </label>
                  ))}
                </div>
              </div>
              {made.length > 0 && <p role="note" className="mb-4 max-w-2xl rounded-2xl bg-neutral-100 px-4 py-3 text-sm">{made.length === chosen.length ? t("This is made to measure.") : made.length > 3 ? t("Made to measure: {list} and {n} more.", { list: made.slice(0, 3).map((r) => r.name).join(", "), n: made.length - 3 }) : t("Made to measure: {list}.", { list: made.map((r) => r.name).join(", ") })} {t("The way is: {list}.", { list: lang === "ar" ? WAY.custom.map((w) => t(w)).join("، ") : WAY.custom.join(", ").toLowerCase() })}{mode === "po" && ` ${t("A direct order skips the comparison, so only do it with a price you trust.")}`}{ready > 0 && made.length > 0 && ` ${t("Ready-made things are quicker in an order of their own.")}`}</p>}
              {wrong.length > 0 && <div role="note" className="mb-4 max-w-2xl rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><p className="font-medium">{t("Look at these first")}</p><ul className="mt-1 list-disc ps-5">{wrong.slice(0, 6).map(({ r, g }) => <li key={r.id + g.key}><Link className="link" href={`/procurement/items/${r.id}`}><bdi>{r.name}</bdi></Link>: {g.say}</li>)}</ul></div>}
              {unsaid.length > 0 && <p role="note" className="mb-4 max-w-2xl rounded-2xl bg-neutral-100 px-4 py-3 text-sm">{mode === "rfq" ? t("Something isn't written down for {n} of these. Each supplier is asked to write it with their price.", { n: unsaid.length }) : t("Something isn't written down for {n} of these. Write it first, or a manager is asked before the order goes out.", { n: unsaid.length })}</p>}
              {mode === "rfq" ? (
                <ActionForm action={createRfq} hidden={{ leadId }} buttons={[{ label: "Create quote request" }]}>
                  {chosen.map((r) => <input key={r.id} type="hidden" name="itemId" value={r.id} />)}
                  <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
                    <Field label={t("Title")}><Input name="title" required maxLength={200} defaultValue={[...trades].map((t) => TRADE_LABEL[t]).join(", ")} /></Field>
                    <Field label={t("Quotes due by")}><Input name="dueOn" type="date" required defaultValue={defaultDue} /></Field>
                  </div>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">{t("Suppliers to ask")}</legend>
                    <div className="flex flex-wrap gap-2">
                      {sorted.map((s) => (
                        <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-3 py-1 text-sm transition-colors has-checked:border-neutral-900 has-checked:bg-neutral-100">
                          <input type="checkbox" name="supplierId" value={s.id} className="accent-neutral-900" />
                          <bdi>{s.name}</bdi>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Field label={t("Message to suppliers")}><Textarea name="notes" rows={2} /></Field>
                </ActionForm>
              ) : (
                <ActionForm action={createDirectPo} hidden={{ leadId }} buttons={[{ label: "Create draft order" }]}>
                  {chosen.map((r) => <input key={r.id} type="hidden" name="itemId" value={r.id} />)}
                  <Field label={t("Supplier")} hint={t("The draft starts with your budget rates. You can change them before submitting.")}>
                    <Select name="supplierId" required defaultValue="" className="max-w-sm">
                      <option value="" disabled>{t("Choose a supplier")}</option>
                      {sorted.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                </ActionForm>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { fillFromBoq } from "@/app/actions/studio";
import { AUTHORITIES, AUTHORITY_KEYS, KINDS, KIND_KEYS, fact, factsFor, linesFor, surety, twoPrices, usualFor, valuesOf, type Authority, type FactKey, type Given, type Hints, type Job, type Kind, type Line, type Priced, type Rate } from "@/lib/boq";
import { money, moneyShort } from "@/lib/procurement";
import { keepValues } from "@/components/action-form";
import { useSaving } from "@/components/use-saving";
import { Alert, Button, Card, Field, Input, Select, cx } from "@/components/ui";
import { Tag } from "../../../leads/badges";

type Props = {
  id: string; seen: string; hints: Hints; rates: Record<string, Rate[]>; start: Job; given: Given; counted: Record<string, number>; left: string[]; picked: Record<string, string>; again: boolean; stays: number;
  usual: { from: number; to: number; checked: string } | null;
};
const cell = "rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-neutral-900";
/** Null for something that isn't a number yet. */
const read = (v: string) => { const t = v.replace(/,/g, "").trim(); return t && Number.isFinite(Number(t)) && Number(t) >= 0 ? Number(t) : null; };
const show = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");
const texts = (o: Partial<Record<string, number>>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
const numbers = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => { const n = read(v); return n == null ? [] : [[k, n]]; }));

function Meter({ label, pct, note }: { label: string; pct: number; note: string }) {
  return (
    <div>
      <p className="flex justify-between gap-3 text-sm"><span>{label}</span><span className="font-semibold tabular-nums">{pct}%</span></p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200" role="img" aria-label={`${label}: ${pct}%`}><div className="h-full rounded-full bg-neutral-900 transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
      <p className="mt-2 text-xs text-neutral-600">{note}</p>
    </div>
  );
}

export function BoqList({ id, seen, hints, rates, start, given, counted: before, left: out, picked, again, stays, usual }: Props) {
  const [state, action, pending, formAction] = useSaving(fillFromBoq);
  const [job, setJob] = useState<Job>(start);
  const [facts, setFacts] = useState<Record<string, string>>(() => texts(given));
  const [counted, setCounted] = useState<Record<string, string>>(() => texts(before));
  const [left, setLeft] = useState(out);
  const [picks, setPicks] = useState(picked);
  const [typed, setTyped] = useState<Record<string, { cost: string; price: string }>>({});
  const [ask, setAsk] = useState(true);

  const known = numbers(facts) as Given;
  const values = valuesOf(job, known, hints);
  const lines = linesFor(job, known, hints);
  const hand = numbers(counted);
  const own = Object.fromEntries(Object.entries(typed).flatMap(([k, t]) => { const price = read(t.price); const cost = k.startsWith("fee-") ? price : read(t.cost); return cost != null && price ? [[k, { costFils: Math.round(cost * 100), priceFils: Math.round(price * 100) }]] : []; }));
  const rateOf = (key: string): Rate | null => {
    const mine = own[key];
    if (mine && !rates[key]) return { ids: [], times: 1, name: "", unit: "", ...mine, library: false };
    return rates[key]?.find((r) => r.ids.join() === picks[key]) ?? rates[key]?.[0] ?? null;
  };
  const rows = lines.map((line) => { const rate = rateOf(line.key); const quantity = hand[line.key] ?? line.quantity; const on = !left.includes(line.key); return { line, rate, quantity, on, fils: on && rate ? Math.round(rate.priceFils * quantity) : 0 }; });
  const priced: Priced[] = rows.filter((r) => r.on && r.rate).map((r) => ({ line: r.line, fils: r.fils, own: !r.rate!.library, counted: hand[r.line.key] != null }));
  const total = priced.reduce((n, p) => n + p.fils, 0);
  const cost = rows.reduce((n, r) => n + (r.on && r.rate ? r.rate.costFils * r.quantity : 0), 0);
  const s = surety(priced);
  const worth = new Map(s.next.map((x) => [x.key, x.fils]));
  const top = new Set(s.next.slice(0, 3).map((x) => x.key));
  const none = rows.filter((r) => r.on && !r.rate).length;
  const foot = values.sqft ? Math.round(total / 100 / values.sqft) : 0;
  const data = JSON.stringify({
    ...job, given: known, counted: hand, left, ask,
    picks: Object.fromEntries(Object.entries(picks).filter(([k, v]) => rates[k]?.[0] && rates[k][0].ids.join() !== v)),
    typed: Object.fromEntries(Object.entries(own).filter(([k]) => !rates[k])),
  });

  return (
    <form action={formAction} onSubmit={keepValues(action)} className="grid gap-6 lg:grid-cols-[1fr_19rem]">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="data" value={data} />
      <div className="min-w-0 space-y-6">
        <Card className="p-5">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">The job</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kind of place"><Select value={job.kind} onChange={(e) => setJob({ ...job, kind: e.target.value as Kind })}>{KIND_KEYS.map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</Select></Field>
            <Field label="Who approves it"><Select value={job.authority} onChange={(e) => setJob({ ...job, authority: e.target.value as Authority })}>{AUTHORITY_KEYS.map((k) => <option key={k} value={k}>{AUTHORITIES[k].label}</option>)}</Select></Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={job.strip} onChange={(e) => setJob({ ...job, strip: e.target.checked })} /> An old fit-out has to come out</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={job.furniture} onChange={(e) => setJob({ ...job, furniture: e.target.checked })} /> Price furniture too</label>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold tracking-tight">Numbers that make it accurate</h2>
          <p className="mt-1 text-sm text-neutral-600">Grey numbers are worked out. Type the real one over them. The price rests most on the ones marked “Find out first”.</p>
          <ul className="mt-5 grid gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
            {factsFor(job.kind).map((k) => <Fact key={k} k={k} text={facts[k] ?? ""} value={values[k]} hint={hints[k]} worth={worth.get(k)} first={top.has(k)} onChange={(v) => setFacts({ ...facts, [k]: v })} />)}
          </ul>
        </Card>

        {!lines.length && <Card className="p-8 text-center text-neutral-600">Type the floor area, and the list fills itself.</Card>}
        {[...Map.groupBy(rows, (r) => r.line.section)].map(([section, list]) => (
          <Card key={section} className="p-0">
            <h2 className="flex items-baseline justify-between gap-4 border-b border-neutral-200 px-5 py-3 font-semibold"><span>{section}</span><span className="tabular-nums">{moneyShort(list.reduce((n, r) => n + r.fils, 0))}</span></h2>
            <ul className="divide-y divide-neutral-100">
              {list.map(({ line, rate, quantity, on, fils }) => (
                <li key={line.key} className="px-5 py-4 text-sm">
                  <div className="flex items-start gap-3">
                    <input type="checkbox" aria-label={line.name} checked={on} onChange={() => setLeft(on ? [...left, line.key] : left.filter((k) => k !== line.key))} className="mt-1" />
                    <div className="min-w-0 flex-1">
                      <p className={cx("font-medium", !on && "text-neutral-500 line-through")}>{line.name}</p>
                      {on && <p className="mt-0.5 text-neutral-600">{hand[line.key] != null ? "You counted this" : line.how}{line.assumed.length > 0 && hand[line.key] == null && `. Assumed: ${line.assumed.map((f) => fact(f).label.toLowerCase()).join(", ")}`}</p>}
                    </div>
                    {on && <p className="shrink-0 font-semibold tabular-nums">{rate ? moneyShort(fils) : <Tag tone="amber">No rate yet</Tag>}</p>}
                  </div>
                  {on && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 pl-7">
                      <input aria-label={`Quantity, ${line.name}`} inputMode="decimal" placeholder={show(line.quantity)} value={counted[line.key] ?? ""} onChange={(e) => setCounted({ ...counted, [line.key]: e.target.value })} className={cx(cell, "w-24")} />
                      <span className="w-12 text-neutral-600">{line.unit}</span>
                      {rates[line.key] ? (
                        <select aria-label={`Rate, ${line.name}`} value={rate!.ids.join()} onChange={(e) => setPicks({ ...picks, [line.key]: e.target.value })} className={cx(cell, "chevron min-w-0 flex-1 basis-56")}>
                          {rates[line.key].map((r) => <option key={r.ids.join()} value={r.ids.join()}>{money(r.priceFils)} · {r.name}{r.library ? " (guide price)" : ""}</option>)}
                        </select>
                      ) : (
                        (line.key.startsWith("fee-") ? (["price"] as const) : (["cost", "price"] as const)).map((f) => (
                          <input key={f} aria-label={`${f === "cost" ? "Your cost" : "Your price"}, ${line.name}`} inputMode="decimal" placeholder={f === "cost" ? "Your cost, AED" : line.key.startsWith("fee-") ? "The fee, AED" : "Your price, AED"} value={typed[line.key]?.[f] ?? ""} onChange={(e) => setTyped({ ...typed, [line.key]: { ...(typed[line.key] ?? { cost: "", price: "" }), [f]: e.target.value } })} className={cx(cell, "min-w-0 flex-1 basis-32")} />
                        ))
                      )}
                    </div>
                  )}
                  {on && rate && <Warnings line={line} rate={rate} all={rates[line.key] ?? []} quantity={quantity} />}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <div>
        <Card className="space-y-5 p-5 lg:sticky lg:top-20">
          <div>
            <p className="text-sm text-neutral-600">This list, before VAT</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums" aria-live="polite">{moneyShort(total)}</p>
            {foot > 0 && <p className="mt-1 text-sm text-neutral-600">AED {foot.toLocaleString("en-US")} a sq ft{usual && job.kind === start.kind && `. Firms publish ${usual.from.toLocaleString("en-US")} to ${usual.to.toLocaleString("en-US")} (${usual.checked})`}</p>}
            {total > 0 && <p className="mt-1 text-sm text-neutral-600">Margin {Math.floor((1 - cost / total) * 100)}%</p>}
          </div>
          {total > 0 && (
            <>
              <Meter label="Rests on real numbers" pct={s.known} note={s.next.length ? `Find out next: ${s.next.slice(0, 3).map((x) => fact(x.key).label.toLowerCase()).join(", ")}.` : "Nothing is assumed any more."} />
              <Meter label="Your own rates" pct={s.own} note={s.own < 100 ? "The rest uses guide prices from the ready-made library. Your own price list replaces them." : "Every rate comes from your catalogue."} />
              {s.own < 100 && <Link href="/catalogue#import" className="text-sm font-medium underline underline-offset-4">Import a price list from Excel</Link>}
            </>
          )}
          {none > 0 && <p className="text-sm text-neutral-600">{none === 1 ? "One row has" : `${none} rows have`} no rate. Type one, or it is left out and noted for the estimator.</p>}
          {stays > 0 && <p className="text-sm text-neutral-600">{stays === 1 ? "One other line stays" : `${stays} other lines stay`} on the quotation.</p>}
          {s.next.length > 0 && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={ask} onChange={(e) => setAsk(e.target.checked)} className="mt-0.5" /> Ask whoever measures for the missing numbers</label>}
          {state?.error && <Alert kind="error">{state.error}</Alert>}
          <Button disabled={pending || !total} className="w-full">{pending ? "Working…" : again ? "Update the quotation" : "Put it on the quotation"}</Button>
          {again && <p className="text-xs text-neutral-600">This replaces the lines that came from the list before, with any changes made to them.</p>}
        </Card>
      </div>
    </form>
  );
}

function Fact({ k, text, value, hint, worth, first, onChange }: { k: FactKey; text: string; value: number; hint?: Hints[FactKey]; worth?: number; first: boolean; onChange: (v: string) => void }) {
  const f = fact(k);
  const mine = read(text) != null;
  const bad = !!text.trim() && !mine;
  const from = bad ? "Write a number" : mine ? "You gave this" : (hint?.from ?? "Worked out");
  const sureNow = mine || (!!hint?.sure && !bad);
  return (
    <li>
      <label className="block">
        <span className="block text-sm font-medium">{f.label}{f.unit && <span className="font-normal text-neutral-600"> ({f.unit})</span>}</span>
        <span className="mt-1.5 block"><Input inputMode="decimal" placeholder={show(value)} value={text} onChange={(e) => onChange(e.target.value)} aria-invalid={bad || undefined} /></span>
      </label>
      {first && !sureNow && !bad && <p className="mt-2"><Tag tone="amber">Find out first</Tag></p>}
      <p className={cx("mt-1.5 text-xs", bad ? "text-red-700" : "text-neutral-600")}>{from}{!sureNow && !bad && worth ? `. ${moneyShort(worth)} rests on it` : ""}</p>
      {!sureNow && !bad && <p className="mt-0.5 text-xs text-neutral-600">{f.get}. {value > 0 && <button type="button" className="font-medium text-neutral-900 underline underline-offset-2" onClick={() => onChange(String(Math.round(value * 100) / 100))} aria-label={`${show(value)} is right for ${f.label}`}>It is {show(value)}</button>}</p>}
    </li>
  );
}

function Warnings({ line, rate, all, quantity }: { line: Line; rate: Rate; all: Rate[]; quantity: number }) {
  const twin = twoPrices(all, rate);
  const usual = usualFor(line.key);
  const each = rate.priceFils / 100;
  const says = [
    twin && `Your price list has this twice: ${money(rate.priceFils)} and ${money(twin.priceFils)}. The gap here is ${moneyShort(Math.abs(rate.priceFils - twin.priceFils) * quantity)}.`,
    usual && (each < usual[0] || each > usual[1]) && `Published UAE prices run from AED ${usual[0].toLocaleString("en-US")} to ${usual[1].toLocaleString("en-US")}. Yours is ${each < usual[0] ? "below" : "above"} that.`,
    rate.costFils >= rate.priceFils && !line.key.startsWith("fee-") && (rate.costFils > rate.priceFils ? "This rate sells below its cost." : "This rate has no profit in it, or its cost is missing."),
  ].filter(Boolean);
  return says.length ? <ul className="mt-2 space-y-1 pl-7 text-xs text-neutral-700">{says.map((t) => <li key={String(t)}>{t}</li>)}</ul> : null;
}

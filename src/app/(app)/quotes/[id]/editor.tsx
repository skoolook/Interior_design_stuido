"use client";

import { useEffect, useRef, useState } from "react";
import type { Level } from "@/lib/levels";
import { wordText } from "../../catalogue/word";
import { goesInQuote, pickProducts, saveQuote, type ProductHit } from "@/app/actions/studio";
import type { Trade } from "@/db/schema";
import { TRADES, TRADE_LABEL, lineTotal, money, moneyShort } from "@/lib/procurement";
import { USUAL_EXCLUSIONS, type Lang } from "@/lib/proposal";
import { linePicture, quoteTotals, worstMargin, type LinePicture } from "@/lib/quotes";
import type { Pick, Suggestion } from "@/lib/room-service";
import { Alert, Button, Card, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { LinePic, Picture } from "../../catalogue/picture";
import { keepValues } from "@/components/action-form";
import { useTongue } from "@/components/say";
import { useSaving } from "@/components/use-saving";

export type EditorLine = {
  key: string; boqKey: string | null; productId: string | null; room: string; name: string; spec: string; trade: Trade; labour: boolean; optional: boolean;
  unit: string; quantity: string; cost: string; price: string; picture: LinePicture | null;
};
type Props = {
  id: string; seen: string; /** Above this many fils the owner has to say yes. */ ownerFils: number | null; vatPct: number; minMarginPct: number; level: Level; today: string;
  head: { discountPct: number; offFils: number; riskPct: number; lang: Lang; weeks: number | null; intro: string; exclusions: string; validUntil: string; paymentTerms: string; notes: string };
  risk: { pct: number; why: string[] };
  lines: EditorLine[];
};

const amount = (v: string) => Number(v.replace(/,/g, "") || NaN);
const inFils = (v: string) => Math.round((amount(v) || 0) * 100);
const cell = "w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm focus:border-neutral-900";
/** So many lines are on screen at once. With thousands of them every key press would be slow. */
const PART = 100;
let made = 0;
const newKey = () => `n${++made}`;

export function QuoteEditor({ id, seen, ownerFils, vatPct, minMarginPct, level, today, head, risk, lines: initial }: Props) {
  const { t: say, lang } = useTongue();
  const [state, action, pending, formAction] = useSaving(saveQuote);
  const [h, setHead] = useState({ ...head, discountPct: String(head.discountPct), off: head.offFils ? String(head.offFils / 100) : "", riskPct: String(head.riskPct), weeks: String(head.weeks ?? "") });
  const [lines, setLines] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [find, setFind] = useState(""), [part, setPart] = useState(0);
  const [sent, setSent] = useState(seen);
  // A save returns with a new timestamp; from then on the page is clean again.
  if (sent !== seen) {
    setSent(seen);
    setDirty(false);
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (key: string, patch: Partial<EditorLine>) => {
    setDirty(true);
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const setTop = (patch: Partial<typeof h>) => {
    setDirty(true);
    setHead({ ...h, ...patch });
  };
  const lastRoom = lines.at(-1)?.room ?? "";
  const add = (l: Partial<EditorLine>) => {
    setDirty(true);
    // A new line goes to the end, so that is what is shown.
    setFind("");
    setPart(Math.floor(lines.length / PART));
    setLines((all) => [
      ...all,
      { key: newKey(), boqKey: null, productId: null, room: lastRoom, name: "", spec: "", trade: "other", labour: false, optional: false, unit: "pcs", quantity: "1", cost: "", price: "", picture: null, ...l },
    ]);
  };
  const addProduct = (p: ProductHit) =>
    add({ productId: p.id, name: p.name, spec: p.spec ?? "", trade: p.trade, labour: p.labour, unit: p.unit, cost: String(p.costFils / 100), price: String(p.priceFils / 100), picture: linePicture(p, p) });
  const addPick = (s: Suggestion, p: Pick, optional: boolean) =>
    add({ productId: p.id, room: s.room, name: p.name, spec: p.spec ?? "", trade: p.trade, labour: p.labour, unit: p.unit, quantity: String(s.quantity), optional, cost: String(p.costFils / 100), price: String(p.priceFils / 100), picture: linePicture(p, { imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }) });
  const move = (n: number, by: number) => {
    setDirty(true);
    setLines((all) => {
      const next = [...all];
      const [l] = next.splice(n, 1);
      next.splice(n + by, 0, l);
      return next;
    });
  };

  const parsed = lines.map((l) => ({ ...l, quantity: amount(l.quantity) || 0, costFils: inFils(l.cost), priceFils: inFils(l.price) }));
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), long = lines.length > PART;
  const found = lines.flatMap((l, n) => (!words.length || words.every((w) => `${l.room} ${l.name} ${l.spec}`.toLowerCase().includes(w)) ? [n] : []));
  const parts = Math.max(1, Math.ceil(found.length / PART)), here = Math.min(part, parts - 1), shown = found.slice(here * PART, (here + 1) * PART);
  const turn = !long ? null : (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <span className="tabular-nums text-neutral-600" role="status">{found.length ? say("{a} to {b} of {n}", { a: here * PART + 1, b: here * PART + shown.length, n: found.length }) : say("Nothing here matches.")}</span>
      {parts > 1 && <span className="ms-auto flex gap-2">
        <Button type="button" variant="secondary" disabled={here === 0} onClick={() => setPart(here - 1)}>{say("Previous")}</Button>
        <Button type="button" variant="secondary" disabled={here === parts - 1} onClick={() => setPart(here + 1)}>{say("Next")}</Button>
      </span>}
    </div>
  );
  const terms = { discountPct: Number(h.discountPct) || 0, offFils: inFils(h.off), riskPct: Number(h.riskPct) || 0, vatPct };
  const t = quoteTotals(terms, parsed);
  const worst = worstMargin(terms, parsed, minMarginPct);
  const big = ownerFils != null && t.netFils > ownerFils;
  const low = t.marginPct != null && worst < minMarginPct;
  const data = JSON.stringify({
    lang: h.lang, intro: h.intro, exclusions: h.exclusions, validUntil: h.validUntil, paymentTerms: h.paymentTerms, notes: h.notes,
    discountPct: Number(h.discountPct || 0), offFils: terms.offFils, riskPct: Number(h.riskPct || 0), weeks: h.weeks ? Number(h.weeks) : null,
    lines: parsed.map(({ boqKey, productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils }) => ({ boqKey, productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils })),
  });

  return (
    <form action={formAction} onSubmit={keepValues(action)} className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="data" value={data} />
      <div className="min-w-0 space-y-6">
        <Card className="p-5">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">{say("What's included")}</h2>
          <Picker onPick={addProduct} />
          {lines.length === 0 && <p className="py-10 text-center text-sm text-neutral-600">{say("Search your catalogue above to add the first line.")}</p>}
          {long && <input type="search" value={find} onChange={(e) => { setFind(e.target.value); setPart(0); }} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder={say("Find a room or an item")} aria-label={say("Find a room or an item")} className={cx(cell, "mt-4")} />}
          {turn}
          <ul className="mt-4 space-y-3">
            {shown.map((n) => [lines[n], n] as const).map(([l, n]) => (
              <li key={l.key} className={cx("rounded-xl border border-neutral-200 p-3", l.optional && "bg-neutral-50")}>
                <div className="grid grid-cols-[3.5rem_1fr] items-center gap-2 sm:grid-cols-[3.5rem_8rem_1fr]">
                  <LinePic p={l.picture} className="row-span-2 sm:row-span-1" />
                  <input aria-label={say("Room, line {n}", { n: n + 1 })} placeholder={say("Room")} dir="auto" value={l.room} onChange={(e) => change(l.key, { room: e.target.value })} className={cell} />
                  <input aria-label={say("Item, line {n}", { n: n + 1 })} placeholder={say("Item")} dir="auto" value={l.name} onChange={(e) => change(l.key, { name: e.target.value })} className={cx(cell, "font-medium")} />
                </div>
                <input aria-label={say("Description, line {n}", { n: n + 1 })} placeholder={say("Description for the client")} dir="auto" value={l.spec} onChange={(e) => change(l.key, { spec: e.target.value })} className={cx(cell, "mt-2")} />
                <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1.2fr_1.2fr_auto]">
                  {([["quantity", "Quantity"], ["unit", "Unit"], ["cost", "Cost (AED)"], ["price", "Price (AED)"]] as const).map(([k, label]) => (
                    <label key={k} className="text-xs text-neutral-600">
                      {say(label)}
                      <input inputMode={k === "unit" ? undefined : "decimal"} value={l[k]} onChange={(e) => change(l.key, { [k]: e.target.value })} aria-label={say("{what}, line {n}", { what: say(label), n: n + 1 })} className={cx(cell, "mt-0.5 tabular-nums text-neutral-900")} />
                    </label>
                  ))}
                  <p className="col-span-2 min-w-28 pb-1.5 text-end font-medium tabular-nums sm:col-span-1">{moneyShort(lineTotal(parsed[n].quantity, parsed[n].priceFils))}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-700">
                  <select aria-label={say("Category, line {n}", { n: n + 1 })} value={l.trade} onChange={(e) => change(l.key, { trade: e.target.value as Trade })} className="chevron rounded-lg border border-neutral-300 bg-white py-1 pl-2">
                    {TRADES.map((x) => <option key={x} value={x}>{say(TRADE_LABEL[x])}</option>)}
                  </select>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={l.labour} onChange={(e) => change(l.key, { labour: e.target.checked })} /> {say("Labour")}</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={l.optional} onChange={(e) => change(l.key, { optional: e.target.checked })} /> {say("Optional extra")}</label>
                  <span className="ms-auto flex gap-1">
                    <Small label={say("Move line {n} up", { n: n + 1 })} disabled={n === 0} onClick={() => move(n, -1)}>↑</Small>
                    <Small label={say("Move line {n} down", { n: n + 1 })} disabled={n === lines.length - 1} onClick={() => move(n, 1)}>↓</Small>
                    <Small label={say("Copy line {n}", { n: n + 1 })} onClick={() => add({ ...l, key: newKey(), boqKey: null })}>{say("Copy")}</Small>
                    <Small label={say("Remove line {n}", { n: n + 1 })} onClick={() => { setDirty(true); setLines(lines.filter((x) => x.key !== l.key)); }}>{say("Remove")}</Small>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {turn}
          <Button type="button" variant="secondary" className="mt-4" onClick={() => add({})}>{say("Add a line by hand")}</Button>
        </Card>
        <GoesWell level={level} lines={lines} onAdd={addPick} />
        <Card className="space-y-4 p-5">
          <h2 className="text-lg font-semibold tracking-tight">{say("Terms")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={say("Valid until")} hint={say("30 days if left blank.")}><Input type="date" min={today} value={h.validUntil} onChange={(e) => setTop({ validUntil: e.target.value })} /></Field>
            <Field label={say("Weeks to finish")} hint={say("Shows the client a programme.")}><Input type="number" min={1} max={208} value={h.weeks} onChange={(e) => setTop({ weeks: e.target.value })} /></Field>
            <Field label={say("Discount (%)")}><Input type="number" min={0} max={100} value={h.discountPct} onChange={(e) => setTop({ discountPct: e.target.value })} /></Field>
            <Field label={say("Extra reduction (AED)")} hint={say("A price agreed with the client ends up here.")}><Input inputMode="decimal" value={h.off} onChange={(e) => setTop({ off: e.target.value })} /></Field>
          </div>
          <div className="rounded-2xl bg-neutral-100 p-4">
            <Field label={say("Risk allowance (% of cost)")} hint={say("Money kept back for surprises. The client never sees it.")}><Input type="number" min={0} max={50} value={h.riskPct} onChange={(e) => setTop({ riskPct: e.target.value })} className="max-w-32" /></Field>
            {Number(h.riskPct) !== risk.pct && <p className="mt-3 text-sm text-neutral-700">{say("We suggest {n}%", { n: risk.pct })}{lang === "ar" ? (risk.why.length ? `: ${risk.why.map((x) => say(x)).join("، ")}` : "") : risk.why.length ? `: ${risk.why.join(". ").replace(/\. ([A-Z])/g, (_, c: string) => `, ${c.toLowerCase()}`).replace(/^[A-Z]/, (c) => c.toLowerCase())}` : ""}. <button type="button" className="font-medium underline underline-offset-4" onClick={() => setTop({ riskPct: String(risk.pct) })}>{say("Use {n}%", { n: risk.pct })}</button></p>}
          </div>
          <Field label={say("Payment terms")} hint={say("With shares that add up to 100%, the client sees each payment.")}><Input dir="auto" value={h.paymentTerms} onChange={(e) => setTop({ paymentTerms: e.target.value })} /></Field>
          <Field label={say("Language of the proposal")}><Select value={h.lang} onChange={(e) => setTop({ lang: e.target.value as Lang, ...(h.exclusions === USUAL_EXCLUSIONS[h.lang] && { exclusions: USUAL_EXCLUSIONS[e.target.value as Lang] }) })}><option value="en">{say("English")}</option><option value="ar">{say("Arabic")}</option></Select></Field>
          <Field label={say("First words to the client")} hint={say("Left empty, a short thank you is written for you.")}><Textarea rows={3} dir="auto" value={h.intro} onChange={(e) => setTop({ intro: e.target.value })} /></Field>
          <Field label={say("Not included")} hint={say("One on each line. This prevents arguments later.")}><Textarea rows={4} dir="auto" value={h.exclusions} onChange={(e) => setTop({ exclusions: e.target.value })} /></Field>
          {!h.exclusions && <Button type="button" variant="secondary" onClick={() => setTop({ exclusions: USUAL_EXCLUSIONS[h.lang] })}>{say("Use the usual list")}</Button>}
          <Field label={say("Notes for the client")}><Textarea rows={3} dir="auto" value={h.notes} onChange={(e) => setTop({ notes: e.target.value })} /></Field>
        </Card>
      </div>
      <div>
        <Card className="sticky top-20 space-y-4 p-5 text-sm">
          <div>
            <p className="text-neutral-600">{say("Before VAT")}</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums" aria-live="polite">{moneyShort(t.netFils)}</p>
            <p className="text-neutral-600">{say("{sum} with VAT", { sum: money(t.totalFils) })}</p>
          </div>
          <div>
            <p className="flex justify-between"><span>{say("Margin")}</span><span className={cx("font-semibold tabular-nums", low && "text-red-700")}><bdi dir="ltr">{t.marginPct == null ? "—" : `${t.marginPct}%`}</bdi></span></p>
            <div className="relative mt-2 h-2 rounded-full bg-neutral-200">
              <div className={cx("h-2 rounded-full transition-[width] duration-300", low ? "bg-red-700" : "bg-neutral-900")} style={{ width: `${Math.max(0, Math.min(100, (t.marginPct ?? 0) * 2))}%` }} />
              <span aria-hidden className="absolute -top-1 h-4 w-0.5 rounded bg-neutral-500" style={{ insetInlineStart: `${Math.min(100, minMarginPct * 2)}%` }} />
            </div>
            <p className="mt-2 text-xs text-neutral-600">{low && worst < (t.marginPct ?? 0) && (t.marginPct ?? 0) >= minMarginPct ? say("Falls to {n}% if the client adds only the cheap extras, so a manager has to approve it.", { n: worst }) : low ? say("Below your {n}% minimum, so a manager has to approve it.", { n: minMarginPct }) : say("Your minimum is {n}%.", { n: minMarginPct })}</p>
            {big && <p className="mt-2 text-xs text-neutral-600">{say("Above {sum}, so the owner has to say yes.", { sum: moneyShort(ownerFils) })}</p>}
          </div>
          <dl className="space-y-1 border-t border-neutral-200 pt-3 tabular-nums [&>div]:flex [&>div]:justify-between">
            <div><dt>{say("Materials")}</dt><dd>{moneyShort(t.materialsFils)}</dd></div>
            <div><dt>{say("Labour")}</dt><dd>{moneyShort(t.labourFils)}</dd></div>
            {t.riskFils > 0 && <div><dt>{say("Risk allowance")}</dt><dd>{moneyShort(t.riskFils)}</dd></div>}
            {t.discountFils > 0 && <div><dt>{say("Discount")}</dt><dd><bdi dir="ltr">−{moneyShort(t.discountFils)}</bdi></dd></div>}
            <div className="font-medium"><dt>{say("Profit")}</dt><dd><bdi dir="ltr">{moneyShort(t.profitFils)}</bdi></dd></div>
          </dl>
          {state?.error && <Alert kind="error">{say(state.error)}</Alert>}
          {state?.ok && !pending && !dirty && <Alert kind="ok">{say(state.ok)}</Alert>}
          <div className="space-y-2">
            <Button name="intent" value="submit" disabled={pending} className="w-full justify-center">{low || big ? say("Send for approval") : say("Finish and tell sales")}</Button>
            <Button name="intent" value="save" variant="secondary" disabled={pending} className="w-full justify-center">{pending ? say("Saving…") : dirty ? say("Save draft") : say("Saved")}</Button>
          </div>
        </Card>
      </div>
    </form>
  );
}

const Small = ({ label, ...p }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-label={label} className="press rounded-lg px-2 py-1 font-medium hover:bg-neutral-200 disabled:opacity-30" {...p} />
);

function Picker({ onPick }: { onPick: (p: ProductHit) => void }) {
  const { t: say, qty } = useTongue();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProductHit[] | null>(null);
  const [at, setAt] = useState(0);
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  function type(v: string) {
    setQ(v);
    setAt(0);
    clearTimeout(timer.current);
    const mine = ++run.current;
    if (v.trim().length < 2) return setHits(null);
    timer.current = setTimeout(async () => {
      const found = await pickProducts(v).catch(() => []);
      if (mine === run.current) setHits(found);
    }, 180);
  }
  const pick = (p: ProductHit) => {
    onPick(p);
    type("");
    input.current?.focus();
  };
  return (
    <div className="relative">
      <input
        ref={input}
        role="combobox"
        aria-label={say("Add from the catalogue")}
        aria-expanded={!!hits}
        aria-controls="products"
        aria-activedescendant={hits?.[at] ? `product-${at}` : undefined}
        placeholder={say("Add from the catalogue: sofa, oak, tile…")}
        autoComplete="off"
        value={q}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (hits?.[at]) pick(hits[at]);
          } else if (e.key === "Escape") type("");
          else if (hits?.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setAt((at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
          }
        }}
        className="w-full rounded-xl border border-neutral-300 bg-white px-4 py-3"
      />
      <ul id="products" role="listbox" aria-label={say("Products")} className={cx("absolute inset-x-0 top-full z-10 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-black/10 bg-white p-2 shadow-2xl", !hits?.length && "hidden")}>
        {hits?.map((p, n) => (
          <li key={p.id} id={`product-${n}`} role="option" aria-selected={n === at} onMouseMove={() => at !== n && setAt(n)} onClick={() => pick(p)} className={cx("flex cursor-pointer items-center justify-between gap-4 rounded-xl px-3 py-2 text-sm", n === at && "bg-neutral-900 text-white")}>
            <LinePic p={linePicture(p, p)} className="h-11 w-11" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium"><bdi>{p.name}</bdi></span>
              <span className={cx("block truncate text-xs", n === at ? "text-neutral-300" : "text-neutral-600")}>{p.code}{p.onHand != null && say(", {q} in stock", { q: qty(p.onHand, p.unit) })}{p.word && !(p.word === "shelf" && p.onHand != null) && <>{say(", ")}<span className={cx(p.word === "gone" && "font-semibold")}>{wordText(p.word, p.days, say)}</span></>}</span>
            </span>
            <span className="shrink-0 tabular-nums">{moneyShort(p.priceFils)}/{say(p.unit)}</span>
          </li>
        ))}
      </ul>
      {hits?.length === 0 && <p role="status" className="mt-2 text-sm text-neutral-600">{say("Nothing in the catalogue matches. Add the line by hand below.")}</p>}
    </div>
  );
}

/** The pieces that usually go with what is on the quotation, with pictures. */
function GoesWell({ lines, level, onAdd }: { level: Level; lines: EditorLine[]; onAdd: (s: Suggestion, p: Pick, optional: boolean) => void }) {
  const { t: say } = useTongue();
  const [found, setFound] = useState<Suggestion[]>([]);
  const [turn, setTurn] = useState<Record<string, number>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const key = JSON.stringify(lines.flatMap((l) => (l.productId ? [{ room: l.room.trim(), productId: l.productId, quantity: amount(l.quantity) || 1 }] : [])).slice(-300));
  useEffect(() => {
    let old = false;
    const t = setTimeout(async () => {
      const next = await goesInQuote(JSON.parse(key), level).catch(() => null);
      if (!old && next) setFound(next);
    }, 400);
    return () => {
      old = true;
      clearTimeout(t);
    };
  }, [key, level]);
  const idOf = (s: Suggestion) => `${s.room}/${s.category}/${s.picks[0].id}`;
  const shown = found.filter((s) => !hidden.includes(idOf(s)));
  if (!shown.length) return null;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold tracking-tight">{say("Goes well with this")}</h2>
      <p className="mb-4 text-sm text-neutral-600">{say("Missing pieces, room by room. Add one, or offer it as an extra the client can choose.")}</p>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((s) => {
          const id = idOf(s);
          const p = s.picks[(turn[id] ?? 0) % s.picks.length];
          return (
            <li key={id} className="flex flex-col overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
              <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-32" />
              <div className="flex flex-1 flex-col p-4">
                <p className="font-medium leading-snug"><bdi>{p.name}</bdi></p>
                <p className="mt-1 flex-1 text-xs text-neutral-600">{p.often && `${say("You quote this often.")} `}{say(s.room ? "With: {what} in {room}" : "With: {what}", { what: s.because.split(",")[0], room: say(s.room) })}</p>
                <p className="my-3 font-semibold tabular-nums">{s.quantity} × {moneyShort(p.priceFils)}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" className="px-4 py-1.5" aria-label={say("Add {what}", { what: p.name })} onClick={() => onAdd(s, p, false)}>{say("Add")}</Button>
                  <Button type="button" variant="secondary" className="px-3 py-1.5" aria-label={say("Offer {what} as an extra", { what: p.name })} onClick={() => onAdd(s, p, true)}>{say("As extra")}</Button>
                  {s.picks.length > 1 && <Small label={say("Another choice instead of {what}", { what: p.name })} onClick={() => setTurn({ ...turn, [id]: (turn[id] ?? 0) + 1 })}>{say("Another")}</Small>}
                  <Small label={say("Hide {what}", { what: p.name })} onClick={() => setHidden([...hidden, id])}>{say("Hide")}</Small>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

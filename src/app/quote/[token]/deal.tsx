"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { answerQuote, writeOnQuote } from "@/app/actions/studio";
import { keepValues } from "@/components/action-form";
import { useSaving } from "@/components/use-saving";
import { Alert, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { price, words, type Lang } from "@/lib/proposal";
import { quoteTotals } from "@/lib/quotes";

/** Only what the client may know: no cost ever reaches the browser. */
export type SaleLine = { id: string; quantity: number; priceFils: number; optional: boolean; chosen: boolean };
type Terms = { discountPct: number; offFils: number; vatPct: number };
type Deal = { lang: Lang; totals: ReturnType<typeof quoteTotals>; picked: Set<string>; flip: (id: string) => void; open: boolean; vatPct: number };
const Ctx = createContext<Deal | null>(null);
const useDeal = () => useContext(Ctx)!;

/** Keeps what the client ticks, so every total on the page follows. */
export function DealProvider({ lang, terms, lines, open, children }: { lang: Lang; terms: Terms; lines: SaleLine[]; open: boolean; children: ReactNode }) {
  const [picked, setPicked] = useState(() => new Set(lines.filter((l) => l.chosen).map((l) => l.id)));
  const totals = useMemo(() => quoteTotals(terms, lines.map((l) => ({ ...l, costFils: 0, labour: false, chosen: picked.has(l.id) }))), [terms, lines, picked]);
  const flip = (id: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  return <Ctx.Provider value={{ lang, totals, picked, flip, open, vatPct: terms.vatPct }}>{children}</Ctx.Provider>;
}

export function Extra({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const { picked, flip, open, lang } = useDeal();
  const on = picked.has(id);
  return (
    <li className={cx("break-inside-avoid rounded-2xl border transition-colors", on ? "border-neutral-900 bg-neutral-100" : "border-neutral-200")}>
      <label className={cx("flex items-center gap-4 px-4 py-3", open && "cursor-pointer")}>
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={on} disabled={!open} onChange={() => flip(id)} aria-label={words(lang)("add", { name })} />
        {children}
      </label>
    </li>
  );
}

export function Totals() {
  const { totals: t, lang, vatPct } = useDeal();
  const w = words(lang);
  return (
    <dl className="ms-auto mt-8 max-w-sm space-y-2 tabular-nums [&>div]:flex [&>div]:justify-between" aria-live="polite">
      {t.discountFils > 0 && <><div><dt>{w("subtotal")}</dt><dd>{price(lang, t.subtotalFils)}</dd></div><div><dt>{w("discount")}</dt><dd>−{price(lang, t.discountFils)}</dd></div></>}
      <div><dt>{w("net")}</dt><dd>{price(lang, t.netFils)}</dd></div>
      <div><dt>{w("vat")} {vatPct}%</dt><dd>{price(lang, t.vatFils)}</dd></div>
      <div className="border-t border-neutral-300 pt-3 text-xl font-semibold tracking-tight"><dt>{w("total")}</dt><dd>{price(lang, t.totalFils)}</dd></div>
    </dl>
  );
}

/** The payments, following the total. The last one takes what rounding leaves. */
export function Payments({ stages }: { stages: { name: string; pct: number }[] }) {
  const { totals: t, lang } = useDeal();
  const parts = stages.map((s) => Math.round((t.totalFils * s.pct) / 100));
  parts[parts.length - 1] = t.totalFils - parts.slice(0, -1).reduce((s, p) => s + p, 0);
  return <ol className="mt-3 divide-y divide-neutral-200">{stages.map((s, n) => <li key={n} className="flex justify-between gap-4 py-3"><span><span className="font-medium">{s.name}</span><span className="block text-sm text-neutral-600">{s.pct}% {words(lang)("ofTotal")}</span></span><span className="shrink-0 tabular-nums">{price(lang, parts[n])}</span></li>)}</ol>;
}

export function Accept({ token, name }: { token: string; name: string }) {
  const { totals, lang, picked } = useDeal();
  const w = words(lang);
  const [state, send, pending, formAction] = useSaving(answerQuote);
  const total = price(lang, totals.totalFils);
  return (
    <form action={formAction} onSubmit={keepValues(send)} className="mt-4 space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="seen" value={totals.totalFils} />
      {[...picked].map((id) => <input key={id} type="hidden" name="extra" value={id} />)}
      <Field label={w("fullName")}><Input name="name" required maxLength={200} autoComplete="name" defaultValue={name} /></Field>
      <p className="text-sm text-neutral-600">{w("agree")}</p>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button name="intent" value="accept" disabled={pending} onClick={(e) => { if (!window.confirm(w("sure", { total }).replace(/[\u2068\u2069]/g, ""))) e.preventDefault(); }}>{w("accept", { total })}</Button>
    </form>
  );
}
export function Decline({ token }: { token: string }) {
  const w = words(useDeal().lang);
  const [state, send, pending, formAction] = useSaving(answerQuote);
  return (
    <form action={formAction} onSubmit={keepValues(send)} className="mt-4 space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label={w("name")}><Input name="name" required maxLength={200} /></Field>
      <Field label={w("why")}><Input name="reason" maxLength={2000} dir="auto" /></Field>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button name="intent" value="decline" variant="secondary" disabled={pending}>{w("decline")}</Button>
    </form>
  );
}

export function Write({ token, items, name, studio }: { token: string; items: string[]; name: string; studio: string }) {
  const { lang, vatPct } = useDeal();
  const w = words(lang);
  const [state, send, pending, formAction] = useSaving(writeOnQuote);
  const [offer, setOffer] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state?.ok) return;
    form.current?.reset();
  }, [state]);
  const net = Math.round(Number(offer.replace(/,/g, "")) * 100) || 0;
  return (
    <form ref={form} action={formAction} onSubmit={(e) => { keepValues(send)(e); setOffer(""); }} className="mt-5 space-y-4">
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={w("name")}><Input name="name" required maxLength={200} autoComplete="name" defaultValue={name} /></Field>
        <Field label={w("about")}><Select name="about" defaultValue=""><option value="">{w("whole")}</option>{items.map((i) => <option key={i} value={i}>{i}</option>)}</Select></Field>
      </div>
      <Field label={w("write")}><Textarea name="body" rows={3} maxLength={2000} dir="auto" /></Field>
      <Field label={w("offer")} hint={net > 0 ? w("withVat", { total: price(lang, net + Math.round((net * vatPct) / 100)) }) : undefined}><Input name="offer" inputMode="decimal" className="max-w-60" onChange={(e) => setOffer(e.target.value)} /></Field>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && !pending && <Alert kind="ok">{w("thanksSent", { studio })}</Alert>}
      <Button variant="secondary" disabled={pending}>{w("send")}</Button>
    </form>
  );
}

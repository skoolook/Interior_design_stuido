"use client";

import { useState, useTransition } from "react";
import { bringIn } from "@/app/actions/bring";
import { sheetsOf } from "@/components/read-sheets";
import { useTongue } from "@/components/say";
import { Alert, Button, Field, Input } from "@/components/ui";
import { NO_SIGNAL, lostSignal } from "@/components/use-saving";
import { BRINGS, MOST_ROWS, kindOfSheet, readBring, type BringKind, type Brought } from "@/lib/bring";
import { money } from "@/lib/procurement";
import { STAGE_LABEL } from "@/lib/leads";
import type { Tongue } from "@/lib/say";
import { SheetError } from "@/lib/xlsx";

type Found = { sheet: string; got: Brought };
type Line = { who: string; what: string };
const lines = (b: Brought, { t, day, lang }: Tongue): Line[] =>
  b.kind === "jobs" ? b.items.map((j) => ({ who: j.title === j.name ? j.name : `${j.name}, ${j.title}`, what: [money(j.valueFils), j.receivedFils ? t("{sum} received", { sum: money(j.receivedFils) }) : t("nothing received yet"), j.progress == null ? null : t("{n}% done", { n: j.progress }), j.finish && t("finish {day}", { day: day(j.finish) })].filter(Boolean).join(lang === "ar" ? "، " : ", ") }))
  : b.kind === "suppliers" ? b.items.map((s) => ({ who: s.name, what: [s.contactName, s.phone, s.email].filter(Boolean).join(lang === "ar" ? "، " : ", ") || t("No contact") }))
  : b.items.map((e) => ({ who: e.title ? `${e.name}, ${e.title}` : e.name, what: [t(STAGE_LABEL[e.stage]), e.phone, e.budgetAed && money(e.budgetAed * 100)].filter(Boolean).join(lang === "ar" ? "، " : ", ") }));

/** Reads the firm's own workbook here in the browser. Only the rows shown are sent. */
export function Bring({ kinds, vat }: { kinds: BringKind[]; vat: boolean }) {
  const speaks = useTongue(), { t, lang } = speaks;
  const [found, setFound] = useState<Found[]>([]), [error, setError] = useState<string | null>(null), [said, setSaid] = useState<Record<string, { ok?: string; error?: string }>>({}), [withVat, setWithVat] = useState(false);
  const [busy, start] = useTransition();
  const read = (file: File | undefined) => {
    setFound([]); setError(null); setSaid({});
    if (!file) return;
    start(async () => {
      try {
        if (file.size > 20_000_000) throw new SheetError("This file is too large. Save the list on its own and choose that file.");
        const all = (await sheetsOf(file)).flatMap((s): Found[] => { const k = kindOfSheet(s.rows); const got = k && kinds.includes(k) ? readBring(s.rows, k) : null; return got && got.items.length + got.skipped.length ? [{ sheet: s.name, got }] : []; });
        if (!all.length) throw new SheetError(t("We found no list for this here: {what}. One row has to hold the headings.", { what: kinds.map((k) => t(BRINGS[k])).join(lang === "ar" ? "، " : ", ") }));
        // Jobs first, so that an enquiry that became a job isn't added twice.
        setFound(all.sort((a, b) => Number(b.got.kind === "jobs") - Number(a.got.kind === "jobs")));
      } catch (e) {
        setError(e instanceof SheetError ? e.message : "This file can't be read. Save it again as .xlsx or CSV.");
      }
    });
  };
  const add = (f: Found) => start(async () => {
    try { const r = await bringIn(f.got.kind, f.got.items, withVat); setSaid((s) => ({ ...s, [f.sheet]: r })); } catch (e) { if (!lostSignal(e)) throw e; setSaid((s) => ({ ...s, [f.sheet]: { error: NO_SIGNAL } })); }
  });
  return (
    <div className="space-y-4">
      <Field label={t("Your Excel file")} hint={t("The file stays on this device. You see what we found before anything is added.")}><Input type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt" onChange={(e) => read(e.target.files?.[0])} /></Field>
      {error && <Alert kind="error">{t(error)}</Alert>}
      {found.map((f) => {
        const { items, skipped, kind } = f.got, r = said[f.sheet];
        return (
          <section key={f.sheet} aria-label={f.sheet} className="rounded-2xl bg-neutral-50 p-4 text-sm">
            <h3 className="text-base font-semibold">{t(BRINGS[kind])}</h3>
            <p className="text-neutral-700">{t(items.length === 1 ? "One row in “{sheet}”" : "{n} rows in “{sheet}”", { n: items.length, sheet: f.sheet })}</p>
            <ul className="mt-3 divide-y divide-neutral-200">{lines(f.got, speaks).slice(0, 4).map((l, n) => <li key={n} className="py-2"><span className="block break-words font-medium"><bdi>{l.who}</bdi></span><span className="block break-words text-neutral-700">{l.what}</span></li>)}</ul>
            {items.length > 4 && <p className="text-neutral-700">{t("and {n} more", { n: items.length - 4 })}</p>}
            {skipped.length > 0 && <details className="mt-3"><summary className="font-medium">{t(skipped.length === 1 ? "One row left out" : "{n} rows left out", { n: skipped.length })}</summary><ul className="mt-2 space-y-1">{skipped.slice(0, 30).map((s, n) => <li key={n}><bdi>{s.who}</bdi>: {t(s.why)}</li>)}</ul></details>}
            {r?.ok ? <div className="mt-4"><Alert kind="ok">{r.ok}</Alert></div> : (
              <div className="mt-4 space-y-3">
                {kind === "jobs" && vat && <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-5 w-5" checked={withVat} onChange={(e) => setWithVat(e.target.checked)} /><span>{t("The contract values include VAT. Money received is always read with VAT.")}</span></label>}
                {r?.error && <Alert kind="error">{t(r.error)}</Alert>}
                {items.length > MOST_ROWS ? <Alert kind="error">{t("Bring in up to {n} rows at a time. Split this sheet.", { n: MOST_ROWS })}</Alert> : items.length > 0 && <Button type="button" disabled={busy} onClick={() => add(f)}>{t(items.length === 1 ? "Add this row" : "Add {n} rows", { n: items.length })}</Button>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

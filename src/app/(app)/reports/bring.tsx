"use client";

import { useState, useTransition } from "react";
import { bringIn } from "@/app/actions/bring";
import { sheetsOf } from "@/components/read-sheets";
import { Alert, Button, Field, Input } from "@/components/ui";
import { NO_SIGNAL, lostSignal } from "@/components/use-saving";
import { BRINGS, MOST_ROWS, kindOfSheet, readBring, type BringKind, type Brought } from "@/lib/bring";
import { dayText, money, plural } from "@/lib/procurement";
import { STAGE_LABEL } from "@/lib/leads";
import { SheetError } from "@/lib/xlsx";

type Found = { sheet: string; got: Brought };
type Line = { who: string; what: string };
const lines = (b: Brought): Line[] =>
  b.kind === "jobs" ? b.items.map((j) => ({ who: j.title === j.name ? j.name : `${j.name}, ${j.title}`, what: [money(j.valueFils), j.receivedFils ? `${money(j.receivedFils)} received` : "nothing received yet", j.progress == null ? null : `${j.progress}% done`, j.finish && `finish ${dayText(j.finish)}`].filter(Boolean).join(", ") }))
  : b.kind === "suppliers" ? b.items.map((s) => ({ who: s.name, what: [s.contactName, s.phone, s.email].filter(Boolean).join(", ") || "No contact" }))
  : b.items.map((e) => ({ who: e.title ? `${e.name}, ${e.title}` : e.name, what: [STAGE_LABEL[e.stage], e.phone, e.budgetAed && money(e.budgetAed * 100)].filter(Boolean).join(", ") }));

/** Reads the firm's own workbook here in the browser. Only the rows shown are sent. */
export function Bring({ kinds, vat }: { kinds: BringKind[]; vat: boolean }) {
  const [found, setFound] = useState<Found[]>([]), [error, setError] = useState<string | null>(null), [said, setSaid] = useState<Record<string, { ok?: string; error?: string }>>({}), [withVat, setWithVat] = useState(false);
  const [busy, start] = useTransition();
  const read = (file: File | undefined) => {
    setFound([]); setError(null); setSaid({});
    if (!file) return;
    start(async () => {
      try {
        if (file.size > 20_000_000) throw new SheetError("This file is too large. Save the list on its own and choose that file.");
        const all = (await sheetsOf(file)).flatMap((s): Found[] => { const k = kindOfSheet(s.rows); const got = k && kinds.includes(k) ? readBring(s.rows, k) : null; return got && got.items.length + got.skipped.length ? [{ sheet: s.name, got }] : []; });
        if (!all.length) throw new SheetError(`We found no list of ${kinds.map((k) => BRINGS[k].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " or $1")} here. One row has to hold the headings.`);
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
      <Field label="Your Excel file" hint="The file stays on this device. You see what we found before anything is added."><Input type="file" accept=".xlsx,.xlsm,.xls,.csv,.txt" onChange={(e) => read(e.target.files?.[0])} /></Field>
      {error && <Alert kind="error">{error}</Alert>}
      {found.map((f) => {
        const { items, skipped, kind } = f.got, r = said[f.sheet];
        return (
          <section key={f.sheet} aria-label={f.sheet} className="rounded-2xl bg-neutral-50 p-4 text-sm">
            <h3 className="text-base font-semibold">{BRINGS[kind]}</h3>
            <p className="text-neutral-700">{plural(items.length, "row")} in &quot;{f.sheet}&quot;</p>
            <ul className="mt-3 divide-y divide-neutral-200">{lines(f.got).slice(0, 4).map((l, n) => <li key={n} className="py-2"><span className="block break-words font-medium">{l.who}</span><span className="block break-words text-neutral-700">{l.what}</span></li>)}</ul>
            {items.length > 4 && <p className="text-neutral-700">and {items.length - 4} more</p>}
            {skipped.length > 0 && <details className="mt-3"><summary className="font-medium">{plural(skipped.length, "row")} left out</summary><ul className="mt-2 space-y-1">{skipped.slice(0, 30).map((s, n) => <li key={n}>{s.who}: {s.why}</li>)}</ul></details>}
            {r?.ok ? <div className="mt-4"><Alert kind="ok">{r.ok}</Alert></div> : (
              <div className="mt-4 space-y-3">
                {kind === "jobs" && vat && <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-5 w-5" checked={withVat} onChange={(e) => setWithVat(e.target.checked)} /><span>The contract values include VAT. Money received is always read with VAT.</span></label>}
                {r?.error && <Alert kind="error">{r.error}</Alert>}
                {items.length > MOST_ROWS ? <Alert kind="error">{`Bring in up to ${MOST_ROWS} rows at a time. Split this sheet.`}</Alert> : items.length > 0 && <Button type="button" disabled={busy} onClick={() => add(f)}>Add {plural(items.length, "row")}</Button>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

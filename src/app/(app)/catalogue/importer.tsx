"use client";

import { useState } from "react";
import { importProducts } from "@/app/actions/studio";
import { PRODUCT_COLUMNS, isProductHead } from "@/lib/catalogue";
import { amountIn, bothPrices, itemsToCsv, ratesIn, type Meaning, type SheetItem } from "@/lib/price-sheet";
import { money, parseDelimited, toCsv } from "@/lib/procurement";
import { SheetError, readXlsx, type Sheet } from "@/lib/xlsx";
import { useTongue, useSay } from "@/components/say";
import { Alert, Button, Field, Input } from "@/components/ui";

const BATCH = 1_500;

/** Reads a file a piece at a time, cutting only between rows and never inside a quoted cell. */
async function* batches(file: Blob) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let head = "";
  let rows: string[] = [];
  let row = "";
  let quoted = false;
  let bytes = 0;
  const take = (line: string) => {
    if (!line.trim()) return;
    if (head) rows.push(line);
    else head = line;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    let from = 0;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '"') quoted = !quoted;
      else if (value[i] === "\n" && !quoted) {
        row += value.slice(from, i + 1);
        bytes += row.length;
        take(row);
        row = "";
        from = i + 1;
        if (rows.length === BATCH) {
          yield { text: head + rows.join(""), bytes, rows: rows.length };
          rows = [];
        }
      }
    }
    row += value.slice(from);
  }
  take(row);
  if (rows.length) yield { text: `${head}\n${rows.join("")}`, bytes: file.size, rows: rows.length };
}

type Found = { sheet: string; items: SheetItem[]; noRate: number };
/** Rates found in an old quotation or a loose price list. Null when it is a full product list, or a file too large to look at first. */
async function look(file: File): Promise<{ found: Found[] } | { list: Blob }> {
  const excel = /\.xls[xmb]?$/i.test(file.name);
  if (!excel && file.size > 5_000_000) return { list: file };
  const text = excel ? "" : await file.text();
  const sheets: Sheet[] = excel ? await readXlsx(await file.arrayBuffer()) : [{ name: file.name, rows: parseDelimited(text) }];
  const full = sheets.flatMap(({ rows }) => { const at = rows.slice(0, 50).findIndex(isProductHead); return at < 0 ? [] : [{ rows: rows.slice(at) }]; })[0];
  if (full) return { list: excel ? new Blob([toCsv(full.rows.filter((r) => r.some(Boolean)))]) : file };
  const found = sheets.flatMap((s) => { const r = ratesIn(s.rows); return r?.items.length ? [{ sheet: s.name, items: r.items, noRate: r.noRate.length }] : []; });
  if (!found.length) {
    if (excel) throw new SheetError("We found no rates here. One row has to hold the headings, such as Description, Unit and Unit price.");
    return { list: file };
  }
  return { found };
}

function Preview({ found, busy, onGo, onStop }: { found: Found[]; busy: boolean; onGo: (items: SheetItem[], m: Meaning) => void; onStop: () => void }) {
  const { t, unit } = useTongue();
  const [use, setUse] = useState(() => found.map((f) => f.sheet));
  const [is, setIs] = useState<Meaning["is"]>("sell");
  const [pct, setPct] = useState("");
  const items = found.filter((f) => use.includes(f.sheet)).flatMap((f) => f.items);
  const noRate = found.filter((f) => use.includes(f.sheet)).reduce((n, f) => n + f.noRate, 0);
  const margin = amountIn(pct);
  const bad = !!pct.trim() && (margin == null || margin > 90);
  const m: Meaning = { is, marginPct: bad ? null : margin };
  const both = items.every((x) => x.cost != null && x.price != null);
  return (
    <div className="space-y-5 rounded-2xl border border-neutral-200 p-5">
      <div>
        <h3 className="text-base font-semibold">{t(items.length === 1 ? "We found one rate" : "We found {n} rates", { n: items.length })}</h3>
        <p className="mt-1 text-neutral-600">{t("Nothing has been saved yet.")}{noRate > 0 && ` ${t(noRate === 1 ? "One row without a price is left out." : "{n} rows without a price are left out.", { n: noRate })}`}</p>
      </div>
      {found.length > 1 && <fieldset><legend className="font-medium">{t("Sheets to use")}</legend><div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{found.map((f) => <label key={f.sheet} className="flex items-center gap-2"><input type="checkbox" checked={use.includes(f.sheet)} onChange={() => setUse(use.includes(f.sheet) ? use.filter((u) => u !== f.sheet) : [...use, f.sheet])} /> <bdi>{f.sheet}</bdi> ({f.items.length})</label>)}</div></fieldset>}
      {!both && (
        <div className="grid gap-5 sm:grid-cols-2">
          <fieldset><legend className="font-medium">{t("These prices are")}</legend><div className="mt-2 space-y-2">
            <label className="flex items-center gap-2"><input type="radio" name="is" checked={is === "sell"} onChange={() => setIs("sell")} /> {t("what I charge clients")}</label>
            <label className="flex items-center gap-2"><input type="radio" name="is" checked={is === "buy"} onChange={() => setIs("buy")} /> {t("what I pay")}</label>
          </div></fieldset>
          <Field label={t("Your usual margin (% of the price)")} hint={t(bad ? "Write a number up to 90." : "The other amount is worked out with it. Left empty, cost and price stay equal and every margin shows as zero.")}><Input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} aria-invalid={bad || undefined} /></Field>
        </div>
      )}
      <div className="max-h-96 overflow-auto rounded-xl border border-neutral-200" tabIndex={0} role="region" aria-label={t("Rates found")}>
        <table className="w-full min-w-[36rem] text-start">
          <thead className="sticky top-0 bg-white"><tr className="border-b border-neutral-200 text-xs text-neutral-600"><th className="px-4 py-2.5 text-start font-medium">{t("Item")}</th><th className="px-4 py-2.5 text-start font-medium">{t("Section")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Cost")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Price")}</th><th className="px-4 py-2.5 text-start font-medium">{t("Unit")}</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">{items.slice(0, 300).map((x, n) => { const p = bothPrices(x, m); return <tr key={n}><td className="px-4 py-2.5 font-medium"><bdi>{x.name}</bdi></td><td className="px-4 py-2.5 text-neutral-600"><bdi>{x.section}</bdi></td><td className="whitespace-nowrap px-4 py-2.5 text-end tabular-nums">{money(Math.round(p.cost * 100))}</td><td className="whitespace-nowrap px-4 py-2.5 text-end tabular-nums">{money(Math.round(p.price * 100))}</td><td className="px-4 py-2.5">{unit(x.unit)}</td></tr>; })}</tbody>
        </table>
      </div>
      {items.length > 300 && <p className="text-neutral-600">{t("Showing the first 300.")}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || bad || !items.length} onClick={() => onGo(items, m)}>{t(items.length === 1 ? "Add this rate to my catalogue" : "Add {n} rates to my catalogue", { n: items.length })}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onStop}>{t("Not this file")}</Button>
      </div>
    </div>
  );
}

export function Importer() {
  const t = useSay();
  const [found, setFound] = useState<Found[] | null>(null);
  const [state, setState] = useState<{ busy: boolean; done: number; pct: number; errors: string[]; failed?: string } | null>(null);
  async function open(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setFound(null);
    setState({ busy: true, done: 0, pct: 0, errors: [] });
    try {
      const r = await look(file);
      if ("list" in r) return await run(r.list);
      setState(null);
      setFound(r.found);
    } catch (e) {
      setState({ busy: false, done: 0, pct: 0, errors: [], failed: e instanceof SheetError ? e.message : "We couldn't read this file. Save it again in Excel, or as CSV." });
    } finally {
      // The same file can be chosen again after it was corrected.
      input.value = "";
    }
  }
  async function run(file: Blob) {
    let done = 0;
    let read = 0;
    const errors: string[] = [];
    setState({ busy: true, done, pct: 0, errors });
    try {
      for await (const b of batches(file)) {
        const r = await importProducts(b.text);
        if ("error" in r) return setState({ busy: false, done, pct: 0, errors, failed: r.error });
        done += r.added;
        errors.push(...r.errors.map((e) => t("Row {n}: {why}", { n: e.row + read + 1, why: e.why })));
        read += b.rows;
        setState({ busy: true, done, pct: Math.min(100, Math.round((b.bytes / file.size) * 100)), errors: errors.slice(0, 20) });
      }
      setState({ busy: false, done, pct: 100, errors: errors.slice(0, 20) });
    } catch {
      setState({ busy: false, done, pct: 0, errors, failed: "The connection dropped. Choose the file again: products already in are updated, not doubled." });
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <p className="text-neutral-600">{t("Choose an Excel or CSV file: a price list, an export from Odoo, or an old quotation with your rates in it. Letterheads, sections and long descriptions are fine. You see what was found before anything is saved.")}</p>
      <details className="text-neutral-600"><summary className="font-medium text-neutral-900">{t("Columns a full product list can have")}</summary><p className="mt-2"><bdi dir="ltr">{PRODUCT_COLUMNS.join(", ")}.</bdi> {t("In any order, with any number of rows. Only the name and a cost or price are needed. Such a list is added at once, and a code that already exists is updated.")}</p></details>
      <Field label={t("Price list (Excel or CSV)")}>
        <input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={state?.busy} onChange={(e) => void open(e.target)} className="block w-full text-sm" />
      </Field>
      {found && <Preview key={found.map((f) => f.sheet + f.items.length).join()} found={found} busy={!!state?.busy} onStop={() => setFound(null)} onGo={(items, m) => { setFound(null); void run(new Blob([itemsToCsv(items, m)])); }} />}
      {state?.busy && (
        <div role="status">
          <div className="h-2 rounded-full bg-neutral-200"><div className="h-2 rounded-full bg-neutral-900 transition-[width]" style={{ width: `${state.pct}%` }} /></div>
          <p className="mt-2 tabular-nums">{t("{n} products in. Keep this page open.", { n: state.done.toLocaleString("en-US") })}</p>
        </div>
      )}
      {state && !state.busy && !state.failed && <Alert kind="ok">{t(state.done === 1 ? "One product added or updated." : "{n} products added or updated.", { n: state.done.toLocaleString("en-US") })}</Alert>}
      {state?.failed && <Alert kind="error">{t(state.failed)}</Alert>}
      {!!state?.errors.length && (
        <div>
          <p className="font-medium">{t("These rows were skipped:")}</p>
          <ul className="mt-1 list-disc ps-5 text-neutral-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {state && !state.busy && <Button type="button" variant="secondary" onClick={() => window.location.reload()}>{t("Show the catalogue")}</Button>}
    </div>
  );
}

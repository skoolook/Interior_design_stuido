"use client";

import { useState } from "react";
import { importProducts } from "@/app/actions/studio";
import { PRODUCT_COLUMNS } from "@/lib/catalogue";
import { Alert, Button, Field } from "@/components/ui";

const BATCH = 1_500;

/** Reads a file a piece at a time, cutting only between rows and never inside a quoted cell. */
async function* batches(file: File) {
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

export function Importer() {
  const [state, setState] = useState<{ busy: boolean; done: number; pct: number; errors: string[]; failed?: string } | null>(null);
  async function run(file: File) {
    let done = 0;
    let read = 0;
    const errors: string[] = [];
    setState({ busy: true, done, pct: 0, errors });
    try {
      for await (const b of batches(file)) {
        const r = await importProducts(b.text);
        if ("error" in r) return setState({ busy: false, done, pct: 0, errors, failed: r.error });
        done += r.added;
        errors.push(...r.errors.map((e) => e.replace(/^Row (\d+)/, (_, n) => `Row ${Number(n) + read + 1}`)));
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
      <p className="text-neutral-600">
        Choose a CSV file with a heading row. Exports from Odoo work as they are. The columns can be in any order: {PRODUCT_COLUMNS.join(", ")}. Only the name and a cost or price are
        needed, and there is no limit on the number of rows. A code that already exists is updated.
      </p>
      <Field label="Price list (CSV)">
        <input type="file" accept=".csv,.tsv,.txt,text/csv" disabled={state?.busy} onChange={(e) => e.target.files?.[0] && void run(e.target.files[0])} className="block w-full text-sm" />
      </Field>
      {state?.busy && (
        <div role="status">
          <div className="h-2 rounded-full bg-neutral-200"><div className="h-2 rounded-full bg-neutral-900 transition-[width]" style={{ width: `${state.pct}%` }} /></div>
          <p className="mt-2 tabular-nums">{state.done.toLocaleString("en-US")} products in. Keep this page open.</p>
        </div>
      )}
      {state && !state.busy && !state.failed && <Alert kind="ok">{state.done.toLocaleString("en-US")} products added or updated.</Alert>}
      {state?.failed && <Alert kind="error">{state.failed}</Alert>}
      {!!state?.errors.length && (
        <div>
          <p className="font-medium">These rows were skipped:</p>
          <ul className="mt-1 list-disc pl-5 text-neutral-700">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {state && !state.busy && <Button type="button" variant="secondary" onClick={() => window.location.reload()}>Show the catalogue</Button>}
    </div>
  );
}

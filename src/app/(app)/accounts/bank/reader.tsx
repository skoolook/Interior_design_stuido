"use client";

import { useState, useTransition } from "react";
import { addStatement } from "@/app/actions/bank";
import type { FormState } from "@/app/actions/auth";
import { Alert, Button, Field, Input } from "@/components/ui";
import { lostSignal, NO_SIGNAL } from "@/components/use-saving";
import { MOST_LINES, readStatement, rowsOf, type Statement } from "@/lib/bank";
import { dayText, money, plural } from "@/lib/procurement";
import { SheetError, readXlsx } from "@/lib/xlsx";

/** Goes by what is in the file. Banks often name a web page or plain text ".xls". */
async function sheetsOf(file: File): Promise<{ rows: string[][] }[]> {
  const buf = await file.arrayBuffer(), [a, b] = new Uint8Array(buf);
  if (a === 0x50 && b === 0x4b) return readXlsx(buf);
  if (a === 0xd0 && b === 0xcf) throw new SheetError("This is an old Excel file. Open it in Excel, save it as .xlsx, and choose it again.");
  if (a === 0x25 && b === 0x50) throw new SheetError("This is a PDF. Download the statement from your bank as Excel or CSV instead.");
  const text = new TextDecoder(a === 0xff && b === 0xfe ? "utf-16le" : a === 0xfe && b === 0xff ? "utf-16be" : "utf-8").decode(buf);
  if (!/<table/i.test(text.slice(0, 200_000))) return [{ rows: rowsOf(text) }];
  // Parsed only: nothing in it runs or loads.
  const page = new DOMParser().parseFromString(text, "text/html");
  return [...page.querySelectorAll("table")].map((t) => ({ rows: [...t.rows].map((r) => [...r.cells].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())) }));
}
/** The file is read here in the browser. Only the day, the words and the amount of each line are sent. */
export function StatementReader() {
  const [got, setGot] = useState<Statement | null>(null), [state, setState] = useState<FormState>(), [round, setRound] = useState(0);
  const [busy, start] = useTransition();
  const read = (file: File | undefined) => {
    setGot(null); setState(undefined);
    if (!file) return;
    start(async () => {
      try {
        if (file.size > 20_000_000) throw new SheetError("This file is too large. Download a shorter period.");
        const sheets = await sheetsOf(file);
        const found = sheets.map((s) => readStatement(s.rows)).find((s) => s?.lines.length);
        if (!found) throw new SheetError("We found no payments here. One row has to hold the headings, such as Date, Description, Debit and Credit.");
        if (found.lines.length > MOST_LINES) throw new SheetError(`This has ${found.lines.length} lines. Download a shorter period, up to ${MOST_LINES} lines.`);
        setGot(found);
      } catch (e) {
        setState({ error: e instanceof SheetError ? e.message : "This file can't be read. Download it from your bank again as Excel or CSV." });
      }
    });
  };
  const send = () => start(async () => {
    try {
      const r = await addStatement(got!.lines);
      setState(r);
      if (!r?.error) { setGot(null); setRound((n) => n + 1); }
    } catch (e) { if (!lostSignal(e)) throw e; setState({ error: NO_SIGNAL }); }
  });
  const days = got?.lines.map((l) => l.day).sort();
  const sum = (sign: number) => got!.lines.reduce((n, l) => n + (l.fils * sign > 0 ? Math.abs(l.fils) : 0), 0);
  return (
    <div className="space-y-4">
      <Field label="Bank statement" hint="Excel or CSV, as you download it from your bank. The file stays on this device. Fitwise keeps the day, the words and the amount of each line."><Input key={round} type="file" accept=".csv,.txt,.xls,.xlsx,.xlsm" onChange={(e) => read(e.target.files?.[0])} /></Field>
      {got && days && (
        <div className="rounded-2xl bg-neutral-50 p-4 text-sm">
          <p className="font-medium">{plural(got.lines.length, "line")}, {dayText(days[0])} to {dayText(days.at(-1)!)}</p>
          <p className="mt-1 text-neutral-700">Money in {money(sum(1))}. Money out {money(sum(-1))}.</p>
          {got.unread > 0 && <p className="mt-1 text-amber-900">{plural(got.unread, "row")} couldn&apos;t be read and will be left out.</p>}
          <ul className="mt-3 divide-y divide-neutral-200">{got.lines.slice(0, 3).map((l, i) => <li key={i} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{dayText(l.day)}, {l.text}</span><span className="shrink-0 tabular-nums">{money(l.fils)}</span></li>)}</ul>
          <p className="mb-3 mt-2 text-neutral-600">Do the days and amounts look right?</p>
          <Button type="button" disabled={busy} onClick={send}>Add {plural(got.lines.length, "line")}</Button>
        </div>
      )}
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
    </div>
  );
}

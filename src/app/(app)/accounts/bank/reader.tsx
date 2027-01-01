"use client";

import { useState, useTransition } from "react";
import { addStatement } from "@/app/actions/bank";
import type { FormState } from "@/app/actions/auth";
import { Alert, Button, Field, Input } from "@/components/ui";
import { sheetsOf } from "@/components/read-sheets";
import { useTongue } from "@/components/say";
import { lostSignal, NO_SIGNAL } from "@/components/use-saving";
import { MOST_LINES, readStatement, type Statement } from "@/lib/bank";
import { money } from "@/lib/procurement";
import { SheetError } from "@/lib/xlsx";

/** The file is read here in the browser. Only the day, the words and the amount of each line are sent. */
export function StatementReader() {
  const { t, day } = useTongue();
  const lines = (n: number) => (n === 1 ? t("1 line") : t("{n} lines", { n }));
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
        if (found.lines.length > MOST_LINES) throw new SheetError(t("This has {n} lines. Download a shorter period, up to {most} lines.", { n: found.lines.length, most: MOST_LINES }));
        setGot(found);
      } catch (e) {
        setState({ error: t(e instanceof SheetError ? e.message : "This file can't be read. Download it from your bank again as Excel or CSV.") });
      }
    });
  };
  const send = () => start(async () => {
    try {
      const r = await addStatement(got!.lines);
      setState(r);
      if (!r?.error) { setGot(null); setRound((n) => n + 1); }
    } catch (e) { if (!lostSignal(e)) throw e; setState({ error: t(NO_SIGNAL) }); }
  });
  const days = got?.lines.map((l) => l.day).sort();
  const sum = (sign: number) => got!.lines.reduce((n, l) => n + (l.fils * sign > 0 ? Math.abs(l.fils) : 0), 0);
  return (
    <div className="space-y-4">
      <Field label={t("Bank statement")} hint={t("Excel or CSV, as you download it from your bank. The file stays on this device. Fitwise keeps the day, the words and the amount of each line.")}><Input key={round} type="file" accept=".csv,.txt,.xls,.xlsx,.xlsm" onChange={(e) => read(e.target.files?.[0])} /></Field>
      {got && days && (
        <div className="rounded-2xl bg-neutral-50 p-4 text-sm">
          <p className="font-medium">{lines(got.lines.length)}{t(", ")}{t("{from} to {to}", { from: day(days[0]), to: day(days.at(-1)!) })}</p>
          <p className="mt-1 text-neutral-700">{t("Money in {in}. Money out {out}.", { in: money(sum(1)), out: money(sum(-1)) })}</p>
          {got.unread > 0 && <p className="mt-1 text-amber-900">{got.unread === 1 ? t("1 row couldn't be read and will be left out.") : t("{n} rows couldn't be read and will be left out.", { n: got.unread })}</p>}
          <ul className="mt-3 divide-y divide-neutral-200">{got.lines.slice(0, 3).map((l, i) => <li key={i} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{day(l.day)}{t(", ")}<bdi>{l.text}</bdi></span><span className="shrink-0 tabular-nums"><bdi dir="ltr">{money(l.fils)}</bdi></span></li>)}</ul>
          <p className="mb-3 mt-2 text-neutral-600">{t("Do the days and amounts look right?")}</p>
          <Button type="button" disabled={busy} onClick={send}>{t("Add {what}", { what: lines(got.lines.length) })}</Button>
        </div>
      )}
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
    </div>
  );
}

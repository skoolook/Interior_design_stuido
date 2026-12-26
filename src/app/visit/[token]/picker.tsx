"use client";

import { useState } from "react";
import { bookVisit } from "@/app/actions/sales";
import { ActionForm } from "@/components/action-form";
import { Card, cx } from "@/components/ui";

const dayName = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const chip = (on: boolean) => cx("press cursor-pointer rounded-2xl border text-center font-medium has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2", on ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100");

export function SlotPicker({ token, days, label }: { token: string; days: { day: string; slots: { at: string; label: string }[] }[]; label: string }) {
  const [chosen, setDay] = useState(days[0].day);
  const [at, setAt] = useState("");
  // A day that filled up in the meantime is no longer in the list.
  const open = days.find((d) => d.day === chosen) ?? days[0];
  return (
    <Card>
      <ActionForm action={bookVisit} hidden={{ token }} buttons={[{ label }]} className="space-y-6">
        <div role="group" aria-label="Day" className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {days.map((d) => (
            <button key={d.day} type="button" aria-pressed={d.day === open.day} onClick={() => { setDay(d.day); setAt(""); }} className={cx(chip(d.day === open.day), "py-2.5 text-sm")}>
              <span className="block">{dayName(d.day, { weekday: "short" })}</span><span className="block text-lg tabular-nums">{dayName(d.day, { day: "numeric" })}</span><span className="block text-xs">{dayName(d.day, { month: "short" })}</span>
            </button>
          ))}
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{dayName(open.day, { weekday: "long", day: "numeric", month: "long" })}, UAE time</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {open.slots.map((s) => <label key={s.at} className={cx(chip(at === s.at), "py-3 text-sm tabular-nums")}><input type="radio" name="at" value={s.at} checked={at === s.at} onChange={() => setAt(s.at)} className="sr-only" />{s.label}</label>)}
          </div>
        </fieldset>
      </ActionForm>
    </Card>
  );
}

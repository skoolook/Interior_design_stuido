"use client";

import { useSay } from "@/components/say";

/** A number with a button on each side, easy to press on a phone. */
export function Stepper({ label, about, value, min, max, step = 1, onChange }: { label: string; /** What it belongs to, when a page has several with one label. */ about?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const t = useSay();
  const said = about ? `${label.toLowerCase()}, ${about}` : label.toLowerCase();
  const button = "press grid h-10 w-10 place-items-center rounded-full bg-neutral-200 text-lg hover:bg-neutral-300 disabled:opacity-35";
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label={t("Fewer: {a}", { a: said })} className={button}>−</button>
        <span aria-live="polite" aria-label={`${value}, ${said}`} className="w-9 text-center font-semibold tabular-nums">{value}</span>
        <button type="button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label={t("More: {a}", { a: said })} className={button}>+</button>
      </span>
    </div>
  );
}

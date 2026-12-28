import { z } from "zod";
import { western } from "./digits";
import { isDay, roundQty } from "./procurement";
import type { QuoteInput } from "./procurement-service";

/** Shared parsing for form fields. Blank optional fields become null. */

const blankable = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => (v ?? "").trim());

export const formText = blankable
  .refine((v) => v.length <= 5000, "That text is too long")
  .transform((v) => v || null);

export const formDay = (label: string) =>
  blankable.refine((v) => !v || isDay(v), `Enter a valid ${label}`).transform((v) => v || null);

const toNumber = (v: string) => Number(western(v).replace(/,/g, ""));

/** An amount in dirhams, returned in fils. */
export const formAmount = (label: string) =>
  blankable
    .refine((v) => {
      const n = toNumber(v);
      return n >= 0 && n <= 1e9;
    }, `${label} must be an amount in AED`)
    .transform((v) => (v ? Math.round(toNumber(v) * 100) : null));

export const formInt = (label: string, min: number, max: number) =>
  blankable
    .refine((v) => !v || (Number.isInteger(toNumber(v)) && toNumber(v) >= min && toNumber(v) <= max), {
      message: `${label} must be a whole number from ${min} to ${max}`,
    })
    .transform((v) => (v ? toNumber(v) : null));

export const formQty = (label: string) =>
  blankable
    .refine((v) => {
      const n = toNumber(v);
      return v !== "" && n >= 0 && n <= 1e9;
    }, `${label} must be a number`)
    .transform((v) => roundQty(toNumber(v)));

/** Fields named "prefix:key", as { key: value }. */
export function numberedFields(fd: FormData, prefix: string) {
  const out: Record<string, string> = {};
  for (const [k, v] of fd) if (k.startsWith(`${prefix}:`) && typeof v === "string") out[k.slice(prefix.length + 1)] = v;
  return out;
}

export function readQuote(fd: FormData): QuoteInput {
  const rates: Record<string, number> = {};
  for (const [itemId, v] of Object.entries(numberedFields(fd, "rate"))) {
    const rate = formAmount("Rate").parse(v);
    if (rate) rates[itemId] = rate;
  }
  const lineNotes: Record<string, string> = {};
  for (const [itemId, v] of Object.entries(numberedFields(fd, "lineNote"))) lineNotes[itemId] = formText.parse(v) ?? "";
  return {
    rates,
    lineNotes,
    deliveryFils: formAmount("Delivery").parse(fd.get("deliveryFils")) ?? 0,
    leadTimeDays: formInt("Lead time", 0, 730).parse(fd.get("leadTimeDays")),
    validUntil: formDay("validity date").parse(fd.get("validUntil")),
    paymentTerms: formText.parse(fd.get("paymentTerms")),
    note: formText.parse(fd.get("note")),
  };
}

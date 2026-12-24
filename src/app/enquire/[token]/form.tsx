"use client";

import { useState } from "react";
import { sendEnquiry } from "@/app/actions/sales";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";
import type { ProjectType } from "@/db/schema";
import { LEVELS, LEVEL_LABEL } from "@/lib/levels";
import { PROJECT_TYPE_LABEL, SCOPE_LABEL, aed } from "@/lib/leads";
import type { Question } from "@/lib/funnel";
import type { Segment } from "@/lib/segments";
import { FIT_OUT } from "@/lib/uae";

const LIKE: Partial<Record<ProjectType, Segment>> = { villa: "family_home", apartment: "apartment", office: "small_office", retail: "shop", f_and_b: "restaurant" };
const whole = (s: string) => Number(s.replace(/[,\s]/g, "")) || 0;
const round = (n: number) => { const step = 10 ** Math.max(0, String(Math.round(n)).length - 2); return Math.round(n / step) * step; };

export type For = { segment: Segment; type: ProjectType; questions: Question[] };

/** With `known`, the page is for one kind of customer: the space is clear, and their own questions are asked. */
export function EnquiryForm({ token, studio, known, friend }: { token: string; studio: string; known?: For; friend?: string }) {
  const [type, setType] = useState<ProjectType | null>(known?.type ?? null);
  const [size, setSize] = useState("");
  const [scope, setScope] = useState("full_fit_out");
  const usual = type && scope === "full_fit_out" ? FIT_OUT[known?.segment ?? LIKE[type] ?? "hotel"] : null;
  const area = whole(size);
  return (
    <ActionForm action={sendEnquiry} hidden={{ token, friend: friend ?? "" }} buttons={[{ label: "Send" }]} className="space-y-6">
      {known ? <input type="hidden" name="projectType" value={known.type} /> : <fieldset>
        <legend className="mb-2 text-sm font-medium">What kind of space is it?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PROJECT_TYPE_LABEL) as ProjectType[]).map((t) => (
            <label key={t} className={cx("press cursor-pointer rounded-full border px-4 py-2.5 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2", t === type ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>
              <input type="radio" name="projectType" value={t} checked={t === type} onChange={() => setType(t)} className="sr-only" />{t === "hospitality" ? "Hotel" : PROJECT_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
      </fieldset>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What do you need?"><Select name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>{Object.entries(SCOPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Size in square feet"><Input name="areaSqft" inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value)} placeholder="A guess is fine" /></Field>
      </div>
      {usual && area >= 100 && (
        <div aria-live="polite" className="rounded-2xl bg-neutral-100 p-5 text-sm">
          <p className="font-medium">What this usually costs in the UAE</p>
          <dl className="mt-3 space-y-2">{LEVELS.map((l) => <div key={l} className="flex justify-between gap-3"><dt className="shrink-0 text-neutral-600">{LEVEL_LABEL[l]}</dt><dd className="text-right font-medium tabular-nums">{aed(round(usual[l][0] * area))} to {round(usual[l][1] * area).toLocaleString("en-US")}</dd></div>)}</dl>
          <p className="mt-3 text-neutral-600">From prices that contractors publish. Your own price comes after the visit.</p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Where is it?"><Input name="community" maxLength={200} placeholder="Community or area" /></Field>
        <Field label="Your budget in AED, if you have one"><Input name="budgetMaxAed" inputMode="numeric" /></Field>
      </div>
      {known?.questions.map((q) => (
        <fieldset key={q.key}>
          <legend className="mb-2 text-sm font-medium">{q.ask}</legend>
          <div className="flex flex-wrap gap-2">{q.options.map((o) => <label key={o} className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2"><input type="radio" name={`q-${q.key}`} value={o} className="sr-only" />{o}</label>)}</div>
        </fieldset>
      ))}
      <Field label="Anything we should know?"><Textarea name="notes" rows={3} maxLength={3000} placeholder="Opening date, style, what has to change" /></Field>
      <div className="grid gap-4 border-t border-neutral-200 pt-6 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Your name"><Input name="name" required maxLength={200} autoComplete="name" /></Field></div>
        <Field label="Phone or WhatsApp"><Input name="phone" type="tel" autoComplete="tel" maxLength={40} placeholder="050 123 4567" /></Field>
        <Field label="Email"><Input name="email" type="email" autoComplete="email" maxLength={200} /></Field>
      </div>
      <div aria-hidden className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <p className="text-sm text-neutral-600">{studio} uses these details to answer you.</p>
    </ActionForm>
  );
}

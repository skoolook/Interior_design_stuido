"use client";

import { useEffect, useRef, useState } from "react";
import { addActivity, changeStage } from "@/app/actions/leads";
import type { LeadStage } from "@/db/schema";
import { ACTIVITY_LABEL, LOST_REASONS, STAGES } from "@/lib/leads";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

const LOGGABLE = ["call", "whatsapp", "email", "meeting", "site_visit", "note"] as const;

export function ActivityForm({ leadId }: { leadId: string }) {
  const [state, action, pending, formAction] = useSaving(addActivity);
  const [type, setType] = useState<string>("call");
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.querySelector("textarea")?.form?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <div className="flex flex-wrap gap-1.5">
        {LOGGABLE.map((t) => (
          <label
            key={t}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${
              type === t ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-600"
            }`}
          >
            <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
            {ACTIVITY_LABEL[t]}
          </label>
        ))}
      </div>
      <Textarea
        name="body"
        rows={3}
        required
        placeholder={type === "note" ? "Add a note…" : `What happened on the ${ACTIVITY_LABEL[type as keyof typeof ACTIVITY_LABEL].toLowerCase()}?`}
      />
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Log activity"}
      </Button>
    </form>
  );
}

export function StageForm({ leadId, stage }: { leadId: string; stage: LeadStage }) {
  const [state, action, pending, formAction] = useSaving(changeStage);
  const [next, setNext] = useState<LeadStage>(stage);
  const [reason, setReason] = useState("");
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <Field label="Stage">
        <Select name="stage" value={next} onChange={(e) => setNext(e.target.value as LeadStage)}>
          {STAGES.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </Select>
      </Field>
      {next === "won" && stage !== "won" && (
        <Field label="Contract value (AED)">
          <Input name="wonValueAed" type="number" min={1} required />
        </Field>
      )}
      {next === "lost" && stage !== "lost" && (
        <>
          <Field label="Why was it lost?">
            <Select name="lostReason" value={reason} onChange={(e) => setReason(e.target.value)} required>
              <option value="" disabled>Choose a reason</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label={reason === "Chose a competitor" ? "Which competitor?" : "Competitor (if known)"}>
            <Input name="lostCompetitor" required={reason === "Chose a competitor"} />
          </Field>
          <Field label="Competitor's price (AED, if known)">
            <Input name="lostCompetitorPriceAed" type="number" min={1} />
          </Field>
        </>
      )}
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Button type="submit" variant="secondary" disabled={pending || next === stage}>
        {pending ? "Saving…" : "Update stage"}
      </Button>
    </form>
  );
}

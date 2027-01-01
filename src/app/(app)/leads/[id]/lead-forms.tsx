"use client";

import { useEffect, useRef, useState } from "react";
import { addActivity, changeStage } from "@/app/actions/leads";
import type { LeadStage } from "@/db/schema";
import { ACTIVITY_LABEL, LOST_REASONS, STAGES } from "@/lib/leads";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";

const LOGGABLE = ["call", "whatsapp", "email", "meeting", "site_visit", "note"] as const;

const ASKS: Record<(typeof LOGGABLE)[number], string> = { call: "What happened on the call?", whatsapp: "What happened on the WhatsApp?", email: "What happened on the email?", meeting: "What happened on the meeting?", site_visit: "What happened on the site visit?", note: "Add a note…" };

export function ActivityForm({ leadId }: { leadId: string }) {
  const say = useSay();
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
            {say(ACTIVITY_LABEL[t])}
          </label>
        ))}
      </div>
      <Textarea
        name="body"
        rows={3}
        required
        aria-label={say("What happened")}
        dir="auto"
        placeholder={say(ASKS[type as keyof typeof ASKS])}
      />
      {state?.error && <Alert kind="error">{say(state.error)}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? say("Saving…") : say("Log activity")}
      </Button>
    </form>
  );
}

export function StageForm({ leadId, stage }: { leadId: string; stage: LeadStage }) {
  const say = useSay();
  const [state, action, pending, formAction] = useSaving(changeStage);
  const [next, setNext] = useState<LeadStage>(stage);
  const [reason, setReason] = useState("");
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <Field label={say("Stage")}>
        <Select name="stage" value={next} onChange={(e) => setNext(e.target.value as LeadStage)}>
          {STAGES.map((s) => (
            <option key={s.id} value={s.id}>{say(s.label)}</option>
          ))}
        </Select>
      </Field>
      {next === "won" && stage !== "won" && (
        <Field label={say("Contract value (AED)")}>
          <Input name="wonValueAed" type="number" min={1} required />
        </Field>
      )}
      {next === "lost" && stage !== "lost" && (
        <>
          <Field label={say("Why was it lost?")}>
            <Select name="lostReason" value={reason} onChange={(e) => setReason(e.target.value)} required>
              <option value="" disabled>{say("Choose a reason")}</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>{say(r)}</option>
              ))}
            </Select>
          </Field>
          <Field label={reason === "Chose a competitor" ? say("Which competitor?") : say("Competitor (if known)")}>
            <Input name="lostCompetitor" required={reason === "Chose a competitor"} />
          </Field>
          <Field label={say("Competitor's price (AED, if known)")}>
            <Input name="lostCompetitorPriceAed" type="number" min={1} />
          </Field>
        </>
      )}
      {state?.error && <Alert kind="error">{say(state.error)}</Alert>}
      {state?.ok && <Alert kind="ok">{say(state.ok)}</Alert>}
      <Button type="submit" variant="secondary" disabled={pending || next === stage}>
        {pending ? say("Saving…") : say("Update stage")}
      </Button>
    </form>
  );
}

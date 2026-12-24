"use client";

import { useState } from "react";
import { createLead } from "@/app/actions/leads";
import { CHANNEL_LABEL, PROJECT_TYPE_LABEL, SCOPE_LABEL } from "@/lib/leads";
import { SEGMENTS, SEGMENT_KEYS } from "@/lib/segments";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { useSaving } from "./use-saving";

type Person = { id: string; name: string };

export function LeadForm({
  mode,
  members = [],
  partners = [],
  canAssignOthers = false,
  sells = false,
}: {
  mode: "staff" | "partner";
  members?: Person[];
  partners?: Person[];
  canAssignOthers?: boolean;
  /** Whether this person can own a lead. Someone who only sells keeps the leads they find. */
  sells?: boolean;
}) {
  const [state, action, pending, formAction] = useSaving(createLead);
  const [channel, setChannel] = useState("whatsapp");
  const staff = mode === "staff";

  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-semibold">Client</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Client name">
            <Input name="clientName" required />
          </Field>
          <Field label="Company (if commercial)">
            <Input name="company" />
          </Field>
          <Field label="Phone / WhatsApp" hint="Include the country code, e.g. +971 50 123 4567">
            <Input name="phone" type="tel" inputMode="tel" />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Project</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project type">
            <Select name="projectType" defaultValue="apartment">
              {Object.entries(PROJECT_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Kind of customer" hint="Leave it and we suggest one from the project and budget">
            <Select name="segment" defaultValue="">
              <option value="">Suggest one</option>
              {SEGMENT_KEYS.map((k) => <option key={k} value={k}>{SEGMENTS[k].label}</option>)}
            </Select>
          </Field>
          <Field label="Scope">
            <Select name="scope" defaultValue="full_fit_out">
              {Object.entries(SCOPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Community / area" hint="e.g. Dubai Hills, JLT, Business Bay">
            <Input name="community" />
          </Field>
          <Field label="Building / villa no.">
            <Input name="building" />
          </Field>
          <Field label="Size (sq ft)">
            <Input name="areaSqft" type="number" min={0} inputMode="numeric" />
          </Field>
          <Field label="Wanted in (weeks)" hint="How soon the client wants to move in or open">
            <Input name="timelineWeeks" type="number" min={0} inputMode="numeric" />
          </Field>
          <Field label="Budget from (AED)">
            <Input name="budgetMinAed" type="number" min={0} inputMode="numeric" />
          </Field>
          <Field label="Budget up to (AED)">
            <Input name="budgetMaxAed" type="number" min={0} inputMode="numeric" />
          </Field>
        </div>
        <Field label="Notes" hint={staff ? "What the client asked for, in their words." : "Anything the studio should know."}>
          <Textarea name="notes" rows={3} />
        </Field>
      </section>

      {staff && (
        <section className="space-y-4">
          <h2 className="font-semibold">Source and owner</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Where did this lead come from?">
              <Select name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
                {Object.entries(CHANNEL_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
            {partners.length > 0 && (
              <Field label="Referral partner" hint="Tag a partner so their commission is tracked.">
                <Select name="partnerUserId" defaultValue={channel === "referral" ? "" : ""}>
                  <option value="">None (self-generated)</option>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Assign to">
              <Select name="assignTo" defaultValue={sells && !canAssignOthers ? "me" : "auto"}>
                <option value="auto">Next salesperson (round robin)</option>
                {sells && <option value="me">Me</option>}
                {canAssignOthers &&
                  members.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
              </Select>
            </Field>
          </div>
        </section>
      )}
      {!staff && <input type="hidden" name="channel" value="referral" />}

      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : staff ? "Add lead" : "Send referral"}
      </Button>
    </form>
  );
}

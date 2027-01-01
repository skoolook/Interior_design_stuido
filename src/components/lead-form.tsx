"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { knownClient } from "@/app/actions/day";
import { createLead } from "@/app/actions/leads";
import { CHANNEL_LABEL, PROJECT_TYPE_LABEL, SCOPE_LABEL } from "@/lib/leads";
import { readLead, type ReadLead } from "@/lib/read-text";
import { SEGMENTS, SEGMENT_KEYS } from "@/lib/segments";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { useArabic, useSay } from "./say";
import { useSaving } from "./use-saving";

type Person = { id: string; name: string };
const FOUND: [keyof ReadLead, string][] = [["clientName", "name"], ["phone", "phone"], ["email", "email"], ["projectType", "kind of project"], ["scope", "scope"], ["community", "area"], ["areaSqft", "size"], ["budgetMaxAed", "budget"], ["timelineWeeks", "time"]];
const asText = (r: ReadLead) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])) as Record<string, string>;

export function LeadForm({
  mode,
  members = [],
  partners = [],
  canAssignOthers = false,
  sells = false,
  pasted = "",
}: {
  mode: "staff" | "partner";
  members?: Person[];
  partners?: Person[];
  canAssignOthers?: boolean;
  /** Whether this person can own a lead. Someone who only sells keeps the leads they find. */
  sells?: boolean;
  /** A message to fill the form from, when someone shared one into the app. */
  pasted?: string;
}) {
  const say = useSay(), arabic = useArabic(), comma = arabic ? "، " : ", ";
  const [state, action, pending, formAction] = useSaving(createLead);
  const [read, setRead] = useState<{ round: number; found: ReadLead; start: Record<string, string> }>(() => { const found = readLead(pasted); return { round: 0, found, start: asText(found) }; });
  const [channel, setChannel] = useState("whatsapp");
  const [known, setKnown] = useState<Awaited<ReturnType<typeof knownClient>>>([]);
  const form = useRef<HTMLFormElement>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  const start = read.start;
  const staff = mode === "staff";

  /** Fills the boxes from the message. What was typed stays where the message says nothing. */
  function fillIn() {
    const found = readLead(message.current?.value ?? "");
    const typed = Object.fromEntries([...new FormData(form.current!)].filter((x): x is [string, string] => typeof x[1] === "string"));
    setRead({ round: read.round + 1, found, start: { ...typed, ...asText(found) } });
    if (found.channel) setChannel(found.channel);
    void check(found.phone ?? typed.phone ?? "", found.email ?? typed.email ?? "");
  }
  async function check(phone: string, email: string) {
    if (!staff) return;
    // Only a help. Without an answer the form works as before.
    setKnown(phone.replace(/\D/g, "").length >= 7 || email.includes("@") ? await knownClient(phone, email).catch(() => []) : []);
  }
  const checkNow = () => { const fd = new FormData(form.current!); void check(String(fd.get("phone")), String(fd.get("email"))); };
  const seen = FOUND.filter(([k]) => read.found[k] != null).map(([, label]) => say(label));

  return (
    <form ref={form} action={formAction} onSubmit={keepValues(action)} className="space-y-8">
      {staff && (
        <section className="rounded-3xl bg-neutral-100 p-4 sm:p-5">
          <Field label={say("Did they write to you? Paste the message")} hint={say("WhatsApp, email or a note, in English or Arabic. It is read on this device.")}>
            <textarea ref={message} defaultValue={pasted} rows={3} maxLength={4000} dir="auto" placeholder={say("Hi, I'm Noor. We took a 2,400 sq ft villa in Dubai Hills, budget around 400k…")} className="block w-full rounded-2xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-500" />
          </Field>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={fillIn}>{say("Fill in the form")}</Button>
            <p role="status" className="text-sm text-neutral-600">
              {seen.length > 0 ? say("Found: {list}. Check it before you save.", { list: seen.join(comma) }) : read.round > 0 ? say("Nothing to fill in from that. Type it below.") : null}
            </p>
          </div>
        </section>
      )}
      <div key={read.round} className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-semibold">{say("Client")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={say("Client name")}>
            <Input name="clientName" required defaultValue={start.clientName} />
          </Field>
          <Field label={say("Company (if commercial)")}>
            <Input name="company" defaultValue={start.company} />
          </Field>
          <Field label={say("Phone / WhatsApp")} hint={say("Include the country code, e.g. +971 50 123 4567")}>
            <Input name="phone" type="tel" inputMode="tel" defaultValue={start.phone} onBlur={checkNow} />
          </Field>
          <Field label={say("Email")}>
            <Input name="email" type="email" defaultValue={start.email} onBlur={checkNow} />
          </Field>
        </div>
      </section>

      {known.length > 0 && (
        <div role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-medium">{say("You know this person already")}</p>
          <ul className="mt-1 space-y-1">
            {known.map((k, n) => <li key={n}>{k.href ? <Link href={k.href} className="font-medium underline underline-offset-2"><bdi>{k.title}</bdi></Link> : <bdi>{say(k.title)}</bdi>}{comma}{arabic ? say(k.stage) : k.stage.toLowerCase()}{k.by && say(", with {who}", { who: k.by })}</li>)}
          </ul>
        </div>
      )}

      <section className="space-y-4">
        <h2 className="font-semibold">{say("Project")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={say("Project type")}>
            <Select name="projectType" defaultValue={start.projectType ?? "apartment"}>
              {Object.entries(PROJECT_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{say(l)}</option>
              ))}
            </Select>
          </Field>
          <Field label={say("Kind of customer")} hint={say("Leave it and we suggest one from the project and budget")}>
            <Select name="segment" defaultValue={start.segment ?? ""}>
              <option value="">{say("Suggest one")}</option>
              {SEGMENT_KEYS.map((k) => <option key={k} value={k}>{say(SEGMENTS[k].label)}</option>)}
            </Select>
          </Field>
          <Field label={say("Scope")}>
            <Select name="scope" defaultValue={start.scope ?? "full_fit_out"}>
              {Object.entries(SCOPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{say(l)}</option>
              ))}
            </Select>
          </Field>
          <Field label={say("Community / area")} hint={say("e.g. Dubai Hills, JLT, Business Bay")}>
            <Input name="community" defaultValue={start.community} />
          </Field>
          <Field label={say("Building / villa no.")}>
            <Input name="building" defaultValue={start.building} />
          </Field>
          <Field label={say("Size (sq ft)")}>
            <Input name="areaSqft" type="number" min={0} inputMode="numeric" defaultValue={start.areaSqft} />
          </Field>
          <Field label={say("Wanted in (weeks)")} hint={say("How soon the client wants to move in or open")}>
            <Input name="timelineWeeks" type="number" min={0} inputMode="numeric" defaultValue={start.timelineWeeks} />
          </Field>
          <Field label={say("Budget from (AED)")}>
            <Input name="budgetMinAed" type="number" min={0} inputMode="numeric" defaultValue={start.budgetMinAed} />
          </Field>
          <Field label={say("Budget up to (AED)")}>
            <Input name="budgetMaxAed" type="number" min={0} inputMode="numeric" defaultValue={start.budgetMaxAed} />
          </Field>
        </div>
        <Field label={say("Notes")} hint={say(staff ? "What the client asked for, in their words." : "Anything the studio should know.")}>
          <Textarea name="notes" rows={3} defaultValue={start.notes} />
        </Field>
      </section>
      </div>

      {staff && (
        <section className="space-y-4">
          <h2 className="font-semibold">{say("Source and owner")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={say("Where did this lead come from?")}>
              <Select name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
                {Object.entries(CHANNEL_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>{say(l)}</option>
                ))}
              </Select>
            </Field>
            {partners.length > 0 && (
              <Field label={say("Referral partner")} hint={say("Tag a partner so their commission is tracked.")}>
                <Select name="partnerUserId" defaultValue={channel === "referral" ? "" : ""}>
                  <option value="">{say("None (self-generated)")}</option>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label={say("Assign to")}>
              <Select name="assignTo" defaultValue={sells && !canAssignOthers ? "me" : "auto"}>
                <option value="auto">{say("Next salesperson (round robin)")}</option>
                {sells && <option value="me">{say("Me")}</option>}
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

      {state?.error && <Alert kind="error">{say(state.error)}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? say("Saving…") : say(staff ? "Add lead" : "Send referral")}
      </Button>
    </form>
  );
}

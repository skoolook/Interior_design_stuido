"use client";

import { useState } from "react";
import { messageSent, moveReply, pasteReply, sayCalled, settleReply } from "@/app/actions/supply";
import { ActionForm } from "@/components/action-form";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";
import { Alert, Field, Input, Select, Textarea } from "@/components/ui";
import { waNumber } from "@/lib/uae";

const pill = "press inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium";

/** One message, ready to go. WhatsApp opens with the words in it, and the desk remembers that it was sent. */
export function SendCard({ id, phone, text, path }: { id: string; phone: string | null; text: string; path: string }) {
  const t = useSay();
  const [state, , pending, send] = useSaving(async () => messageSent(id));
  const [copied, setCopied] = useState(false);
  // The address is only known here, in the browser.
  const whole = () => text.replace(path, `${window.location.origin}${path}`);
  return (
    <div>
      <p dir="auto" className="whitespace-pre-wrap break-words rounded-2xl bg-neutral-100 p-4 text-sm">{text.replace(path, "").trim()}</p>
      <form action={send} className="mt-3 flex flex-wrap items-center gap-2">
        {phone && <button type="submit" disabled={pending} onClick={() => window.open(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(whole())}`, "_blank", "noopener")} className={`${pill} bg-neutral-900 text-white`}>{t("Send on WhatsApp")}</button>}
        <button type="button" onClick={() => navigator.clipboard.writeText(whole()).then(() => setCopied(true), () => setCopied(false))} className={`${pill} border border-neutral-300 bg-white`}>{t(copied ? "Copied" : "Copy the words")}</button>
        <button type="submit" disabled={pending} className={`${pill} text-neutral-700`}>{t("I sent it another way")}</button>
      </form>
      {!phone && <p className="mt-2 text-sm text-amber-800">{t("There is no phone number for them")}</p>}
      {state?.error && <div className="mt-3"><Alert kind="error">{t(state.error)}</Alert></div>}
    </div>
  );
}

/** What to ask on the phone, and a button for each answer. */
export function CallCard({ id, phone, core, order, min }: { id: string; phone: string | null; core: string; order: boolean; min: string }) {
  const t = useSay();
  return (
    <div>
      <p dir="auto" className="rounded-2xl bg-neutral-100 p-4 text-sm">{core}</p>
      {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={`${pill} mt-3 bg-neutral-900 text-white`}>{t("Call {number}", { number: phone })}</a>}
      <ActionForm action={sayCalled} hidden={{ id }} className="mt-3" buttons={[...(order ? [{ label: "The day stands", intent: "yes", variant: "secondary" as const }, { label: "They gave the day above", intent: "day", variant: "secondary" as const }] : [{ label: "They will answer", intent: "yes", variant: "secondary" as const }]), { label: "No answer", intent: "none", variant: "secondary" }, { label: "They can't supply it", intent: "cannot", variant: "danger", confirm: "Tell the managers that this supplier can't deliver?" }]}>
        {order && <Field label={t("A new day, if they gave one")}><Input name="day" type="date" min={min} className="max-w-52" /></Field>}
      </ActionForm>
    </div>
  );
}

export function PasteReply({ id }: { id: string }) {
  const t = useSay();
  return <ActionForm action={pasteReply} hidden={{ id }} resetOnOk buttons={[{ label: "Read it", variant: "secondary" }]}><Field label={t("Paste what they wrote")}><Textarea name="text" rows={2} dir="auto" required maxLength={2000} /></Field></ActionForm>;
}

/** For an answer that belongs to another order or request. */
export function MoveCard({ id, about, options }: { id: string; about: string; options: [string, string][] }) {
  const t = useSay();
  return (
    <ActionForm action={moveReply} hidden={{ id }} className="mt-3" buttons={[{ label: "Move it", variant: "secondary" }]}>
      <Field label={t("What it is about")}><Select name="about" defaultValue={about}>{!about && <option value="">{t("Choose")}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
    </ActionForm>
  );
}

/** What Fitwise understood, for a person to correct before the order changes. */
export function AnswerCard({ id, order, day, progress, min, steps }: { id: string; order: boolean; day: string; progress: string; min: string; steps: [string, string][] }) {
  const t = useSay();
  return (
    <ActionForm action={settleReply} hidden={{ id }} className="mt-3" buttons={order ? [{ label: "That's right, update the order", intent: "use" }, { label: "Put away", intent: "away", variant: "secondary" }] : [{ label: "Put away", intent: "away", variant: "secondary" }]}>
      {order && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("The day they give")}><Input name="day" type="date" min={min} defaultValue={day} /></Field>
          <Field label={t("How far it is")}><Select name="progress" defaultValue={progress}><option value="">{t("They didn't say")}</option>{steps.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        </div>
      )}
    </ActionForm>
  );
}

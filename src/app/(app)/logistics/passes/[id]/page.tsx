import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { passStep, saveWho } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { fileSize } from "@/lib/files";
import { GATES, PASS_SAYS } from "@/lib/gate";
import { mailReady } from "@/lib/mail";
import { passOf, passPreview } from "@/lib/pass-service";
import { dayText, qtyText } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { Alert, Field, Input, PageHeader } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Section, buttonLink } from "../../../procurement/parts";
import { WhoFields } from "../../fields";
import { SharePack } from "./share-pack";

export const metadata: Metadata = { title: "Gate pass" };

export default async function PassPage({ params }: PageProps<"/logistics/passes/[id]">) {
  const ctx = await requirePermission("manage_procurement");
  const actor = actorOf(ctx);
  const { id } = await params;
  const x = /^[0-9a-f-]{36}$/.test(id) ? await passOf(actor, id) : null;
  if (!x) notFound();
  const { p, g, lead, missing } = x;
  const v = await passPreview(actor, id);
  const live = p.status === "draft" || p.status === "sent" || p.status === "approved";
  const own = !p.key.startsWith("in:") && !p.key.startsWith("out:p") && !p.key.startsWith("out:b");
  const mail = mailReady();
  return (
    <>
      <Link href="/logistics/passes" className="text-sm text-neutral-600 hover:text-neutral-900">← Gate passes</Link>
      <div className="mt-2" />
      <PageHeader title={`${p.direction === "in" ? "In" : "Out"} on ${dayText(p.day)}`} description={`${p.number} for ${lead.title}`} actions={<Tag tone={p.status === "approved" ? "solid" : p.status === "draft" ? "amber" : "outline"}>{PASS_SAYS[p.status]}</Tag>} />
      <div className="mb-6 space-y-3 empty:hidden">
        {p.note && <Alert kind="error">{p.note}</Alert>}
        {live && missing.length > 0 && <Alert kind="error">Still missing: {missing.join(", ")}.</Alert>}
      </div>
      {live && (
        <Section title={p.status === "draft" ? "Ask the gate" : p.status === "sent" ? "Waiting for the gate" : "Approved"}>
          <div className="space-y-5 p-5">
            {p.status === "draft" && <p className="text-sm text-neutral-600">The letter{v.form ? ", their form" : ""} and your papers are attached{mail ? "" : " to a ready email. Open it in your mail program and press Send"}.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <a href={`/logistics/passes/${id}/mail`} className={`${buttonLink} bg-neutral-900 text-white`}>Open the ready email</a>
              <SharePack href={`/logistics/passes/${id}/pack`} name={`Gate pass ${p.number}.pdf`} text={v.text} subject={v.subject} />
              <a href={`/logistics/passes/${id}/pack`} className={`${buttonLink} border border-neutral-300 bg-white`}>Everything as one PDF</a>
            </div>
            {p.status === "draft" ? (
              <ActionForm action={passStep} hidden={{ id }} buttons={[...(mail && !missing.length ? [{ label: `Send it to ${g.hostEmail}`, intent: "mail" }] : []), { label: "I have asked for it", intent: "sent", variant: "secondary" as const }]} />
            ) : (
              <ActionForm action={passStep} hidden={{ id }} buttons={[{ label: p.status === "sent" ? "It is approved" : "Save the number", intent: "approved" }, { label: "Ask again", intent: "again", variant: "secondary" }, { label: "Cancel the pass", intent: "cancelled", variant: "danger", confirm: "Cancel this pass? Tell the gate as well." }]}>
                <Field label="Pass number from the gate" hint="The driver sees it on the route."><Input name="ref" defaultValue={p.ref ?? ""} maxLength={80} /></Field>
              </ActionForm>
            )}
          </div>
        </Section>
      )}
      {!live && p.status === "cancelled" && <Section title="Cancelled"><div className="p-5"><ActionForm action={passStep} hidden={{ id }} buttons={[{ label: "Open it again", intent: "again" }]} /></div></Section>}
      <div className="grid gap-6 *:min-w-0 lg:grid-cols-2">
        <Section title="What is in the email">
          <ul className="space-y-2 p-5 text-sm">{v.files.map((f) => <li key={f.name} className="flex justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3"><span className="min-w-0 break-words font-medium">{f.name}</span><span className="shrink-0 text-neutral-600">{fileSize(f.size)}</span></li>)}</ul>
          {v.form && <p className="px-5 pb-3 text-sm text-neutral-600">Fitwise filled {v.form.filled} of {v.form.boxes} boxes in their form.{v.form.empty.length > 0 && ` Check these yourself: ${v.form.empty.join(", ")}.`}</p>}
          <pre className="mx-5 mb-5 overflow-x-auto whitespace-pre-wrap rounded-2xl border border-neutral-200 p-4 font-sans text-sm text-neutral-700">{v.text}</pre>
        </Section>
        <div>
          <Section title="Who is coming">
            <div className="p-5">
              {p.tripId ? <p className="text-sm">{[p.driverName, p.driverPhone, p.plate, p.truck].filter(Boolean).join(", ") || "No truck yet"}. <Link className="link" href={`/logistics#${p.tripId}`}>Change it on the trip</Link></p>
                : live ? <ActionForm action={saveWho} hidden={{ id }} buttons={[{ label: "Save" }]}>{own && <Field label="Day"><Input name="day" type="date" defaultValue={p.day} required /></Field>}<WhoFields w={p} /></ActionForm>
                : <p className="text-sm">{[p.driverName, p.plate].filter(Boolean).join(", ") || "Not known"}</p>}
              {p.poId && !p.tripId && live && <p className="mt-3 text-sm text-neutral-600">The supplier can fill this in on their own order page.</p>}
            </div>
          </Section>
          <Section title="What goes through"><ul className="divide-y divide-neutral-100 text-sm">{p.items.map((i, n) => <li key={n} className="flex justify-between gap-3 px-5 py-3"><span className="min-w-0">{i.name}</span><span className="shrink-0 tabular-nums">{qtyText(i.quantity, i.unit)}</span></li>)}</ul></Section>
          <Section title={GATES[g.kind].label}>
            <div className="space-y-3 p-5 text-sm">
              <p>{[g.host, g.unit, g.hostEmail, g.hours].filter(Boolean).join(", ") || "Nothing entered yet"}. <Link className="link" href={`/logistics/setup#gate-${p.leadId}`}>Change</Link></p>
              <ul className="list-disc space-y-1 pl-5 text-neutral-600">{GATES[g.kind].know.map((k) => <li key={k}>{k}</li>)}</ul>
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { passStep, saveWho } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { fileSize } from "@/lib/files";
import { GATES, PASS_SAYS } from "@/lib/gate";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { mailReady } from "@/lib/mail";
import { passOf, passPreview } from "@/lib/pass-service";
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
  const speaks = await tongue(), { t, day, qty, around, still, back, lang } = speaks, and = lang === "ar" ? "، " : ", ";
  const x = /^[0-9a-f-]{36}$/.test(id) ? await passOf(actor, id) : null;
  if (!x) notFound();
  const { p, g, lead, missing } = x;
  const v = await passPreview(actor, id);
  const live = p.status === "draft" || p.status === "sent" || p.status === "approved";
  const own = !p.key.startsWith("in:") && !p.key.startsWith("out:p") && !p.key.startsWith("out:b");
  const mail = mailReady();
  return (
    <div {...around}>
      <Link href="/logistics/passes" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Gate passes")}</Link>
      <div className="mt-2" />
      <PageHeader title={t(p.direction === "in" ? "In on {day}" : "Out on {day}", { day: day(p.day) })} description={t("{number} for {job}", { number: p.number, job: lead.title })} actions={<Tag tone={p.status === "approved" ? "solid" : p.status === "draft" ? "amber" : "outline"}>{t(PASS_SAYS[p.status])}</Tag>} />
      <div className="mb-6 space-y-3 empty:hidden">
        {p.note && <Alert kind="error">{readable(speaks, p.note)}</Alert>}
        {live && missing.length > 0 && <Alert kind="error">{t("Still missing:")} {missing.map((x) => readable(speaks, x)).join(and)}.</Alert>}
      </div>
      {live && (
        <Section title={p.status === "draft" ? t("Ask the gate") : p.status === "sent" ? t("Waiting for the gate") : t("Approved")}>
          <div className="space-y-5 p-5">
            {p.status === "draft" && <p className="text-sm text-neutral-600">{v.form ? t("The letter, their form and your papers are attached.") : t("The letter and your papers are attached.")}{!mail && ` ${t("Open the ready email in your mail program and press Send.")}`}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <a href={`/logistics/passes/${id}/mail`} className={`${buttonLink} bg-neutral-900 text-white`}>{t("Open the ready email")}</a>
              <SharePack href={`/logistics/passes/${id}/pack`} name={`Gate pass ${p.number}.pdf`} text={v.text} subject={v.subject} />
              <a href={`/logistics/passes/${id}/pack`} className={`${buttonLink} border border-neutral-300 bg-white`}>{t("Everything as one PDF")}</a>
            </div>
            {p.status === "draft" ? (
              <ActionForm action={passStep} hidden={{ id }} buttons={[...(mail && !missing.length ? [{ label: t("Send it to {who}", { who: g.hostEmail ?? "" }), intent: "mail" }] : []), { label: "I have asked for it", intent: "sent", variant: "secondary" as const }]} />
            ) : (
              <ActionForm action={passStep} hidden={{ id }} buttons={[{ label: p.status === "sent" ? "It is approved" : "Save the number", intent: "approved" }, { label: "Ask again", intent: "again", variant: "secondary" }, { label: "Cancel the pass", intent: "cancelled", variant: "danger", confirm: "Cancel this pass? Tell the gate as well." }]}>
                <Field label={t("Pass number from the gate")} hint={t("The driver sees it on the route.")}><Input name="ref" defaultValue={p.ref ?? ""} maxLength={80} /></Field>
              </ActionForm>
            )}
          </div>
        </Section>
      )}
      {!live && p.status === "cancelled" && <Section title={t("Cancelled")}><div className="p-5"><ActionForm action={passStep} hidden={{ id }} buttons={[{ label: "Open it again", intent: "again" }]} /></div></Section>}
      <div className="grid gap-6 *:min-w-0 lg:grid-cols-2">
        <Section title={t("What is in the email")}>
          <ul className="space-y-2 p-5 text-sm">{v.files.map((f) => <li key={f.name} className="flex justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3"><span className="min-w-0 break-words font-medium" dir="auto">{f.name}</span><span className="shrink-0 text-neutral-600"><bdi>{fileSize(f.size)}</bdi></span></li>)}</ul>
          {v.form && <p className="px-5 pb-3 text-sm text-neutral-600">{t("Fitwise filled {n} of {all} boxes in their form.", { n: v.form.filled, all: v.form.boxes })}{v.form.empty.length > 0 && ` ${t("Check these yourself: {what}.", { what: v.form.empty.join(", ") })}`}</p>}
          <pre {...still} className="mx-5 mb-5 overflow-x-auto whitespace-pre-wrap rounded-2xl border border-neutral-200 p-4 font-sans text-sm text-neutral-700">{v.text}</pre>
        </Section>
        <div>
          <Section title={t("Who is coming")}>
            <div className="p-5">
              {p.tripId ? <p className="text-sm">{[p.driverName, p.driverPhone, p.plate, p.truck].some(Boolean) ? [p.driverName, p.driverPhone, p.plate, p.truck && t(p.truck)].filter(Boolean).map((x, n) => <span key={n}>{n > 0 && and}<bdi>{x}</bdi></span>) : t("No truck yet")}. <Link className="link" href={`/logistics?at=${p.tripId}#${p.tripId}`}>{t("Change it on the trip")}</Link></p>
                : live ? <ActionForm action={saveWho} hidden={{ id }} buttons={[{ label: "Save" }]}>{own && <Field label={t("Day")}><Input name="day" type="date" defaultValue={p.day} required /></Field>}<WhoFields w={p} t={t} /></ActionForm>
                : <p className="text-sm">{[p.driverName, p.plate].some(Boolean) ? <bdi>{[p.driverName, p.plate].filter(Boolean).join(", ")}</bdi> : t("Not known")}</p>}
              {p.poId && !p.tripId && live && <p className="mt-3 text-sm text-neutral-600">{t("The supplier can fill this in on their own order page.")}</p>}
            </div>
          </Section>
          <Section title={t("What goes through")}><ul className="divide-y divide-neutral-100 text-sm">{p.items.map((i, n) => <li key={n} className="flex justify-between gap-3 px-5 py-3"><span className="min-w-0" dir="auto">{i.name}</span><span className="shrink-0 tabular-nums">{qty(i.quantity, i.unit)}</span></li>)}</ul></Section>
          <Section title={t(GATES[g.kind].label)}>
            <div className="space-y-3 p-5 text-sm">
              <p>{[g.host, g.unit, g.hostEmail, g.hours].some(Boolean) ? <bdi>{[g.host, g.unit, g.hostEmail, g.hours].filter(Boolean).join(", ")}</bdi> : t("Nothing entered yet")}. <Link className="link" href={`/logistics/setup?at=${p.leadId}#gate-${p.leadId}`}>{t("Change")}</Link></p>
              <ul className="list-disc space-y-1 ps-5 text-neutral-600">{GATES[g.kind].know.map((k) => <li key={k}>{t(k)}</li>)}</ul>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

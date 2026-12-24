import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, memberships, quotations, studios } from "@/db/schema";
import { answerQuote } from "@/app/actions/studio";
import { dayText, lineTotal, money, qtyText, today } from "@/lib/procurement";
import { byRoom, quoteTotals } from "@/lib/quotes";
import { roomOfQuote } from "@/lib/room-service";
import { linesWithPictures } from "@/lib/studio-data";
import { getSession } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Material } from "@/components/material";
import { Alert, Card, Field, Input } from "@/components/ui";
import { LinePic } from "@/app/(app)/catalogue/picture";
import { PrintButton } from "../../po/[token]/print-button";
import { MarkOpened } from "./mark-opened";

export const metadata: Metadata = { title: "Quotation", robots: { index: false, follow: false } };

export default async function ClientQuotePage({ params }: PageProps<"/quote/[token]">) {
  const { token } = await params;
  const [row] = await db
    .select({ q: quotations, studio: studios, client: clients, lead: leads })
    .from(quotations)
    .innerJoin(studios, eq(studios.id, quotations.studioId))
    .innerJoin(leads, eq(leads.id, quotations.leadId))
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(eq(quotations.token, token));
  if (!row) notFound();
  const { q, studio, client, lead } = row;
  if (!q.sentAt) {
    const { userId } = await getSession();
    const [m] = userId ? await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.studioId, studio.id))) : [];
    if (!m) notFound();
  }
  const lines = await linesWithPictures(q.id);
  const room = await roomOfQuote(q.id);
  const t = quoteTotals(q, lines);
  const expired = q.status === "sent" && !!q.validUntil && q.validUntil < today();
  const extras = lines.filter((l) => l.optional);
  const row1 = (l: (typeof lines)[number]) => (
    <li key={l.id} className="flex break-inside-avoid items-center justify-between gap-4 py-4 sm:gap-6">
      <LinePic p={l.picture} className="sm:h-20 sm:w-20" />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{l.name}</span>
        {l.spec && <span className="block text-sm text-neutral-600">{l.spec}</span>}
        <span className="block text-sm text-neutral-600">{qtyText(l.quantity, l.unit)} at {money(l.priceFils)}</span>
      </span>
      <span className="shrink-0 font-medium tabular-nums">{money(lineTotal(l.quantity, l.priceFils))}</span>
    </li>
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
      {q.status === "sent" && <MarkOpened token={token} />}
      <div className="mb-6 space-y-3 print:hidden">
        {q.status === "superseded" && <Alert kind="error">This quotation has been replaced. Please ask {studio.name} for the latest version.</Alert>}
        {q.status === "accepted" && <Alert kind="ok">Accepted by {q.decidedBy} on {dayText(today(q.decidedAt!))}. Thank you.</Alert>}
        {q.status === "declined" && <Alert kind="error">This quotation was declined.</Alert>}
        {expired && <Alert kind="error">This quotation expired on {dayText(q.validUntil)}. Please ask {studio.name} for a new one.</Alert>}
        <div className="flex flex-wrap items-center gap-3"><PrintButton />{room && <a href={`/room/${room}`} className="press rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">See your room in 3D</a>}</div>
      </div>
      <Card className="overflow-hidden p-0 print:border-0 print:shadow-none">
        <Material id={lead.id} className="h-32 sm:h-44 print:hidden" />
        <div className="p-6 sm:p-10">
          <header className="flex flex-wrap justify-between gap-6 border-t-4 pt-6" style={{ borderColor: studio.brandColor }}>
            <div className="text-sm text-neutral-600">
              <strong className="block text-lg text-neutral-900">{studio.name}</strong>
              {studio.address}
              {studio.trn && <span className="block">TRN {studio.trn}</span>}
            </div>
            <div className="text-sm text-neutral-600 sm:text-right">
              <span className="block">{q.number}, version {q.version}</span>
              {q.sentAt && <span className="block">{dayText(today(q.sentAt))}</span>}
              {q.validUntil && <span className="block">Valid until {dayText(q.validUntil)}</span>}
            </div>
          </header>
          <h1 className="mt-10 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Your quotation, {client.name}</h1>
          <p className="mt-2 text-neutral-600">{lead.title}</p>
          {byRoom(lines.filter((l) => !l.optional)).map(({ room, rows }) => (
            <section key={room} className="mt-10">
              <h2 className="border-b border-neutral-300 pb-2 text-lg font-semibold tracking-tight">{room || "Included"}</h2>
              <ul className="divide-y divide-neutral-200">{rows.map(row1)}</ul>
            </section>
          ))}
          <dl className="ml-auto mt-8 max-w-sm space-y-2 tabular-nums [&>div]:flex [&>div]:justify-between">
            {t.discountFils > 0 && <><div><dt>Subtotal</dt><dd>{money(t.subtotalFils)}</dd></div><div><dt>Discount {q.discountPct}%</dt><dd>−{money(t.discountFils)}</dd></div></>}
            <div><dt>Total before VAT</dt><dd>{money(t.netFils)}</dd></div>
            <div><dt>VAT {q.vatPct}%</dt><dd>{money(t.vatFils)}</dd></div>
            <div className="border-t border-neutral-300 pt-3 text-xl font-semibold tracking-tight"><dt>Total</dt><dd>{money(t.totalFils)}</dd></div>
          </dl>
          {extras.length > 0 && (
            <section className="mt-10">
              <h2 className="border-b border-neutral-300 pb-2 text-lg font-semibold tracking-tight">Optional extras</h2>
              <p className="mt-2 text-sm text-neutral-600">Not in the total. Tell us if you want any of these.</p>
              <ul className="divide-y divide-neutral-200">{extras.map(row1)}</ul>
            </section>
          )}
          <div className="mt-10 space-y-2 text-sm">
            {q.paymentTerms && <p><strong>Payment:</strong> {q.paymentTerms}</p>}
            {q.notes && <p className="whitespace-pre-wrap">{q.notes}</p>}
          </div>
        </div>
      </Card>
      {q.status === "sent" && !expired && (
        <Card className="mt-6 print:hidden">
          <h2 className="text-2xl font-semibold tracking-tight">Ready to go ahead?</h2>
          <ActionForm action={answerQuote} hidden={{ token }} className="mt-4" buttons={[{ label: `Accept for ${money(t.totalFils)}`, intent: "accept", confirm: `Accept this quotation for ${money(t.totalFils)}?` }]}>
            <Field label="Your full name"><Input name="name" required autoComplete="name" /></Field>
            <p className="text-sm text-neutral-600">By accepting you agree to the work, prices and payment terms above.</p>
          </ActionForm>
          <details className="mt-6 border-t border-neutral-200 pt-4">
            <summary className="text-sm font-medium">Not right for you?</summary>
            <ActionForm action={answerQuote} hidden={{ token }} className="mt-4" buttons={[{ label: "Decline", intent: "decline", variant: "secondary" }]}>
              <Field label="Your name"><Input name="name" required /></Field>
              <Field label="What would you change?"><Input name="reason" /></Field>
            </ActionForm>
          </details>
        </Card>
      )}
    </main>
  );
}

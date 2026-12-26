import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, designSets } from "@/db/schema";
import { makeOptions, shareOptions, takeOption } from "@/app/actions/survey";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { OptionView } from "@/components/option-view";
import { Alert, Card, Field, Input, PageHeader } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { shareFor } from "@/lib/design-options";
import { getLeadForUser } from "@/lib/lead-data";
import { aed, timeAgo } from "@/lib/leads";
import { finishesOf } from "@/lib/options-service";
import { isId, moneyShort } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { canDesign } from "@/lib/room-service";
import { measured, surveyOf } from "@/lib/survey-service";
import { waNumber } from "@/lib/uae";

export const metadata: Metadata = { title: "Design options" };

export default async function DesignOptionsPage({ params }: PageProps<"/leads/[id]/design">) {
  const ctx = await requireStudio();
  const { id } = await params;
  const lead = !isId(id) || ctx.role === "partner" || ctx.role === "surveyor" ? null : await getLeadForUser(ctx, id);
  if (!lead) notFound();
  const [[set], survey, [client]] = await Promise.all([db.select().from(designSets).where(eq(designSets.leadId, id)), surveyOf(id), db.select().from(clients).where(eq(clients.id, lead.clientId))]);
  const mats = set ? await finishesOf(ctx.studio.id, set.options) : [];
  const make = canDesign(actorOf(ctx)) && lead.stage !== "lost";
  const known = survey ? measured(survey).length : 0;
  const usual = lead.budgetMaxAed ? Math.round(lead.budgetMaxAed * shareFor(lead.scope)) : null;
  const phone = waNumber(client.phone);
  const path = set && `/options/${set.token}`;
  const hello = encodeURIComponent(`Hello ${client.name}, here are the designs for your project from ${ctx.studio.name}. Which one do you like? `);
  const form = (label: string) => (
    <ActionForm action={makeOptions} hidden={{ leadId: id }} buttons={[{ label, ...(set && { variant: "secondary" as const, confirm: set.chosen ? "The client's choice is cleared. Make new designs?" : "This replaces the designs below. Go on?" }) }]}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Budget for furniture and finishes, AED" hint={usual ? `Usually ${aed(usual)} of the client's ${aed(lead.budgetMaxAed)}. The rest is building work.` : "Leave empty to compare without a limit"}><Input name="target" inputMode="numeric" defaultValue={set?.targetFils ? set.targetFils / 100 : (usual ?? "")} /></Field>
        <Field label="A note for the client (optional)"><Input name="note" maxLength={1000} defaultValue={set?.note ?? ""} /></Field>
      </div>
    </ActionForm>
  );

  return (
    <>
      <Link href={`/leads/${id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {lead.title}</Link>
      <div className="mt-3"><PageHeader title="Design options" description="Two or three designs from your own catalogue, for the client to choose from." /></div>
      <Card className="mb-6 p-5 text-sm">
        {known ? <p>Made for the {known} {known === 1 ? "room" : "rooms"} {survey!.doneAt ? "in the finished survey" : "measured so far"}. <Link className="underline underline-offset-4" href={`/survey/${id}`}>Open the survey</Link></p>
          : <p>Nothing is measured yet, so the rooms are a guess from {lead.areaSqft ? `${lead.areaSqft.toLocaleString("en-US")} sq ft` : "the size"}. <Link className="underline underline-offset-4" href={`/survey/${id}`}>Start the survey</Link></p>}
        {make && (set ? <details className="mt-4"><summary className="font-medium">Make them again</summary><div className="mt-4">{form("Make new designs")}</div></details> : <div className="mt-5">{form("Make the designs")}</div>)}
      </Card>
      {set && (
        <>
          {set.chosen && <div className="mb-6"><Alert kind="ok">{set.chosenBy} chose {set.options.find((o) => o.key === set.chosen)?.name} {timeAgo(set.chosenAt!)}{set.comment && `: ${set.comment}`}</Alert></div>}
          {!set.chosen && set.comment && <div className="mb-6"><Alert kind="error">The client wants a change: {set.comment}</Alert></div>}
          {make && !set.chosen && (
            <Card className="mb-6">
              <h2 className="text-lg font-semibold tracking-tight">{set.sharedAt ? (set.viewedAt ? `The client opened them ${timeAgo(set.viewedAt)}` : "Send the link to the client") : "Happy with them?"}</h2>
              {set.sharedAt ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <CopyLink path={path!} />
                  {phone && <CopyLink path={path!} share={`https://wa.me/${phone}?text=${hello}`} label="Send on WhatsApp" />}
                  <ActionForm action={shareOptions} hidden={{ leadId: id }} buttons={[{ label: "Close the link", intent: "close", variant: "secondary" }]} />
                </div>
              ) : <ActionForm action={shareOptions} hidden={{ leadId: id }} className="mt-4" buttons={[{ label: "Open a link for the client", intent: "open" }]} />}
            </Card>
          )}
          <div className="space-y-8">
            {set.options.map((o) => (
              <OptionView key={o.key} option={o} mats={mats} chosen={set.chosen === o.key} staff>
                {make && !set.chosen && <ActionForm action={takeOption} hidden={{ leadId: id, key: o.key }} className="mt-6" buttons={[{ label: "The client wants this one", variant: "secondary", confirm: `Use ${o.name}? It becomes 3D rooms and lines in the quotation.` }]} />}
              </OptionView>
            ))}
          </div>
          {set.targetFils && <p className="mt-6 text-sm text-neutral-600">Made for {moneyShort(set.targetFils)} {timeAgo(set.madeAt)}. Prices and stock are checked again in the quotation.</p>}
        </>
      )}
    </>
  );
}

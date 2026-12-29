/** The final account: the closing figures of a job, agreed by the client, so the last money isn't argued about. */
import "server-only";
import { and, eq, exists, gt, isNull, like, lt, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clientPayments, finalAccounts, leads, memberships, siteChanges, tasks } from "@/db/schema";
import { DOES, type Rules } from "./automations";
import { clientOf, make, pick } from "./automation-service";
import { today, money } from "./procurement";
import { fail, need, record, type Actor, type Tx } from "./procurement-service";
import { jobFor, lockByToken, priceOf } from "./site-service";
import { notify } from "./studio-service";

const pathOf = (leadId: string) => `/projects/${leadId}/time#account`;
const settle = (tx: Tx, leadId: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.leadId, leadId), isNull(tasks.doneAt), like(tasks.autoKey, "account:%")));

/** Puts the figures of this moment on the client's page. After an objection it can be sent again. */
export async function sendAccount(actor: Actor, leadId: string) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    if (!lead.handedOverAt) fail("The client has to confirm the handover first");
    const [open] = await tx.select({ title: siteChanges.title }).from(siteChanges).where(and(eq(siteChanges.leadId, leadId), eq(siteChanges.status, "sent"))).limit(1);
    if (open) fail(`The client hasn't answered the change "${open.title}" yet`);
    const price = await priceOf(tx, lead);
    if (!price) fail("The payment stages don't add up to the contract. Put that right first.");
    const [before] = await tx.select().from(finalAccounts).where(eq(finalAccounts.leadId, leadId)).for("update");
    if (before?.status === "agreed" && before.totalFils === price.totalFils) fail("The client has agreed to these figures already");
    const set = { totalFils: price.totalFils, status: "sent" as const, sentAt: new Date(), sentById: actor.userId, note: null, decidedAt: null, decidedBy: null };
    await tx.insert(finalAccounts).values({ ...set, leadId, studioId: lead.studioId }).onConflictDoUpdate({ target: finalAccounts.leadId, set });
    await settle(tx, leadId);
    await record(tx, actor, { leadId }, `Sent the final account of ${money(price.totalFils)} with VAT`);
  });
}

export async function answerAccount(token: string, input: { accept: boolean; name: string; note: string | null; sentAt: number }) {
  await db.transaction(async (tx) => {
    const lead = await lockByToken(tx, token);
    const [a] = await tx.select().from(finalAccounts).where(eq(finalAccounts.leadId, lead.id)).for("update");
    // Never a yes to figures that are no longer true.
    if (!a || a.status !== "sent" || a.sentAt.getTime() !== input.sentAt || (await priceOf(tx, lead))?.totalFils !== a.totalFils) fail("The studio is changing these figures. Please reload the page, or ask them.");
    if (!input.accept && !input.note) fail("Please write what isn't right");
    await tx.update(finalAccounts).set({ status: input.accept ? "agreed" : "disputed", note: input.note, decidedAt: new Date(), decidedBy: input.name }).where(eq(finalAccounts.leadId, lead.id));
    await settle(tx, lead.id);
    const body = input.accept ? `${input.name} agreed to the final account of ${money(a.totalFils)}` : `${input.name} doesn't agree with the final account: ${input.note}`;
    await record(tx, { studioId: lead.studioId, name: input.name }, { leadId: lead.id }, body);
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body });
    const team = (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, lead.studioId), inArray(memberships.role, ["owner", "accountant"])))).map((m) => m.id);
    await notify(tx, lead.studioId, [lead.ownerId, a.sentById, ...team], null, { title: `Final account ${input.accept ? "agreed" : "questioned"}: ${lead.title}`.slice(0, 200), detail: input.note?.slice(0, 200) ?? money(a.totalFils), href: pathOf(lead.id) });
    if (!input.accept) await make(tx, lead.studioId, { key: `account:no:${lead.id}:${a.sentAt.getTime()}`, to: a.sentById ?? (await pick(tx, lead.studioId, DOES.account)), title: `Settle the final account with ${input.name}`.slice(0, 200), note: `${lead.title}. They wrote: ${input.note}`.slice(0, 500), due: today(), leadId: lead.id, call: true });
  });
}

/** Asks for the final account soon after the handover, and for its answer a week after it was sent. */
export async function sweepAccounts(tx: Tx, studioId: string, r: Rules) {
  if (!r.account.on) return;
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const rows = await tx.select({ lead: leads, a: finalAccounts }).from(leads).leftJoin(finalAccounts, eq(finalAccounts.leadId, leads.id)).where(and(
    eq(leads.studioId, studioId), eq(leads.stage, "won"), lt(leads.handedOverAt, ago(r.account.days)), gt(leads.handedOverAt, ago(180)),
    exists(tx.select({ one: sql`1` }).from(clientPayments).where(eq(clientPayments.leadId, leads.id))),
  ));
  for (const { lead, a } of rows) {
    if (!a) await make(tx, studioId, { key: `account:send:${lead.id}`, to: await pick(tx, studioId, DOES.account), title: `Send the final account: ${lead.title}`.slice(0, 200), note: "The figures are ready under Time and retention. Agreed figures get the last money in.", due: today(), leadId: lead.id });
    else if (a.status === "sent" && a.sentAt < ago(7)) await make(tx, studioId, { key: `account:ask:${lead.id}:${a.sentAt.getTime()}`, to: lead.ownerId ?? (await pick(tx, studioId, DOES.account)), title: `Ask ${(await clientOf(tx, lead)).name} about the final account`.slice(0, 200), note: `${lead.title}, ${money(a.totalFils)}. It is on their project page.`, due: today(), leadId: lead.id, call: true });
  }
}

export async function accountOf(leadId: string) {
  const [a] = await db.select().from(finalAccounts).where(eq(finalAccounts.leadId, leadId));
  return a ?? null;
}

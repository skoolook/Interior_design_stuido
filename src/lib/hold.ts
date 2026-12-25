import "server-only";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { clientPayments, jobTerms, milestones, type leads } from "@/db/schema";
import { addDays, today } from "./procurement";
import { newToken, type Tx } from "./procurement-service";
import { USUAL, halves, heldOf, monthsLater } from "./terms";

/** Money the client keeps back until the handover and the end of the defects period. */
type Lead = Pick<typeof leads.$inferSelect, "id" | "studioId" | "handedOverAt">;
type Row = typeof clientPayments.$inferSelect;
const vatPct = (r: Row) => (r.netFils ? Math.round((r.vatFils * 100) / r.netFils) : 0);
const vatOf = (netFils: number, pct: number) => Math.round((netFils * pct) / 100);

/** Works out the kept part of every stage again. Stages with an invoice stay as they are; once kept money is invoiced, nothing moves any more. */
export async function rehold(tx: Tx, lead: Lead) {
  const [terms] = await tx.select().from(jobTerms).where(eq(jobTerms.leadId, lead.id));
  const rows = await tx.select().from(clientPayments).where(eq(clientPayments.leadId, lead.id)).orderBy(asc(clientPayments.position)).for("update");
  const kept = rows.filter((r) => r.hold);
  if (kept.some((r) => r.invoicedOn)) return;
  const bps = terms?.retentionBps ?? 0;
  const stages = rows.filter((r) => !r.hold);
  let total = 0;
  for (const r of stages) {
    if (r.invoicedOn) { total += r.heldFils; continue; }
    const gross = r.netFils + r.heldFils;
    const held = heldOf(gross, bps);
    total += held;
    if (held !== r.heldFils) await tx.update(clientPayments).set({ netFils: gross - held, heldFils: held, vatFils: vatOf(gross - held, vatPct(r)), updatedAt: new Date() }).where(eq(clientPayments.id, r.id));
  }
  const pct = Math.max(0, ...stages.map(vatPct));
  const last = Math.max(-1, ...stages.map((r) => r.position));
  const D = today();
  for (const [n, netFils] of halves(total).entries()) {
    const have = kept.find((r) => r.hold === n + 1);
    const set = { position: last + 1 + n, netFils, vatFils: vatOf(netFils, pct) };
    if (!netFils) { if (have) await tx.delete(clientPayments).where(eq(clientPayments.id, have.id)); }
    else if (have) await tx.update(clientPayments).set(set).where(eq(clientPayments.id, have.id));
    else await tx.insert(clientPayments).values({ ...set, studioId: lead.studioId, leadId: lead.id, name: n ? "Retention, after the defects period" : "Retention, at handover", hold: n + 1, dueOn: D, token: newToken() });
  }
  await dateHolds(tx, lead);
}

/** The kept money falls due with the real handover, or the planned one until then. */
export async function dateHolds(tx: Tx, lead: Lead) {
  const kept = await tx.select().from(clientPayments).where(and(eq(clientPayments.leadId, lead.id), isNotNull(clientPayments.hold), isNull(clientPayments.invoicedOn)));
  if (!kept.length) return;
  const [[terms], [{ end }]] = await Promise.all([
    tx.select().from(jobTerms).where(eq(jobTerms.leadId, lead.id)),
    tx.select({ end: sql<string | null>`max(${milestones.dueOn})` }).from(milestones).where(eq(milestones.leadId, lead.id)),
  ]);
  const D = today();
  const soonest = addDays(D, 14);
  const at = lead.handedOverAt ? today(lead.handedOverAt) : end && end > soonest ? end : soonest;
  for (const r of kept) {
    const dueOn = r.hold === 1 ? at : monthsLater(at, terms?.defectsMonths ?? USUAL.defectsMonths);
    if (dueOn !== r.dueOn) await tx.update(clientPayments).set({ dueOn }).where(eq(clientPayments.id, r.id));
  }
}

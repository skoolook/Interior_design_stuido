import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { receiptLines, receipts, rfqQuotes, rfqs, studioSettings, studios, supplierRatings, suppliers } from "@/db/schema";
import { UNFINISHED } from "./demo-account";
import { priceRecord } from "./bargain-service";
import { listSuppliers } from "./procurement-data";
import { LIVE, addDays, daysBetween, today } from "./procurement";
import { auditBills, fail, need, type Actor } from "./procurement-service";
import { membersWith, notify } from "./studio-service";
import { creditDays } from "./supply";
import { CRITERION_KEYS, TIER, byRating, placesOf, rate, weightsFrom, type Rating, type Tier, type Weights } from "./vendor-rating";

/** Mistakes on a bill that the supplier made. A late payment or a missing scan is the studio's own. */
const THEIRS = new Set(["over_order", "ahead_of_goods", "vat", "duplicate", "same_amount", "no_trn"]);

type Order = { id: string; supplierId: string; status: string; delivery: string; expectedOn: string | null };
type Row = Pick<typeof suppliers.$inferSelect, "id" | "status" | "licenceExpiry" | "paymentTerms" | "advancePct" | "prefer">;
/** Rates everyone at once. Called by `listSuppliers`, so each screen and each decision uses the same score. */
export async function ratingsFor(studioId: string, rows: Row[], orders: Order[]) {
  const D = today();
  const [settings, prices, got, asked, bills] = await Promise.all([
    db.select({ w: studioSettings.vendorWeights }).from(studioSettings).where(eq(studioSettings.studioId, studioId)),
    priceRecord(studioId),
    db.select({ poId: receipts.poId, accepted: sql<string>`sum(${receiptLines.accepted})`, rejected: sql<string>`sum(${receiptLines.rejected})`, last: sql<string>`coalesce(max(${receipts.receivedOn}) filter (where ${receiptLines.accepted} > 0), max(${receipts.receivedOn}))::text` })
      .from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).where(eq(receipts.studioId, studioId)).groupBy(receipts.poId),
    db.select({ supplierId: rfqQuotes.supplierId, status: rfqQuotes.status, at: rfqQuotes.submittedAt, dueOn: rfqs.dueOn, rfq: rfqs.status, from: rfqs.createdAt }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(and(eq(rfqs.studioId, studioId), sql`${rfqs.status} <> 'cancelled'`)),
    auditBills(db, studioId),
  ]);
  const weights = weightsFrom(settings[0]?.w), came = new Map(got.map((g) => [g.poId, g]));
  return new Map<string, Rating>(rows.map((s) => {
    const mine = orders.filter((o) => o.supplierId === s.id && ([...LIVE, "closed"] as string[]).includes(o.status));
    const p = prices.get(s.id), theirs = bills.filter((b) => b.supplierId === s.id);
    const req = asked.filter((q) => q.supplierId === s.id && (q.status !== "invited" || q.dueOn < D || q.rfq !== "open"));
    const days = req.flatMap((q) => (q.at ? [(q.at.getTime() - q.from.getTime()) / 86_400_000] : []));
    return [s.id, rate({
      orders: mine.filter((o) => o.expectedOn && (o.delivery === "full" || o.status === "closed" || o.expectedOn < D)).map((o) => {
        const end = o.delivery === "full" ? came.get(o.id)!.last : D, never = o.delivery !== "full";
        return { late: never && o.status === "closed" ? 0 : Math.max(0, daysBetween(o.expectedOn!, end)), never, ago: daysBetween(o.expectedOn!, D) };
      }),
      goods: mine.flatMap((o) => { const g = came.get(o.id); return g ? [{ accepted: Number(g.accepted), rejected: Number(g.rejected), ago: daysBetween(g.last, D) }] : []; }),
      above: p?.above ?? null, compared: p?.compared ?? 0,
      bills: theirs.length, wrongBills: theirs.filter((b) => [...b.findings, ...b.cleared].some((f) => THEIRS.has(f.code))).length,
      asked: req.length, answered: req.filter((q) => q.status !== "invited").length, answerDays: days.length ? days.reduce((a, b) => a + b, 0) / days.length : null,
      creditDays: creditDays(s.paymentTerms), advancePct: s.advancePct,
      licence: !s.licenceExpiry ? "unknown" : s.licenceExpiry < D ? "expired" : "valid", usable: s.status === "active", prefer: s.prefer,
    }, weights)];
  }));
}

/** Everything about one supplier: the seven scores, their place in each trade, and how it went over time. */
export async function vendorStory(studioId: string, supplierId: string) {
  const [all, past] = await Promise.all([
    listSuppliers(studioId),
    db.select({ day: supplierRatings.day, points: supplierRatings.points, tier: supplierRatings.tier }).from(supplierRatings).where(eq(supplierRatings.supplierId, supplierId)).orderBy(desc(supplierRatings.day)).limit(24),
  ]);
  const mine = all.find((s) => s.id === supplierId);
  if (!mine || mine.studioId !== studioId) return null;
  const others = all.filter((s) => s.id !== supplierId && s.trades.some((t) => mine.trades.includes(t)) && ["preferred", "approved"].includes(s.rating.tier)).sort(byRating);
  return { places: placesOf(all).get(supplierId) ?? [], past: past.reverse(), instead: ["watch", "avoid", "stopped"].includes(mine.rating.tier) ? others.slice(0, 3).map((s) => ({ id: s.id, name: s.name, points: s.rating.points })) : [] };
}

export async function setWeights(actor: Actor, w: Weights) {
  need(actor, "approve_spend");
  if (CRITERION_KEYS.some((k) => !Number.isInteger(w[k]) || w[k] < 0 || w[k] > 100)) fail("Use whole numbers from 0 to 100");
  // With neither of them nothing real is left to judge.
  if (!w.delivery && !w.quality) fail("Delivery or quality has to count");
  await db.insert(studioSettings).values({ studioId: actor.studioId, vendorWeights: w }).onConflictDoUpdate({ target: studioSettings.studioId, set: { vendorWeights: w } });
}
/** Always first, never, or back to what the record says. */
export async function setPrefer(actor: Actor, supplierId: string, prefer: boolean | null, why: string | null) {
  need(actor, "approve_spend");
  if (prefer != null && !why) fail("Write why, so that the next person understands");
  const [s] = await db.update(suppliers).set({ prefer, preferWhy: prefer == null ? null : why, preferBy: prefer == null ? null : actor.name }).where(and(eq(suppliers.id, supplierId), eq(suppliers.studioId, actor.studioId))).returning({ id: suppliers.id });
  if (!s) fail("Supplier not found");
}

/** Once a day: keeps the score over time, and tells whoever buys when somebody moves up or down. */
export async function keepRatings(studioId: string) {
  const D = today(), all = await listSuppliers(studioId);
  if (!all.length) return;
  const last = new Map((await db.selectDistinctOn([supplierRatings.supplierId]).from(supplierRatings).where(inArray(supplierRatings.supplierId, all.map((s) => s.id))).orderBy(asc(supplierRatings.supplierId), desc(supplierRatings.day))).map((r) => [r.supplierId, r]));
  const fresh = all.filter((s) => { const was = last.get(s.id); return s.rating.points != null && (!was || was.tier !== s.rating.tier || (was.day <= addDays(D, -7) && was.points !== s.rating.points)); });
  if (!fresh.length) return;
  await db.transaction(async (tx) => {
    const kept = await tx.insert(supplierRatings).values(fresh.map((s) => ({ studioId, supplierId: s.id, day: D, points: s.rating.points!, tier: s.rating.tier }))).onConflictDoUpdate({ target: [supplierRatings.supplierId, supplierRatings.day], set: { points: sql`excluded.points`, tier: sql`excluded.tier` } }).returning({ id: supplierRatings.supplierId });
    const people = (await membersWith(tx, studioId, ["buyer", "owner"])).map((p) => p.id);
    for (const s of fresh.filter((x) => kept.some((k) => k.id === x.id))) {
      const was = last.get(s.id)?.tier as Tier | undefined, now = s.rating.tier;
      // The first score is no news, and a choice somebody made themselves isn't either.
      if (!was || was === now || s.rating.byHand) continue;
      const up = now === "preferred", down = was === "preferred" || now === "watch" || now === "avoid" || now === "stopped";
      if (up || down) await notify(tx, studioId, people, null, { title: up ? `${s.name} is now a preferred supplier` : was === "preferred" ? `${s.name} is no longer a preferred supplier` : `${s.name}: ${TIER[now].label.toLowerCase()}`, detail: up ? `${s.rating.points} of 100. They are asked first from now on.` : [s.rating.points != null && `${s.rating.points} of 100`, s.rating.weak[0]].filter(Boolean).join(". "), href: `/procurement/suppliers/${s.id}` });
    }
  });
}
export async function rateAll() {
  for (const { id } of await db.select({ id: studios.id }).from(studios).where(gt(studios.createdAt, UNFINISHED))) await keepRatings(id).catch((e) => console.error("Rating the suppliers failed for a studio:", e instanceof Error ? e.message : e));
}

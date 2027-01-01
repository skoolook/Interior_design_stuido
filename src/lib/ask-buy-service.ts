import "server-only";
import { and, eq } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { purchaseOrders, rfqItems, rfqQuotes, rfqs, studioSettings, suppliers } from "@/db/schema";
import type { BuyIntent, Buys } from "./ask-buy";
import { spokenTime } from "./assistant";
import type { AnswerRow, Reply } from "./ask-service";
import { analyse } from "./bargain-service";
import { arrangePickup, pickupOf } from "./move-service";
import { awardFlags, dayText, lineTotal, moneyShort, plural, today } from "./procurement";
import { awardRfq, fail, need, type Actor } from "./procurement-service";
import { can } from "./roles";
import { differsText } from "./spec-check";
import { sayToSupplier } from "./supply-service";

/** What a buyer can speak about: orders that are with a supplier, and requests for prices that are open. */
export async function buysOf(studioId: string): Promise<Buys> {
  const [orders, quotes, items] = await Promise.all([
    db.select({ id: purchaseOrders.id, number: purchaseOrders.number, supplier: suppliers.name, supplierId: suppliers.id }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, ["approved", "sent", "acknowledged"]))).limit(10_000),
    db.select({ id: rfqs.id, number: rfqs.number, title: rfqs.title, supplierId: suppliers.id, supplier: suppliers.name, status: rfqQuotes.status }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId)).where(and(eq(rfqs.studioId, studioId), eq(rfqs.status, "open"))).limit(20_000),
    db.select({ rfqId: rfqItems.rfqId, name: rfqItems.name }).from(rfqItems).innerJoin(rfqs, eq(rfqs.id, rfqItems.rfqId)).where(and(eq(rfqs.studioId, studioId), eq(rfqs.status, "open"))).limit(50_000),
  ]);
  return {
    orders,
    rfqs: [...Map.groupBy(quotes, (q) => q.id).values()].map((g) => ({ id: g[0].id, number: g[0].number, title: g[0].title, suppliers: g.map((q) => ({ id: q.supplierId, name: q.supplier, quoted: q.status === "quoted" })), items: items.filter((i) => i.rfqId === g[0].id).map((i) => i.name) })),
  };
}

const which = (what: string, rows: AnswerRow[]): Reply => ({ say: `Which ${what} do you mean?`, detail: "Say it again with its number.", rows });
const on = (day: string) => (day === today() ? "today" : dayText(day));

export async function buyReply(actor: Actor, i: BuyIntent): Promise<Reply> {
  if (!can(actor.role, "manage_procurement")) fail("Your role can't do that");
  const b = await buysOf(actor.studioId);
  if (i.do === "compare" || i.do === "award") {
    if (i.rfqs.length > 1) return which("request", b.rfqs.filter((r) => i.rfqs.includes(r.id)).slice(0, 8).map((r) => ({ title: `${r.number}: ${r.title}`, detail: `${r.suppliers.filter((s) => s.quoted).length} of ${plural(r.suppliers.length, "price")} in`, href: `/procurement/rfqs/${r.id}` })));
    return comparison(actor, i.rfqs[0], i.do === "award" ? i.supplierId : null, i.do === "award");
  }
  if (i.do === "askSupplier") return { say: `“${i.body}”`, detail: `To ${i.name}, about your open business with them. It goes out from the supplier desk.`, plan: i, yes: "Ask them" };
  const orders = b.orders.filter((o) => i.orders.includes(o.id));
  if (!orders.length) return { say: "That order isn't open any more." };
  if (orders.length > 1) return which("order", orders.slice(0, 8).map((o) => ({ title: `${o.number}, ${o.supplier}`, detail: "", href: `/procurement/orders/${o.id}` })));
  const o = orders[0];
  if (i.do === "place") return { say: `Send ${o.supplier} the place for ${o.number}?`, detail: "The address, a map, and who takes it in on site.", plan: i, yes: "Send it" };
  const now = await pickupOf(o.id);
  const day = i.day ?? now?.day ?? null, at = i.at ?? now?.time ?? "09:00";
  if (!day) return { say: `Which day shall we collect ${o.number}?`, detail: `Say it with the day: “Pick up ${o.number} on Thursday at 9”.` };
  return { say: `${now?.time ? "Move the pickup" : "Collect"} ${o.number} from ${o.supplier}, ${on(day)} at ${spokenTime(at)}?`, detail: `${now && now.day !== day ? `It was planned for ${dayText(now.day)}. ` : ""}They get a message with the time, the truck and the place, and are asked to have it packed. The driver's page changes too.`, plan: { do: "pickup", orders: [o.id], day, at }, yes: "Arrange it" };
}

/** The offers next to each other: price, what is missing, and what isn't what was asked for. */
async function comparison(actor: Actor, rfqId: string, supplierId: string | null, award: boolean): Promise<Reply> {
  const a = await analyse(actor.studioId, rfqId);
  if (!a) return { say: "That request isn't open any more." };
  const { rfq } = a.full, go = { href: `/procurement/rfqs/${rfqId}`, label: "Open the request" };
  if (!a.bids.length) return { say: `Nobody has priced ${rfq.title} yet`, detail: `Asked: ${a.full.quotes.map((q) => q.supplier.name).join(", ")}. Reminders go out by themselves.`, go };
  const rows: (AnswerRow & { sum: number })[] = a.bids.map((bid) => {
    const priced = a.items.filter((x) => bid.rates[x.id]), sum = priced.reduce((s, x) => s + lineTotal(x.quantity, bid.rates[x.id]), 0) + bid.deliveryFils;
    const other = Object.entries(a.other[bid.id] ?? {}).map(([id, d]) => `${a.items.find((x) => x.id === id)!.name}: ${differsText(d)}`);
    return { sum: priced.length === a.items.length ? sum : Infinity, title: `${bid.supplier}: ${moneyShort(sum)}`, detail: [priced.length < a.items.length && `${priced.length} of ${a.items.length} priced`, bid.leadTimeDays != null && `${plural(bid.leadTimeDays, "day")} to deliver`, bid.score != null && `record ${bid.score} of 100`, other.length && `Not as asked: ${other.slice(0, 2).join("; ")}`].filter(Boolean).join(", "), href: go.href, hot: other.length > 0 };
  }).sort((x, y) => x.sum - y.sum);
  const table = rows.map((r): AnswerRow => ({ title: r.title, detail: r.detail, href: r.href, hot: r.hot }));
  let picks = a.advice?.picks ?? {};
  let reason = a.advice?.reason ?? "";
  if (supplierId) {
    const q = a.full.quotes.find((x) => x.supplierId === supplierId && x.status === "quoted"), bid = a.bids.find((x) => x.id === q?.id);
    if (!bid) return { say: `${a.full.quotes.find((x) => x.supplierId === supplierId)?.supplier.name ?? "They"} haven't given a price yet`, rows: table, go };
    picks = Object.fromEntries(a.items.filter((x) => bid.rates[x.id]).map((x) => [x.id, bid.id]));
    reason = `Chosen by ${actor.name}`;
  }
  const from = [...new Set(Object.values(picks))].map((id) => a.bids.find((x) => x.id === id)!);
  if (!from.length) return { say: `Nothing can be bought from these quotes for ${rfq.title}`, rows: table, go };
  const total = totalOf(a, picks);
  const flags = awardFlags(picks, a.bids.map((x) => ({ ...x, other: a.other[x.id] })), (await minQuotes(actor.studioId)), today());
  return {
    say: `${award ? "Buy" : "Best buy:"} ${rfq.title} from ${from.map((x) => x.supplier).join(" and ")} for ${moneyShort(total)}${award ? "?" : ""}`,
    detail: `${reason}.${flags.length ? ` Good to know: ${flags.join("; ")}.` : ""} Your yes makes ${from.length === 1 ? "a draft order" : `${from.length} draft orders`}.`,
    rows: table, go, plan: { do: "award", rfqs: [rfqId], supplierId, totalFils: total }, yes: "Award it",
  };
}
type Found = NonNullable<Awaited<ReturnType<typeof analyse>>>;
const totalOf = (a: Found, picks: Record<string, string>) => a.items.reduce((s, x) => s + (picks[x.id] ? lineTotal(x.quantity, a.bids.find((b) => b.id === picks[x.id])!.rates[x.id]) : 0), 0) + [...new Set(Object.values(picks))].reduce((s, id) => s + a.bids.find((b) => b.id === id)!.deliveryFils, 0);
const minQuotes = async (studioId: string) => (await db.select({ n: studioSettings.minQuotes }).from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0]?.n ?? 3;

export type BuyPlan = Exclude<BuyIntent, { do: "compare" | "award" }> | { do: "award"; rfqs: string[]; supplierId: string | null; totalFils: number };
/** Does it, after a person's yes. The prices have to be the ones they saw. */
export async function buyDo(actor: Actor, p: BuyPlan): Promise<string> {
  need(actor, "manage_procurement");
  if (p.do === "award") {
    const a = (await analyse(actor.studioId, p.rfqs[0])) ?? fail("That request isn't open any more");
    const bid = p.supplierId ? a.full.quotes.find((q) => q.supplierId === p.supplierId) : null;
    const rates = bid && a.bids.find((b) => b.id === bid.id)?.rates;
    const picks = p.supplierId ? Object.fromEntries(a.items.filter((x) => rates?.[x.id]).map((x) => [x.id, bid!.id])) : (a.advice?.picks ?? {});
    if (!Object.keys(picks).length || totalOf(a, picks) !== p.totalFils) fail("The prices have changed since you looked. Ask me again.");
    const ids = await awardRfq(actor, p.rfqs[0], picks, p.supplierId ? `Chosen by ${actor.name}` : a.advice!.reason);
    return `Done. ${ids.length === 1 ? "The draft order is" : `${ids.length} draft orders are`} ready to submit.`;
  }
  if (p.do === "askSupplier") return `${p.name} ${await sayToSupplier(actor, { supplierId: p.supplierId, body: p.body })}`;
  if (p.do === "place") return `They ${await sayToSupplier(actor, { poId: p.orders[0] })}`;
  const got = await arrangePickup(actor, p.orders[0], p.day ?? fail("Say which day"), p.at ?? "09:00");
  return `Done: ${on(got.day)} at ${spokenTime(got.time)}. ${got.driver ? `${got.driver} drives.` : "A truck still has to be hired."} The message to them is on the supplier desk.`;
}

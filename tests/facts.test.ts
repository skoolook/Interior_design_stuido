/** Questions about the studio's own numbers: the right answer to the right question, and only for those who may know. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, milestones, poLines, procurementItems, procurementProjects, products, purchaseOrders, quotations, snags, studios, supplierInvoices, suppliers, users } from "@/db/schema";
import { understand, type Who } from "@/lib/ask";
import { answer } from "@/lib/ask-service";
import type { StudioContext } from "@/lib/auth";
import { FACTS, withinBudget } from "@/lib/facts";
import { fact } from "@/lib/facts-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const T = "2026-12-24";
const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Sara" }, { id: "omar", name: "Omar Aziz" }], leads: [{ id: "1", client: "Meadow Villa", title: "Meadow Villa, Dubai", stage: "won" }, { id: "2", client: "Marina Bistro", title: "Marina Bistro, JBR", stage: "quoted" }] };
const read = (s: string, near?: string) => { const r = understand(s, T, who, undefined, near) as { do: string; what?: string; lead?: { leadId: string } | null; item?: string; space?: string; name?: string }; return [r.do, r.what ?? r.item ?? r.space ?? r.name, r.do === "fact" ? (r.lead?.leadId ?? r.item) : undefined].filter((x) => x != null).join(" "); };

it("gives each question its own answer", () => {
  const list: Record<string, string[]> = {
    bills: ["How much do we owe suppliers?", "What do we need to pay this week?", "Which bills are due this week?", "how much money do we have to pay to vendors"],
    cash: ["How much cash will come in this month?", "When does money come in?", "What payments do we expect?"],
    vat: ["How much VAT do we owe?"], profit: ["What is our profit this month?", "What's our margin?"], over: ["Which job loses money?", "Which jobs are over budget?"], saved: ["How much did we save this month?"],
    invoices: ["Which invoices should I send?"], opened: ["Who opened my quotations?"], expiring: ["Which quotations expire this week?"], follow: ["Which quotation should I follow up?"], price: ["What do I have to price?", "Which drafts are ready?"],
    deals: ["Show me the biggest deals"], best_client: ["Which client is most valuable?", "Who is our best client?"], best_seller: ["Who is my best salesperson?"], calls: ["Which clients should I call?", "Which leads went cold?"],
    visits: ["What are today's site visits?"], finish: ["Which projects finish this month?", "Is anything late on site?"], blocked: ["Is anything blocking the site?"], snags: ["Which snags are open?"],
    orders_late: ["Which orders are late?"], arrivals: ["What arrives tomorrow?"], unanswered: ["Which suppliers haven't answered?"], unready: ["What isn't ready to be ordered?", "Which items are missing details?", "What can't be ordered yet?"], changed: ["What changed after it was ordered?", "Which items changed after suppliers were asked?"], low: ["Which materials are low in stock?"],
    approvals: ["Which drawings are waiting for approval?"], surveys: ["Which surveys are ready for design?"], design: ["What should I design first?"], did: ["What happened yesterday?"], auto: ["What did Fitwise do by itself?"], commission: ["What is my commission?"], leave: ["Who is on leave?"],
  };
  for (const [what, qs] of Object.entries(list)) for (const q of qs) assert.equal(read(q), `fact ${what}`, q);
  assert.equal(read("Do we have oak laminate in stock?"), "fact stock oak laminate");
  assert.equal(read("Where is the porcelain tile order?"), "fact order porcelain tile");
});
it("looks for things within a budget, and only for things", () => {
  const ways: Record<string, object | null> = {
    "What sofas can I get under AED 3,000?": { item: "sofas", maxFils: 300_000 }, "show me office chairs below 800 in stock": { item: "office chairs", maxFils: 80_000, now: true },
    "3 seater sofa under 5k": { item: "3 seater sofa", maxFils: 500_000 }, "which dining tables are between 2000 and 3,500 dhs": { item: "dining tables", minFils: 200_000, maxFils: 350_000 },
    "suggest a reception desk with a budget of 12 thousand": { item: "reception desk", maxFils: 1_200_000 }, "do we have porcelain tiles up to 90 aed per sqm available now?": { item: "porcelain tiles", maxFils: 9_000, now: true },
    "Which leads are over 100k?": null, "Which jobs are under 50000?": null, "invoices over 5000": null, "meeting table for up to 10 people": null, "wardrobe under 60 cm": null, "What is late?": null, "under 500": null,
  };
  for (const [q, want] of Object.entries(ways)) assert.deepEqual(withinBudget(q.toLowerCase()), want, q);
  assert.equal(read("What sofas can I get under AED 3,000?"), "find sofas");
  assert.match(read("Buy a lamp under 300 for Meadow Villa tomorrow"), /^task/);
});
it("answers about one client when one is named", () => {
  for (const [q, want] of [["How much has Meadow Villa paid?", "fact paid 1"], ["What does Meadow Villa still owe us?", "fact paid 1"], ["Is Meadow Villa on time?", "fact finish 1"], ["When will Meadow Villa be finished?", "fact finish 1"], ["Is Meadow Villa profitable?", "fact profit 1"], ["What is missing for Meadow Villa?", "fact missing 1"], ["Has Marina Bistro opened the quotation?", "fact opened 2"]]) assert.equal(read(q), want, q);
  assert.equal(read("Have they paid?", "1"), "fact paid 1");
  // Somebody else's client: said so, instead of showing other numbers.
  assert.equal(read("Has Harbour Office opened the quotation?"), "stranger harbour office");
  assert.equal(read("Has anyone opened a quotation?"), "fact opened");
});
it("leaves what is asked for as work, and the older questions, as they were", () => {
  for (const q of ["Send the quotation to Marina Bistro", "Order the late tiles tomorrow", "Check the snags at Meadow Villa tomorrow", "Remind me at 4 to check the bills", "Tell Omar which orders are late", "Ask Omar to send the site visit report", "Call the best supplier on Monday", "Visit Meadow Villa on Monday", "Book a site visit for Marina Bistro tomorrow at 3 pm", "Pay the supplier bills on Sunday"]) assert.match(read(q), /^(task|tell|said|note)/, q);
  for (const [q, want] of [["How do we increase our profit?", "show grow"], ["How can we earn more?", "show grow"], ["Who hasn't paid?", "show unpaid"], ["What is late?", "show late"], ["Open quotations", "show quotes"], ["How is my company?", "show company"], ["Why are we losing clients?", "show lost"], ["What should I order?", "show buy"], ["How is Meadow Villa going?", "how"], ["What did we pay for marble?", "price marble"], ["Do we need a gate pass today?", "show trips"], ["What needs my approval?", "show yes"], ["Show me reception tables", "find reception tables"], ["Give me ideas for a restaurant", "ideas restaurant"], ["Ideas for a villa", "none"]]) if (want !== "none") assert.equal(read(q), want, q);
});

const tag = `fa-${Date.now()}`, D = today();
let S: typeof studios.$inferSelect, job = "", other = "";
const U: Record<string, Actor> = {};
const ctx = (n: string) => ({ studio: S, role: U[n].role, user: { id: U[n].userId, name: n, email: `${tag}-${n}@example.test` }, studios: [] }) as unknown as StudioContext;
before(async () => {
  [S] = await db.insert(studios).values({ name: tag, slug: tag } as never).returning();
  for (const [name, role] of [["Olga", "owner"], ["Sam", "salesperson"], ["Sue", "salesperson"], ["Acc", "accountant"], ["Des", "designer"], ["Pm", "project_manager"], ["Sur", "surveyor"], ["Pat", "partner"]] as const) {
    const [u] = await db.insert(users).values({ name, email: `${tag}-${name}@example.test`, passwordHash: "x" } as never).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[name] = { studioId: S.id, userId: u.id, name, role };
  }
  const lead = async (name: string, owner: string, more: object) => { const [c] = await db.insert(clients).values({ studioId: S.id, name } as never).returning(); const [l] = await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: name, ownerId: U[owner].userId, ...more } as never).returning(); return l.id; };
  job = await lead("Zebra Tower", "Sam", { projectType: "office", stage: "won", wonValueAed: 100_000, closedAt: new Date() });
  other = await lead("Quokka House", "Sue", { projectType: "villa", stage: "quoted", budgetMaxAed: 777_000 });
  await db.insert(clientPayments).values([{ studioId: S.id, leadId: job, position: 1, token: `${tag}p1`, name: "First", netFils: 4_000_000, vatFils: 200_000, dueOn: addDays(D, -20), invoiceNo: "I-1", invoicedOn: addDays(D, -25), paidOn: D, paymentRef: "TT 1" }, { studioId: S.id, leadId: job, position: 2, token: `${tag}p2`, name: "Second", netFils: 6_000_000, vatFils: 300_000, dueOn: addDays(D, -3), invoiceNo: "I-2", invoicedOn: addDays(D, -5) }] as never);
  await db.insert(milestones).values([{ studioId: S.id, leadId: job, name: "Walls", startOn: addDays(D, -10), dueOn: addDays(D, -4), progress: 50, blocker: "No key" }, { studioId: S.id, leadId: job, name: "Paint", startOn: addDays(D, 1), dueOn: addDays(D, 9) }]);
  await db.insert(snags).values([{ studioId: S.id, leadId: job, no: 1, place: "Hall", title: "Scratch", dueOn: addDays(D, -1) }, { studioId: S.id, leadId: job, no: 2, place: "Hall", title: "Done one", status: "closed" }]);
  await db.insert(procurementProjects).values({ leadId: job, studioId: S.id, budgetFils: 5_000_000 } as never);
  const [sup] = await db.insert(suppliers).values({ studioId: S.id, name: "Secret Stones" } as never).returning();
  const [po] = await db.insert(purchaseOrders).values({ studioId: S.id, leadId: job, supplierId: sup.id, number: "PO-1", token: `${tag}o`, status: "sent", netFils: 2_000_000, vatFils: 100_000, expectedOn: addDays(D, -2), createdById: U.Olga.userId } as never).returning();
  const [item] = await db.insert(procurementItems).values({ studioId: S.id, leadId: job, name: "Marble slab", trade: "other", unit: "sqm", quantity: 10 } as never).returning();
  await db.insert(poLines).values({ poId: po.id, itemId: item.id, name: "Marble slab", unit: "sqm", quantity: 10, rateFils: 200_000, position: 1 } as never);
  await db.insert(supplierInvoices).values({ studioId: S.id, poId: po.id, supplierId: sup.id, invoiceNo: "S-9", status: "approved", invoicedOn: D, dueOn: addDays(D, -1), netFils: 2_000_000, vatFils: 100_000 } as never);
  await db.insert(quotations).values({ studioId: S.id, leadId: other, number: "QT-7", status: "sent", token: `${tag}q`, sentAt: new Date(), viewedAt: new Date(), validUntil: addDays(D, 2) } as never);
});
after(async () => {
  await db.delete(supplierInvoices).where(eq(supplierInvoices.studioId, S.id));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.studioId, S.id));
  await db.delete(studios).where(eq(studios.id, S.id));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});
const says = async (n: string, q: string) => { const r = await answer(ctx(n), q); return [r.say, r.detail, ...(r.rows ?? []).flatMap((x) => [x.title, x.detail])].filter(Boolean).join(" | "); };

it("counts what is owed, paid and late from the books", async () => {
  assert.match(await says("Acc", "How much do we owe suppliers?"), /We owe suppliers AED 21,000 \| AED 21,000 of it is late/);
  assert.match(await says("Acc", "How much money will come in this month?"), /AED 63,000 is due from clients.*AED 42,000 came in/);
  assert.match(await says("Olga", "How much has Zebra Tower paid?"), /paid AED 42,000 of AED 105,000 \| AED 63,000 is late/);
  assert.match(await says("Olga", "Is Zebra Tower on time?"), /4 days late.*No key/);
  assert.match(await says("Pm", "Which snags are open?"), /^1 snag open, 0 fixed and to check \| 1 of them late/);
  assert.match(await says("Pm", "Which orders are late?"), /1 order late.*2 days late/);
  assert.match(await says("Pm", "Where is the marble slab order?"), /^PO-1 from Secret Stones: 2 days late/);
  assert.match(await says("Sue", "Has Quokka House opened the quotation?"), /^Yes, Quokka House opened QT-7/);
  assert.match(await says("Sue", "Which quotations expire this week?"), /^1 quotation/);
  assert.match(await says("Sam", "Is Zebra Tower on time?"), /4 days late/);
});
it("offers what fits the budget, what can be had now first, without the cost or the supplier", async () => {
  const p = (code: string, name: string, aed: number, more: object = {}) => ({ studioId: S.id, code, name, trade: "furniture", category: "Sofas", unit: "pcs", costFils: 12_345, priceFils: aed * 100, ...more });
  const now = { supplierStatus: "available", confirmedAt: new Date() };
  await db.insert(products).values([p("S1", "Linen sofa", 2_800), p("S2", "Boucle sofa", 1_900, now), p("S3", "Leather sofa", 4_100, now), p("S4", "Old sofa", 1_000, { supplierStatus: "unavailable", confirmedAt: new Date() }), p("S5", "Sofa table lamp", 200, { active: false })] as never);
  const some = await answer(ctx("Sam"), "What sofas can I get under AED 3,000?");
  assert.equal(some.say, "2 products up to AED 3,000");
  assert.deepEqual(some.rows!.map((r) => r.title), ["Boucle sofa", "Linen sofa"]);
  assert.match(some.rows![0].detail, /^AED 1,900\/pcs, confirmed by the supplier$/);
  assert.doesNotMatch(await says("Sam", "What sofas can I get under AED 3,000?"), /123|Secret Stones/, "no cost and no supplier");
  assert.match(await says("Sam", "sofas under 1500"), /^Nothing called “sofas” is up to AED 1,500\. \| The closest is AED 400 more\. \| Boucle sofa \| AED 1,900/);
  assert.match(await says("Sam", "show me sofas between 2000 and 3000 in stock"), /^None between AED 2,000 and AED 3,000 can be had now \| 1 can be ordered/);
  assert.doesNotMatch(await says("Sur", "sofas under 3000"), /Boucle|1,900/, "a surveyor sees no prices");
});
it("tells nobody what their own pages don't show", async () => {
  // Every question, asked by every role, about everything and about both clients.
  const all = async (n: string) => { const out: string[] = []; for (const what of FACTS) for (const l of [null, { leadId: job, name: "Zebra Tower" }, { leadId: other, name: "Quokka House" }]) { const r = await fact(ctx(n), what, l, "marble"); out.push(JSON.stringify([what, r.say, r.detail, r.rows, r.go]).replace(l?.name ?? "-", "").replaceAll(l?.name ?? "-", "")); } return out; };
  const [sam, sue, sur, des, pat, acc, pm] = await Promise.all(["Sam", "Sue", "Sur", "Des", "Pat", "Acc", "Pm"].map(all));
  const none = (list: string[], re: RegExp, who: string) => assert.deepEqual(list.filter((x) => re.test(x)), [], who);
  for (const [n, list] of [["Sam", sam], ["Sue", sue], ["Pat", pat]] as const) none(list, /Secret Stones|PO-1|21,000|20,000|margin of/, n);
  none(sam, /Quokka|QT-7|777,000/, "Sam"); none(sue, /Zebra|42,000|63,000|Scratch|No key/, "Sue");
  none(pat, /Zebra|Quokka|42,000|63,000|Scratch|No key|QT-7/, "Pat");
  none([...sur, ...des, ...pm], /42,000|63,000|of AED 105,000/, "money");
  none(sur, /AED|Secret Stones: .*AED/, "a surveyor sees no prices");
  none([...sur, ...des, ...pm, ...acc], /heading for|below your minimum/, "profit");
});

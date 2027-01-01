/** The pre-filled list of works: the rules by themselves, then on a quotation in a real database. */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { boqRates, clients, leads, memberships, notifications, products, quotationLines, quotations, studioSettings, studios, surveyRooms, surveys, tasks, users, type Role } from "@/db/schema";
import { AUTHORITY_KEYS, FACT_KEYS, KIND_KEYS, ROWS, fact, factsFor, fit, kindOf, linesFor, ratesFor, surety, twoPrices, unitKind, valuesOf, type Job, type Rate } from "@/lib/boq";
import { addBoq, boqFor, type BoqInput } from "@/lib/boq-service";
import { draftQuote } from "@/lib/estimate-service";
import { starterProducts } from "@/lib/library";
import { libraryProducts } from "@/lib/library-full";
import { getQuote } from "@/lib/studio-data";
import type { StudioContext } from "@/lib/auth";
import type { Actor } from "@/lib/procurement-service";
import * as svc from "@/lib/studio-service";

const office: Job = { kind: "office", authority: "trakhees", strip: false, furniture: true };
const own = (list: [name: string, unit: string, price: number][]) => list.map(([name, unit, price], n) => ({ id: `p${n}`, code: `C${n}`, name, unit, costFils: price * 80, priceFils: price * 100 }));

describe("how much of what", () => {
  const at = (job: Job, given: Parameters<typeof linesFor>[1]) => new Map(linesFor(job, given).map((l) => [l.key, l]));
  it("works an office out from its layout", () => {
    const l = at(office, { sqft: 3000, ceil: 2.7, slab: 3.6, people: 25, rooms: 4, meet: 1, store: 1, part: 40, glass: 17, hard: 30, gypsum: 30 });
    assert.equal(l.get("partition")!.quantity, 108);
    assert.equal(l.get("paint-new")!.quantity, 216, "both sides");
    assert.equal(l.get("barrier")!.quantity, 52, "57 m to the slab, 0.9 m high");
    assert.equal(l.get("glass-door")!.quantity, 5);
    assert.equal(l.get("carpet")!.quantity, Math.ceil(278.709 * 0.7 * 1.05));
    assert.equal(l.get("desk")!.quantity, 25);
    assert.equal(l.get("fee-ced")!.quantity, 1);
    assert.ok(!l.has("fee-dm") && !l.has("hood") && !l.has("strip") && !l.has("cooling"));
  });
  it("changes the work with the kind of place", () => {
    const [r, c, h, w] = (["restaurant", "clinic", "home", "warehouse"] as const).map((kind) => at({ ...office, kind }, { sqft: 2000, ...(kind === "warehouse" && { mezz: 60 }) }));
    assert.ok(r.has("hood") && r.has("hood-fire") && r.has("trap") && r.has("food-approval") && !r.has("carpet"));
    assert.ok(c.has("partition-wet") && !c.has("partition") && c.has("coved") && !c.has("skirting") && c.has("health-approval"));
    assert.ok(!h.has("fire-approval") && !h.has("sprinkler") && h.has("ceiling-gypsum"));
    assert.equal(w.get("mezzanine")!.quantity, 60);
  });
  it("asks for the old work only when there is some, and new cooling replaces changes to the old", () => {
    assert.equal(at({ ...office, strip: true }, { sqft: 1000 }).get("strip")!.quantity, 93);
    const l = at(office, { sqft: 3000, tons: 12 });
    assert.ok(l.get("cooling")!.quantity === 3 && l.has("heat-load") && !l.has("duct"));
  });
  it("gives nothing without a size, and sound numbers for every size", () => {
    for (const kind of KIND_KEYS) {
      assert.deepEqual(linesFor({ ...office, kind }, {}), []);
      for (const authority of AUTHORITY_KEYS) for (const sqft of [1, 90, 3000, 250_000]) for (const l of linesFor({ kind, authority, strip: true, furniture: true }, { sqft })) assert.ok(Number.isInteger(l.quantity) && l.quantity > 0, `${kind} ${sqft} ${l.key} ${l.quantity}`);
      const zero = Object.fromEntries(FACT_KEYS.map((k) => [k, 0]));
      for (const l of linesFor({ ...office, kind }, { ...zero, sqft: 500 })) assert.ok(l.quantity > 0);
    }
  });
  it("keeps a fact that doesn't belong to this kind of place out of it", () => assert.equal(valuesOf({ ...office, kind: "shop" }, { sqft: 900, people: 40 }).people, 0));
  it("has rows whose names and rules hold together", () => {
    assert.equal(new Set(ROWS.map((r) => r.key)).size, ROWS.length);
    const codes = new Set([...libraryProducts(0)].map((p) => p.code));
    for (const r of ROWS) {
      for (const c of (r.parts ?? []).flat()) assert.ok(codes.has(c), `${r.key}: ${c} is in the library`);
      assert.ok(r.key.length <= 40);
    }
    for (const k of KIND_KEYS) assert.ok(factsFor(k).every((f) => fact(f).get.length > 10));
  });
  it("knows the kind of place", () => {
    assert.equal(kindOf("other", "clinic"), "clinic"); assert.equal(kindOf("retail", "shop"), "shop"); assert.equal(kindOf("villa", "family_home"), "home"); assert.equal(kindOf("other", "government"), "office");
  });
});

describe("the studio's own rates", () => {
  it("reads the units people write", () => {
    for (const [u, k] of [["SQM", "m²"], ["m2", "m²"], ["RM", "m"], ["Lm", "m"], ["Nos", "no."], ["pcs", "no."], ["LS", "job"], ["Lump sum", "job"], ["sq.ft", "sq ft"]] as const) assert.equal(unitKind(u), k, u);
    assert.equal(unitKind("litre"), null);
  });
  it("takes the rate for this work and leaves its neighbours", () => {
    const rates = ratesFor(own([["Gypsum partition 100 mm, insulated", "sqm", 100], ["Paint to new gypsum partitions", "sqm", 20], ["Removal of gypsum partition", "sqm", 40], ["Gypsum partition 100 mm, moisture resistant", "sqm", 120], ["Gypsum partition, by the metre", "m", 300], ["Paint to existing walls", "sqm", 15]]), [], {}, "mid");
    assert.deepEqual(rates.partition.map((r) => r.priceFils), [10_000]);
    assert.equal(rates["partition-wet"][0].priceFils, 12_000);
    assert.equal(rates["paint-new"][0].priceFils, 2_000);
    assert.equal(rates["paint-old"][0].priceFils, 1_500);
  });
  it("follows the client's price level, and what was chosen before", () => {
    const list = own([["Carpet tiles A", "sqm", 90], ["Carpet tiles B", "sqm", 130], ["Carpet tiles C", "sqm", 210]]);
    assert.deepEqual((["budget", "mid", "premium"] as const).map((l) => ratesFor(list, [], {}, l).carpet[0].priceFils), [9_000, 13_000, 21_000]);
    assert.equal(ratesFor(list, [], { carpet: "p0" }, "premium").carpet[0].priceFils, 9_000);
  });
  it("puts the library's guide price last, made from material and work", () => {
    const lib = own([["Emulsion", "sqm", 25], ["Interior painting", "sqm", 15]]).map((p, n) => ({ ...p, code: ["PNT-EMU", "SRV-INTERIOR-PAINTING"][n] }));
    const one = ratesFor([], lib, {}, "mid")["paint-new"];
    assert.deepEqual([one.length, one[0].priceFils, one[0].library, one[0].ids.length], [1, 4_000, true, 2]);
    assert.equal(ratesFor([], lib.slice(0, 1), {}, "mid")["paint-new"], undefined, "never half of the work");
    const day = ratesFor([], [{ ...lib[0], code: "LAB-SUP", unit: "day", priceFils: 60_000 }], {}, "mid").supervisor[0];
    assert.deepEqual([day.times, day.priceFils], [26, 1_560_000]);
  });
  it("doesn't take a rate in another unit", () => { const row = ROWS.find((r) => r.key === "carpet")!; assert.equal(fit(row, { name: "Carpet tiles", unit: "box" }), null); assert.notEqual(fit(row, { name: "Carpet tiles", unit: "m2" }), null); });
  it("leaves a rate of zero alone", () => assert.deepEqual(ratesFor([{ ...own([["Carpet tiles", "sqm", 0]])[0] }], [], {}, "mid"), {}));
  it("finds the same thing at two prices", () => {
    const r = (name: string, price: number): Rate => ({ ids: [name], times: 1, name, unit: "m", costFils: 0, priceFils: price, library: false });
    const a = r("Skirting PVC (first rate)", 20);
    assert.equal(twoPrices([a, r("Skirting, PVC (second rate)", 30)], a)!.priceFils, 30);
    assert.equal(twoPrices([a, r("Skirting MDF", 25)], a), null);
  });
  it("still finds everything in a library with every item", () => assert.ok(starterProducts(45).length > 100));
});

it("says how much of the price is known, and what to find out first", () => {
  const lines = linesFor(office, { sqft: 3000 }).slice(0, 40).map((line) => ({ line, fils: 100, own: false, counted: false }));
  const some = surety(lines);
  assert.ok(some.known < 100 && some.next[0].fils >= some.next.at(-1)!.fils && !some.next.some((n) => n.key === "sqft"));
  assert.deepEqual(surety(lines.map((l) => ({ ...l, counted: true }))), { own: 0, known: 100, next: [] });
  assert.deepEqual(surety([]), { own: 0, known: 0, next: [] });
});

// On a quotation ---------------------------------------------------------------------------------

const tag = `boq-${Date.now()}`;
const people: string[] = [];
const A = {} as Record<Role, Actor>;
let studio: typeof studios.$inferSelect, other: Actor, client: string;
const no = (p: Promise<unknown>, m: RegExp) => assert.rejects(p, m);
const person = async (studioId: string, role: Role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${studioId.slice(0, 4)}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
  people.push(u.id);
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name: role, role };
};
const jobFor = async (set: Partial<typeof leads.$inferInsert> = {}) => {
  const [lead] = await db.insert(leads).values({ studioId: studio.id, clientId: client, title: "Office", projectType: "office", scope: "full_fit_out", areaSqft: 3000, community: "Jebel Ali Free Zone", stage: "design", ownerId: A.salesperson.userId, ...set }).returning();
  return { lead, id: await svc.requestQuote(A.salesperson, lead.id, { brief: null, neededOn: null }) };
};
const seen = async (id: string) => (await db.select().from(quotations).where(eq(quotations.id, id)))[0].updatedAt.toISOString();
const linesAt = (id: string) => db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(quotationLines.position);
const input = (set: Partial<BoqInput> = {}): BoqInput => ({ ...office, given: {}, counted: {}, left: [], picks: {}, typed: {}, ask: false, ...set });

before(async () => {
  [studio] = await db.insert(studios).values({ name: `${tag} A` }).returning();
  const [b] = await db.insert(studios).values({ name: `${tag} B` }).returning();
  await db.insert(studioSettings).values([{ studioId: studio.id }, { studioId: b.id }]);
  for (const r of ["owner", "salesperson", "estimator", "surveyor"] as Role[]) A[r] = await person(studio.id, r);
  other = await person(b.id, "owner");
  client = (await db.insert(clients).values({ studioId: studio.id, name: "Client" }).returning())[0].id;
  const lib = [...libraryProducts(45)].filter((p) => ["PNT-EMU", "SRV-INTERIOR-PAINTING", "LAB-SUP", "SRV-SPRINKLER-RELOCATION", "CLG-TIL", "SRV-GYPSUM-CEILING-INSTALLATION"].includes(p.code));
  await db.insert(products).values([...lib, ...([["Gypsum partition 100 mm, insulated", "sqm", 100], ["Carpet tiles A", "sqm", 90], ["Carpet tiles B", "sqm", 130], ["Carpet tiles C", "sqm", 210], ["Workstation, 1400", "Nos", 1000]] as const).map(([name, unit, price], n) => ({ code: `OWN-${n}`, name, unit, trade: "other" as const, costFils: price * 80, priceFils: price * 100 }))].map((p) => ({ ...p, studioId: studio.id })));
});
after(async () => {
  await db.delete(studios).where(inArray(studios.name, [`${tag} A`, `${tag} B`]));
  await db.delete(users).where(inArray(users.id, people));
  await db.$client.end();
});

it("is only for people who price, in their own studio", async () => {
  const { id } = await jobFor();
  for (const who of [A.salesperson, A.surveyor]) { await no(boqFor(who, id), /role/); await no(addBoq(who, id, "", input()), /role/); }
  assert.equal(await boqFor(other, id), null);
  await no(addBoq(other, id, await seen(id), input()), /can't be edited/);
});

it("fills the quotation, hides it from sales, and says what is still assumed", async () => {
  const { id, lead } = await jobFor();
  const page = (await boqFor(A.estimator, id))!;
  assert.deepEqual([page.start.kind, page.start.authority, page.hints.sqft!.sure, page.rates.carpet[0].name, page.rates["paint-new"][0].library], ["office", "trakhees", false, "Carpet tiles A", true]);
  const r = await addBoq(A.estimator, id, await seen(id), input({ given: { rooms: 4 }, counted: { desk: 22 }, left: ["paint-old"], picks: { carpet: page.rates.carpet.find((x) => x.name.endsWith("C"))!.ids.join() }, typed: { "exit": { costFils: 20_000, priceFils: 40_000 } }, ask: true }));
  const lines = await linesAt(id);
  assert.equal(lines.length, r.lines);
  const get = (key: string) => lines.filter((l) => l.boqKey === key);
  assert.deepEqual([get("desk")[0].quantity, get("carpet")[0].name, get("carpet")[0].room, get("paint-old").length, get("paint-new").length, get("exit")[0].priceFils], [22, "Carpet tiles C", "Flooring", 0, 2, 40_000]);
  assert.equal(get("supervisor")[0].unit, "day");
  assert.equal(get("supervisor")[0].quantity % 26, 0);
  assert.ok(get("paint-new").some((l) => l.labour) && get("paint-new").some((l) => !l.labour), "material is bought, work is planned");
  assert.deepEqual(lines.map((l) => l.position), lines.map((_, n) => n));
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  assert.equal(q.status, "requested");
  assert.ok(q.draft!.ask[0].startsWith("Find out first:") && q.draft!.ask.some((a) => /guide prices/.test(a)) && q.draft!.ask.some((a) => /have no rate and were left out: /.test(a)));
  assert.equal(q.draft!.lines.find((l) => l.name.startsWith("Workstation"))!.why, "Counted by hand");
  const sales = { studio, role: "salesperson", user: { id: A.salesperson.userId } } as unknown as StudioContext;
  assert.equal((await getQuote(sales, id))!.lines.length, 0);
  // What the measurer gets holds no money.
  const [task] = await db.select().from(tasks).where(and(eq(tasks.leadId, lead.id), eq(tasks.autoKey, `boq:${lead.id}`)));
  assert.equal(task.assigneeId, A.surveyor.userId);
  assert.ok(task.note!.split("\n").length > 2 && !/AED|\d{4}/.test(task.note!));
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, A.surveyor.userId))).some((n) => n.title.startsWith("Find the missing")));
  // The rates chosen here are the first ones next time.
  const again = (await boqFor(A.owner, (await jobFor()).id))!;
  assert.deepEqual([again.rates.carpet[0].name, again.rates.exit[0].priceFils], ["Carpet tiles C", 40_000]);
  const back = (await boqFor(A.owner, id))!;
  assert.ok(back.again && back.start.counted.desk === 22 && back.picked.carpet === page.rates.carpet.find((x) => x.name.endsWith("C"))!.ids.join());
});

it("replaces its own rows, leaves the rest, and refuses an old page", async () => {
  const { id } = await jobFor();
  const at = await seen(id);
  await addBoq(A.estimator, id, at, input());
  await no(addBoq(A.owner, id, at, input()), /Someone else changed/);
  const first = await linesAt(id);
  await db.insert(quotationLines).values({ quotationId: id, position: 900, name: "My own line", unit: "pcs", quantity: 1, costFils: 100, priceFils: 200 });
  await addBoq(A.estimator, id, await seen(id), input({ given: { people: 10 } }));
  const next = await linesAt(id);
  assert.equal(next.length, first.length + 1, "nothing is in twice");
  assert.equal(next[0].name, "My own line");
  assert.equal(next.find((l) => l.boqKey === "desk")!.quantity, 10);
  // Saving in the editor keeps where a line came from, and a new version takes it along.
  const line = (l: (typeof next)[number]) => ({ boqKey: l.boqKey, productId: l.productId, room: l.room, name: l.name, spec: l.spec, trade: l.trade, labour: l.labour, optional: l.optional, unit: l.unit, quantity: l.quantity, costFils: l.costFils, priceFils: l.priceFils });
  await svc.saveQuote(A.estimator, id, await seen(id), { discountPct: 0, validUntil: null, paymentTerms: null, notes: null, lines: next.map(line) });
  await svc.submitQuote(A.estimator, id);
  assert.equal(await boqFor(A.estimator, id), null, "a finished quotation is closed");
  await db.update(quotations).set({ status: "ready" }).where(eq(quotations.id, id));
  const v2 = await svc.reviseQuote(A.salesperson, id);
  const page = (await boqFor(A.estimator, v2))!;
  assert.deepEqual([page.again, page.stays, page.start.given.people], [true, 1, 10]);
});

it("takes the place of an untouched first draft's works, not of its furniture", async () => {
  const { id } = await jobFor();
  await draftQuote(A.estimator, id);
  assert.ok((await linesAt(id)).some((l) => l.room === "Whole job"));
  await addBoq(A.estimator, id, await seen(id), input());
  assert.equal((await linesAt(id)).filter((l) => l.room === "Whole job").length, 0);
});

it("believes a measured site, and not a few rooms of a big one", async () => {
  const measure = async (areaSqft: number) => {
    const { id, lead } = await jobFor({ areaSqft });
    const [s] = await db.insert(surveys).values({ leadId: lead.id, studioId: studio.id }).onConflictDoUpdate({ target: surveys.leadId, set: { leadId: lead.id } }).returning();
    await db.insert(surveyRooms).values({ surveyId: s.id, position: 0, name: "Hall", kind: "openoffice", w: 10_000, w2: 10_000, d: 8_000, d2: 8_000, h: 2_900, h2: 2_900, doors: 1, windows: 0 });
    return (await boqFor(A.estimator, id))!.hints;
  };
  const all = await measure(900);
  assert.deepEqual([all.sqft!.n, all.sqft!.sure, all.ceil!.n, all.walls!.n], [861, true, 2.9, 103]);
  assert.equal((await measure(9000)).sqft!.sure, false);
});

it("refuses an empty list, and never remembers a product of another studio", async () => {
  const { id } = await jobFor({ areaSqft: null });
  await no(addBoq(A.estimator, id, await seen(id), input()), /floor area/);
  await no(addBoq(A.estimator, id, await seen(id), input({ given: { sqft: 500 }, picks: { carpet: "00000000-0000-4000-8000-000000000000" } })), /has changed/);
  const kept = await db.select().from(boqRates).innerJoin(products, eq(products.id, boqRates.productId)).where(eq(boqRates.studioId, studio.id));
  assert.ok(kept.length && kept.every((k) => k.products.studioId === studio.id));
});

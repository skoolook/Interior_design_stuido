/** Questions about how good suppliers are: understood in many wordings, answered from their real scores, and only for those who see costs. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, studios, supplierRatings, suppliers, users } from "@/db/schema";
import { understand, type Who } from "@/lib/ask";
import { answer } from "@/lib/ask-service";
import { vendorsIn } from "@/lib/ask-vendor";
import type { StudioContext } from "@/lib/auth";
import { moves } from "@/lib/vendor-rating";

const V = [{ id: "tiles", name: "Sample Tiles Co" }, { id: "noor", name: "Al Noor Trading LLC" }, { id: "stone", name: "Al Noor Stone Works" }, { id: "omar", name: "Omar Trading" }];
const who: Who = { me: "me", sells: true, clock: "10:00", vendors: V, buys: { orders: [{ id: "o", number: "PO-0001", supplier: "Sample Tiles Co", supplierId: "tiles" }], rfqs: [{ id: "r", number: "RFQ-0001", title: "Marble", suppliers: V.slice(0, 2).map((v) => ({ ...v, quoted: true })), items: ["Marble slab"] }] }, people: [{ id: "me", name: "Sara" }, { id: "p", name: "Omar Aziz" }], leads: [{ id: "1", client: "Meadow Villa", title: "Meadow Villa, Dubai", stage: "won" }] };
const read = (s: string) => { const i = understand(s, "2026-12-24", who); return i.do !== "vendors" ? i.do : "one" in i.ask ? i.ask.one.join("+") : [i.ask.list, i.ask.trade].filter(Boolean).join(" "); };

it("knows who and what is asked about", () => {
  const want: Record<string, string[]> = {
    preferred: ["Who are my preferred vendors?", "show me the preferred suppliers", "Which suppliers are preferred?"],
    careful: ["Which vendors should I avoid?", "Which suppliers are on watch?", "Who is our worst supplier?", "Which vendors should we stop using?"],
    moved: ["Which vendor scores dropped?", "Whose supplier score changed?", "Which suppliers improved?"],
    best: ["Which supplier is the best?", "Show the vendor ratings", "Rank our suppliers", "Evaluate all vendors", "Who is the most reliable supplier?"], "best joinery": ["Best supplier for joinery"],
    "best lighting": ["Who is the best lighting supplier?"], "preferred flooring": ["Who are the preferred suppliers for flooring?"], "best stone_tile": ["Which tile vendor is the most reliable?"],
    tiles: ["How is Sample Tiles doing?", "Why did Sample Tiles' score drop?", "Can we trust Sample Tiles?", "Tell me about Sample Tiles Co", "Should I buy from Sample Tiles?", "Is Sample Tiles reliable?"],
    noor: ["What is the score of Al Noor?"], stone: ["How good is Al Noor Stone?"], omar: ["Is Omar Trading reliable?"], "tiles+noor": ["Compare Sample Tiles and Al Noor"],
  };
  for (const [w, qs] of Object.entries(want)) for (const q of qs) assert.equal(read(q), w, q);
});
it("leaves orders, quotes, clients and colleagues to what was there before", () => {
  for (const [q, w] of [["How is Omar doing?", "review"], ["How is Meadow Villa going?", "how"], ["Compare the quotes for marble", "compare"], ["Ask Sample Tiles if they can deliver on Sunday", "askSupplier"], ["Call the best supplier on Monday", "task"], ["Which orders are late?", "fact"], ["What do we owe suppliers?", "fact"], ["Which suppliers haven't answered?", "fact"], ["Award the marble to Sample Tiles", "award"]] as const) assert.equal(read(q), w, q);
  assert.deepEqual(vendorsIn("are tiles expensive", V), []);
  assert.deepEqual(vendorsIn("the noor order", V), []);
});
it("finds the score before this one", () => {
  assert.equal(moves([{ day: "a", points: 80 }, { day: "b", points: 71 }], 71)?.points, 80);
  assert.equal(moves([{ day: "a", points: 71 }], 71), null);
  assert.equal(moves([{ day: "a", points: 71 }], null), null);
});

const tag = `av-${Date.now()}`, made: string[] = [];
let S: typeof studios.$inferSelect, far: typeof studios.$inferSelect;
const ctx = (role: string) => ({ studio: S, role, user: { id: made[0], name: "Olga", email: "o@example.test" }, studios: [] }) as unknown as StudioContext;
before(async () => {
  [S, far] = await db.insert(studios).values([{ name: tag, slug: tag }, { name: `${tag}2`, slug: `${tag}2` }] as never).returning();
  const [u] = await db.insert(users).values({ name: "Olga", email: `${tag}@example.test`, passwordHash: "x" } as never).returning();
  made.push(u.id);
  await db.insert(memberships).values({ userId: u.id, studioId: S.id, role: "owner" });
  await db.insert(suppliers).values([{ studioId: S.id, name: "Zenith Doors LLC", trades: ["joinery"], prefer: true, preferWhy: "Never late", preferBy: "Olga" }, { studioId: S.id, name: "Rusty Hinges", trades: ["joinery"], prefer: false, preferWhy: "Broke the lift", preferBy: "Olga" }, { studioId: far.id, name: "Hidden Rival", trades: ["joinery"], prefer: true }] as never);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, far.id]));
  await db.delete(users).where(inArray(users.id, made));
  await db.$client.end();
});
it("answers from this studio's own suppliers", async () => {
  const say = async (q: string, role = "owner") => { const r = await answer(ctx(role), q); return [r.say, r.detail, ...(r.rows ?? []).map((x) => `${x.title} ${x.detail}`)].filter(Boolean).join(" | "); };
  assert.match(await say("Who are my preferred vendors?"), /^1 preferred supplier: Zenith Doors LLC/);
  assert.match(await say("Which vendors should I avoid?"), /^1 supplier to be careful with: Rusty Hinges/);
  assert.match(await say("Who are the preferred suppliers for lighting?"), /no supplier for lighting/);
  assert.match(await say("Tell me about Rusty Hinges"), /avoid \| Olga chose this: Broke the lift/);
  assert.match(await say("Is Zenith Doors reliable?"), /Zenith Doors LLC: no score yet, preferred/);
  assert.match(await say("Which vendor scores dropped?"), /No supplier's score has changed/);
  assert.doesNotMatch(await say("Rank our suppliers"), /Hidden Rival/);
  assert.doesNotMatch(await say("Tell me about Hidden Rival"), /preferred/);
  for (const role of ["salesperson", "sales_coordinator", "surveyor"]) for (const q of ["Who are my preferred vendors?", "Tell me about Rusty Hinges", "Which vendors should I avoid?"]) assert.doesNotMatch(await say(q, role), /Zenith|lift|\bavoid \|/, `${role}: ${q}`);
  assert.equal((await db.select().from(supplierRatings).where(eq(supplierRatings.studioId, S.id))).length, 0, "asking changes nothing");
});

/** What the assistant brings up by itself, and what it offers after an answer. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { understand, type Who } from "@/lib/ask";
import { NEXTS, nextAfter, notice, type Seen } from "@/lib/next";

const D = "2027-01-04";
const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Sara" }], leads: [{ id: "1", client: "Noor Haddad", title: "Palm", stage: "new" }], buys: { orders: [{ id: "o", number: "PO-9", supplier: "Coral Tiles", supplierId: "s" }], rfqs: [] } };
const none: Seen = { today: D, unpaid: [], jobs: [], orders: [], quotes: [], leads: [], ready: null };

it("offers only what it can answer", () => {
  for (const n of Object.values(NEXTS)) { const i = understand(n.ask, D, who); assert.notEqual(i.do, "none", n.ask); assert.ok(["show", "fact", "track", "offer", "chase", "shift", "vendors"].includes(i.do), `${n.ask} is ${i.do}`); }
  const all = { team: true, money: true, buys: true, sells: true }, few = { team: false, money: false, buys: false, sells: false };
  assert.deepEqual(nextAfter({ do: "show", what: "company" }, all).map((n) => n.ask), ["Get the team on track", "Who is off track?", "Who hasn't paid?"]);
  assert.deepEqual(nextAfter({ do: "show", what: "company" }, few), []);
  assert.deepEqual(nextAfter({ do: "none" }, all), []);
});
it("brings up what costs most, with the reason and one step", () => {
  assert.deepEqual(notice(none), []);
  const seen = notice({
    today: D, ready: { n: 2, first: "Approve PO-1" }, leads: [{ client: "Noor Haddad", href: "/a" }],
    unpaid: [{ client: "Cove", fils: 100_000, dueOn: "2026-12-20", href: "/b" }, { client: "Atlas", fils: 200_000, dueOn: "2026-12-01", href: "/c" }],
    jobs: [{ title: "Palm", progress: 30, planned: 55, blocker: "No permit", href: "/d" }], quotes: [{ client: "Noor Haddad", number: "Q1", fils: 5_000_000, sentOn: "2026-12-20", href: "/e" }],
    orders: [{ number: "PO-9", supplier: "Coral Tiles", say: "It should have arrived on 1 Jan", act: "Get a new date today.", href: "/f" }],
  });
  assert.deepEqual(seen.map((x) => x.say), ["AED 3,000 from clients is overdue", "Palm is behind its programme", "Order PO-9 from Coral Tiles is at risk", "1 new lead without a first call", "AED 50,000 in quotations has no answer yet", "2 things are ready for your yes"]);
  assert.match(seen[0].why, /^Atlas has waited longest: AED 2,000, due 1 Dec.* 1 more payment is late\.$/);
  assert.match(seen[1].why, /30% is done and 55% was planned\. Held up: No permit\./);
  assert.deepEqual(understand(seen[2].next!.ask, D, who), { do: "askSupplier", supplierId: "s", name: "Coral Tiles", body: "Please confirm the delivery day of PO-9." });
  const call = understand(seen[3].next!.ask, D, who); assert.ok(call.do === "task" && call.call && call.lead?.leadId === "1" && call.dueOn === D);
});

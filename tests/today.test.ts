import assert from "node:assert/strict";
import { it } from "node:test";
import { greeting, tasksFor, weekOf } from "@/lib/today";

const lead = {
  id: "l", title: "Villa", clientName: "Noor", phone: "+971 4 000 0000", stage: "new" as const, score: 90, budgetMaxAed: 1_000_000,
  ownerId: "me", createdAt: new Date(), assignedAt: null, firstContactAt: null,
};
const order = { id: "o", number: "PO-1", supplier: "Tiles", status: "sent" as const, netFils: 100_000, open: true, due: "2027-01-10", daysLate: 0 };
const bill = { id: "b", poId: "o", invoiceNo: "I-1", supplier: "Tiles", status: "approved", dueOn: "2027-01-12", netFils: 100, vatFils: 5, findings: [] };
const base = { me: { id: "me", role: "owner" as const }, minutes: 15, leads: [], orders: [], bills: [], today: "2027-01-10" };
const kinds = (i: Partial<Parameters<typeof tasksFor>[0]>) => tasksFor({ ...base, ...i }).map((t) => t.kind);

it("puts late work first", () => {
  const tasks = tasksFor({ ...base, leads: [lead], orders: [{ ...order, daysLate: 3 }] });
  assert.deepEqual(tasks.map((t) => [t.kind, t.late]), [["chase", true], ["call", false]]);
});

it("shows a colleague's lead only once it is late", () => {
  assert.deepEqual(kinds({ leads: [{ ...lead, ownerId: "x" }] }), []);
  assert.deepEqual(kinds({ leads: [{ ...lead, ownerId: "x", createdAt: new Date(Date.now() - 3_600_000) }] }), ["call"]);
  assert.deepEqual(kinds({ leads: [{ ...lead, firstContactAt: new Date() }] }), []);
});

it("gives each role only its own work, and no prices to site staff", () => {
  const all = { leads: [lead], orders: [order, { ...order, id: "p", status: "pending_approval" as const, open: false }], bills: [bill] };
  const site = tasksFor({ ...base, ...all, me: { id: "me", role: "surveyor" } });
  assert.deepEqual(site.map((t) => t.kind), ["receive"]);
  assert.ok(!JSON.stringify(site).includes("AED"));
  assert.deepEqual(kinds({ ...all, me: { id: "me", role: "salesperson" } }), ["call"]);
});

it("sorts bills into check, approve and pay", () => {
  assert.deepEqual(kinds({ bills: [bill] }), ["pay"]);
  assert.deepEqual(kinds({ bills: [{ ...bill, dueOn: "2027-03-01" }, { ...bill, status: "paid" }] }), []);
  assert.deepEqual(kinds({ bills: [{ ...bill, status: "pending" }] }), ["approve"]);
  assert.deepEqual(kinds({ bills: [{ ...bill, findings: [{ level: "high", text: "Twice" }] }] }), ["review"]);
});

it("knows the week and the time of day in Dubai", () => {
  assert.deepEqual([weekOf("2026-12-27")[0], weekOf("2026-12-28")[0], weekOf("2026-12-27")[6]], ["2026-12-21", "2026-12-28", "2026-12-27"]);
  assert.equal(greeting(new Date("2027-01-01T03:00:00Z")), "Good morning");
  assert.equal(greeting(new Date("2027-01-01T10:00:00Z")), "Good afternoon");
  assert.equal(greeting(new Date("2027-01-01T20:00:00Z")), "Good evening");
});

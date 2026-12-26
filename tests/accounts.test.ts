import assert from "node:assert/strict";
import { it } from "node:test";
import { auditBill, plainNumber } from "@/lib/audit";
import { inputVat, journal, quarterOf, type LedgerBill } from "@/lib/ledger";

const bill = {
  id: "1", invoiceNo: "INV-0042", invoicedOn: "2027-01-10", dueOn: "2027-02-10", netFils: 100_000, vatFils: 5_000,
  status: "pending" as const, poId: "p", createdAt: new Date("2027-01-10"), createdById: "a", decidedById: null,
};
const clean = {
  bill, po: { netFils: 100_000, subtotalFils: 100_000, advancePct: 0, vatPct: 5, approvedOn: "2027-01-01" },
  supplier: { trn: "100000000000003", licenceExpiry: "2028-01-01" }, acceptedFils: 100_000, hasScan: true, others: [], today: "2027-01-15",
};
const codes = (i: Partial<Parameters<typeof auditBill>[0]>) => auditBill({ ...clean, ...i }).map((f) => f.code);

it("passes a clean bill", () => assert.deepEqual(codes({}), []));

it("reads bill numbers however they are written", () => {
  for (const n of ["inv 42", "INV42", "Inv/0042"]) assert.equal(plainNumber(n), plainNumber("INV-0042"));
  assert.notEqual(plainNumber("INV-420"), plainNumber("INV-42"));
  assert.notEqual(plainNumber("INV-10042"), plainNumber("INV-42"));
  assert.notEqual(plainNumber("٤٢"), plainNumber("٤٣"));
});

it("finds each kind of problem", () => {
  const other = { ...bill, id: "2", poId: "q", invoiceNo: "INV 42" };
  assert.deepEqual(codes({ others: [other] }), ["duplicate"]);
  assert.deepEqual(codes({ others: [{ ...other, invoiceNo: "X-9" }] }), ["same_amount"]);
  assert.deepEqual(codes({ others: [{ ...other, invoiceNo: "X-9", invoicedOn: "2026-06-01" }] }), []);
  assert.deepEqual(codes({ acceptedFils: 50_000 }), ["ahead_of_goods"]);
  assert.deepEqual(codes({ bill: { ...bill, vatFils: 9_000 } }), ["vat"]);
  assert.deepEqual(codes({ supplier: { trn: null, licenceExpiry: "2027-01-01" } }), ["no_trn", "licence"]);
  assert.deepEqual(codes({ bill: { ...bill, status: "approved" as const, decidedById: "a" } }), ["self_approved"]);
  assert.deepEqual(codes({ bill: { ...bill, invoicedOn: "2026-12-20" } }), ["before_order"]);
  assert.deepEqual(codes({ today: "2027-03-01", hasScan: false }), ["overdue", "no_scan"]);
});

it("blames the later of two settled bills for going over the order", () => {
  const first = { ...bill, id: "0", invoiceNo: "A-1", netFils: 60_000, status: "paid" as const, createdAt: new Date("2027-01-02") };
  const second = { ...bill, status: "approved" as const, decidedById: "b" };
  assert.deepEqual(codes({ bill: second, others: [first] }), ["over_order"]);
  assert.deepEqual(codes({ bill: { ...first, vatFils: 3_000 }, others: [second] }), []);
});

it("keeps a balanced journal and counts VAT once approved", () => {
  const b: LedgerBill = {
    invoiceNo: "1", supplier: "S", job: "J", poNumber: "PO-1", invoicedOn: "2027-03-31", paidOn: "2027-04-02", paymentRef: "T", netFils: 1_001, vatFils: 50, status: "paid",
  };
  const acc = { codeMaterials: "5", codeInputVat: "13", codePayables: "2", codeBank: "1", codeCosts: "6" };
  const all = [b, { ...b, status: "pending" as const }, { ...b, status: "rejected" as const }];
  const lines = journal(all, acc, { from: "2027-01-01", to: "2027-12-31" });
  assert.equal(lines.length, 5);
  assert.equal(lines.reduce((s, l) => s + l.debitFils - l.creditFils, 0), 0);
  assert.equal(lines.filter((l) => l.code === "2").reduce((s, l) => s + l.debitFils - l.creditFils, 0), 0, "paid bill leaves nothing owed");
  assert.equal(journal(all, acc, { from: "2027-04-01", to: "2027-04-30" }).length, 2, "only the payment falls in April");
  assert.deepEqual(inputVat(all), [{ quarter: "2027 Q1", count: 1, netFils: 1_001, vatFils: 50 }]);
  assert.equal(quarterOf("2027-12-01"), "2027 Q4");
});

import assert from "node:assert/strict";
import { it } from "node:test";
import { combineItems, forecastJob, holdUps, itemKey, priceAlerts } from "@/lib/profit";

const job = { contractFils: 1_000_000, budgetFils: 500_000, committedFils: 0, otherCostsFils: 200_000, minMarginPct: 20, items: [] };

it("forecasts from the budget until the schedule costs more", () => {
  assert.equal(forecastJob(job).marginPct, 30);
  const over = forecastJob({ ...job, committedFils: 600_000, items: [{ left: 2, budgetRateFils: 30_000 }, { left: 1, budgetRateFils: null }, { left: 0, budgetRateFils: null }] });
  assert.equal(over.materialsFils, 660_000);
  assert.equal(over.marginPct, 14);
  assert.equal(over.belowMinimum, true);
  assert.equal(over.shortfallFils, 60_000);
  assert.equal(over.unpriced, 1);
});

it("handles a job without a contract value", () => {
  const f = forecastJob({ ...job, contractFils: 0 });
  assert.equal(f.marginPct, null);
  assert.equal(f.belowMinimum, false);
});

it("finds lines dearer than the lowest past rate, ignoring the order itself", () => {
  const line = { poId: "p1", number: "PO-1", name: "Tile ", unit: "SQM", quantity: 10, rateFils: 9_000 };
  const past = (rateFils: number, poId = "p0") => ({ key: itemKey("tile", "sqm"), rateFils, supplier: "S", poId });
  assert.equal(priceAlerts([line], [past(8_000), past(8_500)])[0].savingFils, 10_000);
  assert.deepEqual(priceAlerts([line], [past(9_000), past(1, "p1")]), []);
});

it("groups the same item across jobs only", () => {
  const i = (leadId: string, name: string, toOrder: number) => ({ leadId, name, unit: "pcs", toOrder, budgetRateFils: 100 });
  const g = combineItems([i("a", "Light", 5), i("b", "light", 7), i("a", "Tap", 1), i("a", "Tap", 1), i("b", "Door", 0), i("a", "Door", 3)]);
  assert.equal(g.length, 1);
  assert.equal(g[0].quantity, 12);
});

it("lists only what has waited too long, longest first", () => {
  const now = new Date("2027-01-10T08:00:00Z");
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const o = { supplier: "S", netFils: 1, createdAt: ago(9), submittedAt: null, approvedAt: null, sentAt: null };
  const h = holdUps(
    {
      orders: [
        { ...o, id: "1", number: "PO-1", status: "pending_approval", submittedAt: ago(2) },
        { ...o, id: "2", number: "PO-2", status: "sent", sentAt: ago(1) },
        { ...o, id: "3", number: "PO-3", status: "approved", approvedAt: ago(4) },
        { ...o, id: "4", number: "PO-4", status: "acknowledged", sentAt: ago(9) },
      ],
      rfqs: [{ id: "r", number: "RFQ-1", title: "T", ready: null }],
      invoices: [],
    },
    now,
  );
  assert.deepEqual(h.map((x) => [x.key, x.days]), [["3", 4], ["1", 2]]);
});

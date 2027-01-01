import assert from "node:assert/strict";
import { it } from "node:test";
import { codeFrom, readProducts } from "@/lib/catalogue";
import { starterProducts } from "@/lib/library";
import { defaultPlan, jobHealth } from "@/lib/execution";
import { addDays } from "@/lib/procurement";
import { byRoom, quoteTotals } from "@/lib/quotes";
import { tasksFor } from "@/lib/today";

const line = (quantity: number, costFils: number, priceFils: number, extra = {}) => ({ quantity, costFils, priceFils, optional: false, labour: false, ...extra });

it("totals a quotation: discount, VAT, margin, extras left out", () => {
  const t = quoteTotals({ discountPct: 10, vatPct: 5 }, [line(2, 30_000, 50_000), line(1, 10_000, 20_000, { labour: true }), line(5, 1, 99_999, { optional: true })]);
  assert.deepEqual([t.subtotalFils, t.discountFils, t.netFils, t.vatFils, t.totalFils], [120_000, 12_000, 108_000, 5_400, 113_400]);
  assert.deepEqual([t.materialsFils, t.labourFils, t.profitFils, t.marginPct], [60_000, 10_000, 38_000, 35.1]);
  assert.equal(quoteTotals({ discountPct: 0, vatPct: 5 }, []).marginPct, null);
  assert.equal(quoteTotals({ discountPct: 0, vatPct: 0 }, [line(1, 80_010, 100_000)]).marginPct, 19.9, "never rounds up to the minimum");
});

it("groups lines by room in the order entered", () => {
  assert.deepEqual(byRoom([{ room: "B" }, { room: "A" }, { room: "B" }, { room: null }]).map((g) => [g.room, g.rows.length]), [["B", 2], ["A", 1], ["", 1]]);
});

it("plans a job without gaps or overlaps", () => {
  for (const weeks of [0, 1, 4, 12, 40]) {
    const plan = defaultPlan("2027-01-01", weeks);
    plan.forEach((s, n) => {
      assert.ok(s.dueOn >= s.startOn);
      if (n) assert.equal(s.startOn, addDays(plan[n - 1].dueOn, 1), `${weeks} weeks`);
    });
  }
});

it("tells on track, at risk, late and done apart", () => {
  const steps = (a: number, b: number, blocker: string | null = null) => [
    { name: "a", startOn: "2027-01-01", dueOn: "2027-01-10", progress: a, blocker },
    { name: "b", startOn: "2027-01-11", dueOn: "2027-01-20", progress: b, blocker: null },
  ];
  assert.equal(jobHealth([], "2027-01-01"), null);
  assert.equal(jobHealth(steps(0, 0), "2027-01-01")!.state, "ok");
  assert.equal(jobHealth(steps(20, 0), "2027-01-09")!.state, "risk");
  assert.equal(jobHealth(steps(90, 0, "No gate pass"), "2027-01-09")!.state, "risk");
  assert.deepEqual([jobHealth(steps(90, 0), "2027-01-13")!.state, jobHealth(steps(90, 0), "2027-01-13")!.daysLate], ["late", 3]);
  assert.equal(jobHealth(steps(100, 100), "2027-03-01")!.state, "done");
  assert.equal(jobHealth(steps(100, 0), "2027-01-10")!.progress, 50);
});

it("reads price lists from other systems, columns in any order", () => {
  const odoo = 'Sales Price,Internal Reference,Name,Cost,Unit of Measure,Product Category\n"1,250.50",SOF-1,"Sofa, grey",800,Units,Furniture\n90,,Tile,,sqm,Moon rocks\n';
  const { items, errors } = readProducts(odoo);
  assert.deepEqual(errors, []);
  assert.deepEqual([items[0].name, items[0].code, items[0].costFils, items[0].priceFils], ["Sofa, grey", "SOF-1", 80_000, 125_050]);
  assert.deepEqual([items[1].code, items[1].trade, items[1].costFils], [codeFrom("Tile", "sqm"), "other", 9_000]);
});

it("skips bad rows and says why", () => {
  const { items, errors } = readProducts("Name,Cost,Width mm,Picture link\nGood,10,600,http://insecure\n,5,,\nBad,abc,,\nHuge,1,-4,\n");
  assert.equal(items.length, 1);
  assert.equal(items[0].imageUrl, null);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /^Row 2: name is missing/);
});

it("ships a starter set with unique codes that sells above cost", () => {
  const all = starterProducts(45);
  assert.ok(all.length > 1_000);
  assert.equal(new Set(all.map((p) => p.code)).size, all.length);
  assert.ok(all.every((p) => p.costFils > 0 && p.priceFils > p.costFils));
});

it("puts quotations, tasks and held-up jobs on the right person's list", () => {
  const base = { stages: [], leads: [], orders: [], bills: [], today: "2027-01-10", now: new Date("2027-01-10T08:00:00Z") };
  const quote = { id: "q", number: "QT-1", client: "Noor", estimatorId: "est", leadOwnerId: "sal", neededOn: "2027-01-09" };
  const jobs = [{ id: "j", title: "Villa", steps: [{ id: "s", name: "Tiling", dueOn: "2027-02-01", progress: 10, blocker: "No tiles" }] }];
  const keys = (role: "estimator" | "salesperson" | "owner" | "surveyor", id: string, status: "requested" | "review" | "ready") =>
    tasksFor({ ...base, me: { id, role }, quotes: [{ ...quote, status }], jobs } as unknown as Parameters<typeof tasksFor>[0]).map((t) => t.kind);
  assert.deepEqual(keys("estimator", "est", "requested"), ["price"]);
  assert.deepEqual(keys("estimator", "other", "requested"), []);
  assert.deepEqual(keys("salesperson", "sal", "ready"), ["deliver"]);
  assert.deepEqual(keys("salesperson", "other", "ready"), []);
  assert.ok(keys("owner", "x", "review").includes("approve"));
  assert.deepEqual(keys("surveyor", "x", "ready"), ["unblock"]);
});

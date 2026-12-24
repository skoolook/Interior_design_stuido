import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays,
  approvalReasons,
  awardFlags,
  billableNet,
  csvCell,
  isDay,
  itemStage,
  lineTotal,
  matchInvoice,
  orderBy,
  orderQuantity,
  orderTotals,
  orderUrgency,
  parseSchedule,
  scorecard,
  today,
  toCsv,
  type AwardQuote,
} from "@/lib/procurement";
import { cleanFileName, sniffType } from "@/lib/files";

describe("money", () => {
  it("rounds each line to whole fils", () => {
    assert.equal(lineTotal(1.005, 1000), 1005);
    assert.equal(lineTotal(33.333, 1999), 66633);
    assert.equal(lineTotal(0.1 + 0.2, 1000), 300);
  });
  it("applies discount and delivery before VAT", () => {
    const t = orderTotals({ lines: [{ quantity: 10, rateFils: 10_000 }], discountFils: 5_000, deliveryFils: 15_000, vatPct: 5 });
    assert.deepEqual(t, { subtotalFils: 100_000, netFils: 110_000, vatFils: 5_500, totalFils: 115_500 });
  });
  it("adds wastage to the order quantity", () => {
    assert.equal(orderQuantity({ quantity: 42.5, wastagePct: 10 }), 46.75);
  });
});

describe("dates", () => {
  it("uses Dubai's calendar day", () => {
    assert.equal(today(new Date("2026-12-31T21:00:00Z")), "2027-01-01");
    assert.equal(today(new Date("2026-12-31T19:00:00Z")), "2026-12-31");
  });
  it("adds days across month ends and rejects impossible dates", () => {
    assert.equal(addDays("2027-02-27", 3), "2027-03-02");
    assert.equal(isDay("2027-02-30"), false);
    assert.equal(isDay("2027-02-28"), true);
  });
  it("works back from the site date to the last order date", () => {
    assert.equal(orderBy("2027-03-31", 28), "2027-02-28");
    assert.equal(orderBy(null, 28), null);
    assert.equal(orderUrgency("2027-02-28", "2027-03-01"), "late");
    assert.equal(orderUrgency("2027-02-28", "2027-02-21"), "soon");
    assert.equal(orderUrgency("2027-02-28", "2027-02-20"), "ok");
  });
});

it("works out where an item stands", () => {
  const base = { needed: 10, ordered: 0, placed: 0, delivered: 0, inOpenRfq: false };
  assert.equal(itemStage(base), "to_buy");
  assert.equal(itemStage({ ...base, inOpenRfq: true }), "quoting");
  assert.equal(itemStage({ ...base, ordered: 10 }), "preparing", "a draft isn't an order yet");
  assert.equal(itemStage({ ...base, ordered: 10, placed: 4 }), "part_ordered");
  assert.equal(itemStage({ ...base, ordered: 10, placed: 10 }), "ordered");
  assert.equal(itemStage({ ...base, ordered: 10, delivered: 1 }), "part_delivered");
  assert.equal(itemStage({ ...base, ordered: 10, delivered: 10 }), "delivered");
});

describe("approval", () => {
  const base = {
    netFils: 900_000,
    limitFils: 1_000_000,
    budgetFils: 5_000_000,
    committedFils: 0,
    licenceExpiry: null,
    todayDay: "2027-01-10",
    recentAutoFils: 0,
  };
  it("passes orders inside every limit, including exactly at one", () => {
    assert.deepEqual(approvalReasons(base), []);
    assert.deepEqual(approvalReasons({ ...base, netFils: 1_000_000, committedFils: 4_000_000 }), []);
  });
  it("flags the limit, the budget and an expired licence", () => {
    const r = approvalReasons({ ...base, netFils: 1_000_001, committedFils: 4_500_000, licenceExpiry: "2027-01-09" });
    assert.equal(r.length, 3);
  });
  it("adds up small orders to the same supplier", () => {
    assert.deepEqual(approvalReasons({ ...base, recentAutoFils: 100_000 }), []);
    assert.match(approvalReasons({ ...base, recentAutoFils: 100_001 })[0], /With other orders/);
  });
  it("ignores the budget when none is set", () => {
    assert.deepEqual(approvalReasons({ ...base, budgetFils: 0 }), []);
  });
});

describe("award", () => {
  const quotes: AwardQuote[] = [
    { id: "a", validUntil: null, rates: { x: 100, y: 200 } },
    { id: "b", validUntil: "2027-01-01", rates: { x: 90 } },
  ];
  it("needs no reason for the lowest valid rates with enough quotes", () => {
    assert.deepEqual(awardFlags({ y: "a" }, quotes, 2, "2027-01-10"), []);
  });
  it("flags too few quotes, a higher rate and an expired quote", () => {
    assert.equal(awardFlags({ y: "a" }, quotes, 3, "2027-01-10").length, 1);
    assert.equal(awardFlags({ x: "a" }, quotes, 2, "2027-01-10").length, 1);
    assert.equal(awardFlags({ x: "b" }, quotes, 2, "2027-01-10").length, 1);
  });
});

describe("three-way match", () => {
  const po = { netFils: 1_000_000, subtotalFils: 1_000_000, advancePct: 40, vatPct: 5 };
  it("lets the advance be billed first, then the balance as goods arrive", () => {
    assert.equal(billableNet(po, 0), 400_000);
    assert.equal(billableNet(po, 500_000), 700_000);
    assert.equal(billableNet(po, 1_000_000), 1_000_000);
  });
  it("passes a matching invoice", () => {
    assert.deepEqual(matchInvoice({ po, acceptedFils: 0, alreadyBilledFils: 0, netFils: 400_000, vatFils: 20_000 }), []);
  });
  it("flags billing ahead of delivery, over-billing and wrong VAT", () => {
    const m = (o: object) => matchInvoice({ po, acceptedFils: 0, alreadyBilledFils: 0, netFils: 400_000, vatFils: 20_000, ...o });
    assert.match(m({ alreadyBilledFils: 100_000 })[0], /ahead of goods/);
    assert.match(m({ acceptedFils: 1_000_000, alreadyBilledFils: 700_000 })[0], /more than the order/);
    assert.match(m({ vatFils: 0 })[0], /VAT should be/);
  });
});

it("scores suppliers only on what has happened", () => {
  const none = { dueOrders: 0, onTimeOrders: 0, acceptedQty: 0, rejectedQty: 0, rfqsClosed: 0, rfqsAnswered: 0 };
  assert.equal(scorecard(none).overall, null);
  assert.equal(scorecard({ ...none, rfqsClosed: 1, rfqsAnswered: 1 }).overall, null, "replying isn't delivering");
  assert.deepEqual(scorecard({ ...none, dueOrders: 4, onTimeOrders: 3, acceptedQty: 90, rejectedQty: 10 }), {
    onTime: 75,
    quality: 90,
    response: null,
    overall: 81,
  });
});

describe("schedule import", () => {
  it("reads an Excel paste, with a heading and thousands separators", () => {
    const { items, errors } = parseSchedule(
      "Item\tQuantity\tUnit\tTrade\tRoom\tSpecification\tBudget rate (AED)\tNeeded\tLead\n" +
        "Porcelain tile\t1,250.5\tsqm\tStone & tile\tMajlis\t60x60 matt\t85.50\t2027-03-15\t21\n" +
        "Downlight\t40\tpcs\tlighting\n",
    );
    assert.deepEqual(errors, []);
    assert.equal(items.length, 2);
    assert.deepEqual(items[0], {
      name: "Porcelain tile",
      quantity: 1250.5,
      unit: "sqm",
      trade: "stone_tile",
      room: "Majlis",
      spec: "60x60 matt",
      budgetRateFils: 8550,
      requiredOn: "2027-03-15",
      leadTimeDays: 21,
    });
  });
  it("reads quoted CSV cells", () => {
    const { items } = parseSchedule('"Sofa, 3-seat ""Milo""",2,pcs,Furniture');
    assert.equal(items[0].name, 'Sofa, 3-seat "Milo"');
  });
  it("names the row and the problem", () => {
    const { errors } = parseSchedule("Tile\tabc\t\tMasonry\t\t\t\t15/03/2027");
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^Row 1: quantity.*unit is missing.*trade.*date/);
  });
});

it("defuses spreadsheet formulas on export", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell('a"b,c'), '"a""b,c"');
  assert.equal(csvCell(-5), "-5");
  assert.ok(toCsv([["أ"]]).startsWith("\uFEFF"));
});

describe("files", () => {
  it("recognises types by content", () => {
    assert.equal(sniffType(Buffer.from("%PDF-1.7")), "application/pdf");
    assert.equal(sniffType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
    assert.equal(sniffType(Buffer.from("RIFF0000WEBPVP8 ")), "image/webp");
    assert.equal(sniffType(Buffer.from("<html><script>")), null);
    assert.equal(sniffType(Buffer.from("<svg xmlns=")), null);
  });
  it("cleans names", () => {
    assert.equal(cleanFileName("C:\\docs\\a\r\nb.pdf"), "ab.pdf");
    assert.equal(cleanFileName("  "), "file");
    assert.equal(cleanFileName(`${"x".repeat(300)}.pdf`).length, 150);
  });
});

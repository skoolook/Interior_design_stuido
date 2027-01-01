import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { isProductHead, readProducts } from "@/lib/catalogue";
import { amountIn, bothPrices, itemsToCsv, ratesIn, shortName, tradeOf } from "@/lib/price-sheet";
import { readXlsx, SheetError } from "@/lib/xlsx";

/** A small .xlsx, packed the way Excel packs it. */
function zip(files: Record<string, string>, lieAboutSize = false): ArrayBuffer {
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), packed = deflateRawSync(raw), n = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(lieAboutSize ? 10 : raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, packed); list.push(c, n); at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}
const book = (sheet: string, shared = "", hidden = "") => ({
  "xl/workbook.xml": `<workbook><sheets><sheet name="Fit &amp; out" sheetId="1" r:id="rId1"/><sheet name="Secret" state="hidden" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>`,
  "xl/sharedStrings.xml": `<sst>${shared}</sst>`,
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${sheet}</sheetData></worksheet>`, "xl/worksheets/sheet2.xml": hidden,
});

test("an Excel file is read cell by cell", async () => {
  const [s, ...more] = await readXlsx(zip(book(
    `<row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" s="4"/><c r="D2"><f>1+1</f><v>2</v></c><c r="E2" t="e"><v>#REF!</v></c><c r="AA2" t="inlineStr"><is><t>far</t></is></c></row><row r="4"><c r="B4" t="s"><v>1</v></c><c r="C4" t="str"><f>x</f><v>a&lt;b</v></c></row>`,
    `<si><r><t xml:space="preserve">Glass </t></r><r><rPr><b/></rPr><t>wall &amp; door</t></r></si><si><t>&#1586;&#x62C;</t></si>`)));
  assert.equal(more.length, 0, "hidden sheets stay out");
  assert.equal(s.name, "Fit & out");
  assert.deepEqual(s.rows[0], []);
  assert.equal(s.rows[1][0], "Glass wall & door");
  assert.equal(s.rows[1][3], "2");
  assert.equal(s.rows[1][4], "");
  assert.equal(s.rows[1][26], "far");
  assert.deepEqual(s.rows[3], ["", "زج", "a<b"]);
});

test("a file that is not Excel, is old, or unpacks without end is refused in plain words", async () => {
  await assert.rejects(readXlsx(new TextEncoder().encode("just some words, not a workbook").buffer as ArrayBuffer), SheetError);
  await assert.rejects(readXlsx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, ...Array(40).fill(0)]).buffer), /old Excel|password/);
  await assert.rejects(readXlsx(new ArrayBuffer(0)), SheetError);
  await assert.rejects(readXlsx(zip({ "word/document.xml": "<x/>" })), /isn't an Excel/);
  await assert.rejects(readXlsx(zip(book("<row/>", "a".repeat(80_000_100)), true)), /too large/);
});

const quote = [
  ["Our Studio LLC", "", "Ref"], [], ["Subject: Quotation for a sample office"],
  ["SN", "Description", "Unit", "Qty.", "U. Price", "Total (AED)"],
  ["A", "PARTITION WORKS"],
  ["1", "Supply and installation of gypsum partition 100 mm thick, both sides painted as per the drawing", "M2", "10", "111", "1110"],
  ["2", "Supply and instaltaion of :"], ["", "Swing door", "Nos", "1", "1,234.50", "Rate Only"],
  ["3", "Sound barrier above the ceiling", "M2", "4", "", "400"],
  ["4", "Moving wall", "LS", "1", "Included", ""],
  ["Sub Total Dhs.", "", "", "", "", "9999"],
  ["SN", "Description", "Unit", "Qty.", "U. Price", "Total (AED)"],
  ["B", "FLOORING WORKS"],
  ["1", "OPTION 1\nSupplying & fixing of vinyl planks\n5 years warranty", "M2", "1", "77", "77"],
  ["2", "OPTION 2\nSupplying & fixing of vinyl planks\n10 years warranty", "M2", "1", "88", "88"],
  ["3", "OPTION 2\nSupplying & fixing of vinyl planks\n10 years warranty", "M2", "1", "88", "88"],
  ["Total", "", "", "", "", "12345"], ["Terms: 50% advance", "", "", "", "500"],
];

test("the rates come out of an old quotation", () => {
  const r = ratesIn(quote)!;
  assert.equal(r.head, 4);
  assert.deepEqual(r.items.map((x) => [x.name, x.section, x.unit, x.price]), [
    ["Gypsum partition 100 mm thick, both sides painted", "Partition works", "M2", 111],
    ["Swing door", "Partition works", "Nos", 1234.5],
    ["Sound barrier above the ceiling", "Partition works", "M2", 100],
    ["Vinyl planks", "Flooring works", "M2", 77],
    ["Vinyl planks (2)", "Flooring works", "M2", 88],
  ]);
  assert.deepEqual(r.noRate, [10], "a row without a rate is counted, not guessed");
  assert.match(r.items[0].spec, /as per the drawing/);
  assert.equal(ratesIn([["Dear Sir"], ["Thank you"]]), null);
});

test("names are short and amounts are only amounts", () => {
  assert.equal(shortName("Supply & Installing of Wash Basin or equivalent with mixer").name, "Wash Basin with mixer");
  assert.equal(shortName("Paint").name, "Paint");
  assert.ok(shortName("word ".repeat(80)).name.length <= 110);
  assert.equal(amountIn("AED 1,200.5"), 1200.5);
  for (const t of ["Rate only", "", "-5", "12 x 3", "Included"]) assert.equal(amountIn(t), null);
  assert.equal(tradeOf({ name: "Carpet tiles", section: "" }), "flooring");
  assert.equal(tradeOf({ name: "Smoke detector", section: "Fire alarm" }), "mep");
});

test("the missing amount follows from the margin the studio gave", () => {
  assert.deepEqual(bothPrices({ cost: null, price: 200 }, { is: "sell", marginPct: 25 }), { cost: 150, price: 200 });
  assert.deepEqual(bothPrices({ cost: null, price: 150 }, { is: "buy", marginPct: 25 }), { cost: 150, price: 200 });
  assert.deepEqual(bothPrices({ cost: null, price: 200 }, { is: "sell", marginPct: null }), { cost: 200, price: 200 });
  assert.deepEqual(bothPrices({ cost: 10, price: 30 }, { is: "sell", marginPct: 25 }), { cost: 10, price: 30 });
});

test("what is found goes into the catalogue whole, with the same codes each time", () => {
  const items = ratesIn(quote)!.items;
  const long = { ...items[0], name: `${"Very long partition name ".repeat(4)}one` };
  const csv = itemsToCsv([...items, long, { ...long, name: `${long.name} two` }], { is: "sell", marginPct: 20 });
  const { items: products, errors } = readProducts(csv);
  assert.deepEqual(errors, []);
  assert.equal(new Set(products.map((p) => p.code)).size, 7);
  assert.equal(products[0].priceFils, 11_100);
  assert.equal(products[0].costFils, 8_880);
  assert.equal(products[0].category, "Partition works");
  assert.equal(csv, itemsToCsv([...items, long, { ...long, name: `${long.name} two` }], { is: "sell", marginPct: 20 }));
  assert.ok(isProductHead(["Internal Reference", "Name", "Sales Price", "Cost"]));
  assert.ok(!isProductHead(quote[3]));
});

/** Reading a supplier's price list. No database, so it can be unit-tested. */
import { guessShape } from "./shapes";
import { matchTrade, number, parseDelimited } from "./procurement";
import type { ProductInput } from "./studio-service";

export const PRODUCT_COLUMNS = [
  "Name", "Code", "Brand", "Specification", "Category", "Unit", "Cost (AED)", "Price (AED)", "Width mm", "Depth mm", "Height mm", "Picture link", "Reorder at", "Description", "Collection", "Show to customers",
] as const;

/** Names other systems (Odoo, Excel price lists) use for the same columns. */
const ALIASES: Record<string, keyof typeof AT> = {
  name: "name", product: "name", productname: "name", item: "name", description: "description", salesdescription: "description", collection: "category", showtocustomers: "showcase", showcase: "showcase",
  code: "code", sku: "code", internalreference: "code", reference: "code", itemcode: "code",
  brand: "brand", manufacturer: "brand",
  specification: "spec", spec: "spec",
  category: "trade", trade: "trade", productcategory: "trade",
  unit: "unit", uom: "unit", unitofmeasure: "unit",
  costaed: "cost", cost: "cost", standardprice: "cost", buyingprice: "cost",
  priceaed: "price", price: "price", salesprice: "price", listprice: "price", sellingprice: "price",
  widthmm: "width", width: "width", depthmm: "depth", depth: "depth", heightmm: "height", height: "height",
  picturelink: "image", image: "image", imageurl: "image",
  reorderat: "reorder", minimumquantity: "reorder", minquantity: "reorder",
};
const AT = { name: 0, code: 1, brand: 2, spec: 3, trade: 4, unit: 5, cost: 6, price: 7, width: 8, depth: 9, height: 10, image: 11, reorder: 12, description: 13, category: 14, showcase: 15 };
const plain = (v: string) => v.toLowerCase().replace(/^\uFEFF/, "").replace(/[^a-z]/g, "");

/** A code for a product that came without one. The same name and unit always give the same code. */
export const codeFrom = (name: string, unit: string) =>
  `${name} ${unit}`.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 80);

/** A heading row of a full product list, whose every column can be used as it is. */
export function isProductHead(row: string[]) {
  const has = new Set(row.map((h) => ALIASES[plain(h)]));
  return has.has("name") && ((has.has("cost") && has.has("price")) || (has.has("code") && (has.has("cost") || has.has("price"))));
}

export function readProducts(text: string): { items: ProductInput[]; errors: string[] } {
  const rows = parseDelimited(text);
  if (rows.length === 0) return { items: [], errors: ["There is nothing to read"] };
  // With a heading row the columns can be in any order.
  let at: Partial<Record<keyof typeof AT, number>> = AT;
  const head = rows[0].map((h) => ALIASES[plain(h)]);
  if (head.includes("name") && head.filter(Boolean).length >= 2) {
    at = {};
    head.forEach((k, n) => {
      if (k && at[k] == null) at[k] = n;
    });
    rows.shift();
  }
  const items: ProductInput[] = [];
  const errors: string[] = [];
  rows.forEach((r, idx) => {
    const v = (k: keyof typeof AT) => (at[k] == null ? "" : (r[at[k]!] ?? "")).slice(0, 2_000);
    const problems: string[] = [];
    const amount = (k: "cost" | "price") => {
      const n = v(k) ? number(v(k).replace(/^AED\s*/i, "")) : null;
      if (n != null && !(n >= 0 && n <= 1e8)) problems.push(`${k} "${v(k)}" isn't an amount`);
      return n == null ? null : Math.round(n * 100);
    };
    const size = (k: "width" | "depth" | "height") => {
      const n = v(k) ? Math.round(number(v(k))) : null;
      if (n != null && !(n > 0 && n <= 100_000)) problems.push(`${k} "${v(k)}" isn't a size in mm`);
      return n;
    };
    const name = v("name").slice(0, 300);
    const unit = v("unit").slice(0, 30) || "pcs";
    if (!name) problems.push("name is missing");
    const cost = amount("cost");
    const price = amount("price");
    if (cost == null && price == null) problems.push("there is no cost or price");
    const reorder = v("reorder") ? number(v("reorder")) : null;
    if (reorder != null && !(reorder >= 0 && reorder <= 1e9)) problems.push(`reorder level "${v("reorder")}" isn't a number`);
    const image = v("image");
    const row: ProductInput = {
      name, unit, code: v("code").slice(0, 100) || codeFrom(name, unit), brand: v("brand") || null, spec: v("spec") || null,
      // An unknown category is no reason to refuse a product.
      trade: v("trade") ? (matchTrade(v("trade")) ?? "other") : "furniture",
      labour: false, // With only one of the two, the margin shows as zero, so nobody sells below cost unnoticed.
      costFils: cost ?? price ?? 0, priceFils: price ?? cost ?? 0,
      widthMm: size("width"), depthMm: size("depth"), heightMm: size("height"),
      imageUrl: /^https:\/\/\S+$/.test(image) ? image : null, reorderAt: reorder,
      description: v("description") || null, category: (v("category") || v("trade")).slice(0, 100) || null, shape: guessShape(name), showcase: /^(y|yes|true|1)$/i.test(v("showcase")),
    };
    if (problems.length) errors.push(`Row ${idx + 1}: ${problems.join(", ")}`);
    else items.push(row);
  });
  return { items, errors };
}

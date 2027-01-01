/**
 * Finds the rates in a sheet the way studios really keep them: a price list with headings, or an old quotation with a
 * letterhead, sections and long descriptions. No database, so it can be unit-tested and runs in the browser.
 */
import type { Trade } from "@/db/schema";
import { codeFrom } from "./catalogue";
import { TRADE_LABEL, toCsv } from "./procurement";

export type SheetItem = { /** Its row in the sheet, from 1. */ row: number; name: string; spec: string; unit: string; section: string; code: string; cost: number | null; price: number | null };
export type SheetRates = { items: SheetItem[]; /** Rows that say what to do but not for how much. */ noRate: number[]; /** The heading row, from 1. */ head: number };

type Col = "name" | "spec" | "unit" | "qty" | "price" | "cost" | "total" | "code" | "section";
const HEADS: [Col, RegExp][] = [
  ["code", /^(code|item ?code|sku|ref(erence)?( ?no)?|internal reference)$/], ["total", /total|amount/], ["qty", /^(qty|quantity|quantities)\b/],
  ["cost", /^(unit )?(cost|buying price|standard price|purchase price|supplier price)/], ["price", /^(u(nit)?|sales?|selling|list)? ?(price|rate)s?\b|^rate/], ["unit", /^(unit|uom|units|unit of measure)$/],
  ["section", /^(category|section|trade|group|collection|product category)$/], ["spec", /^(spec|specification|details|remarks?|material)s?$/], ["name", /descri|particular|^(item|product|name|scope|works?)( name| of works?| description)?$/],
];
const clean = (t: string) => t.toLowerCase().replace(/\(.*?\)|\baed\b|\bdhs?\b/g, " ").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
const colOf = (t: string): Col | null => (t.length > 40 ? null : (HEADS.find(([, w]) => w.test(clean(t)))?.[0] ?? null));

/** The amount in a cell, or null for words such as "Rate only" and "Included". */
export function amountIn(text: string): number | null {
  const t = text.replace(/^(aed|dhs?\.?)\s*/i, "").replace(/\s*(aed|dhs?\.?|\/-)$/i, "").replace(/[,\s]/g, "");
  const n = /^\d+(\.\d+)?(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
  return n >= 0 && n <= 1e8 ? Math.round(n * 100) / 100 : null;
}

const DO = String.raw`(?:fabricat\w*|manufactur\w*|design|suppl(?:y|ying|ies)|provid\w*|provision|deliver\w*|inst[a-z]{3,}|erect\w*|fix(?:ing)?|execut\w*|applic\w*|applying|charges|making)`;
/** "Supply and installation of", spelled in any of the ways people spell it. */
const LEAD = new RegExp(String.raw`^${DO}(?:(?:\s*[,&/]\s*|\s+and\s+|\s+)${DO})*\s+(?:(?:of|for|the|new)\s+)*`, "i");
const OPTION = /^option\s*-?\s*[\da-z]{0,2}\s*[:.)-]?\s*(?:\n|$)/i;
const STOP = /\s*(?:\n|;|\.\s|\bas per\b|\bas required\b|\bincluding\b|\bcomplete with\b|\bwith necessary\b|\bready to\b|\(sample|\(as per|\(including|\bmake:)/i;
/** A short name for the catalogue, out of a long description. The rest becomes the specification. */
export function shortName(text: string): { name: string; spec: string } {
  const all = text.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  const body = all.replace(OPTION, "").replace(/^option\s*\d*\s*[:.)-]\s*/i, "").replace(LEAD, "").replace(/^(?:and|&)\s+/i, "").replace(/\s*\bor (?:equivalent|similar)\b/gi, "") || all;
  const cut = STOP.exec(body);
  let name = (cut && cut.index >= 8 ? body.slice(0, cut.index) : body).replace(/\n/g, " ").trim();
  if (name.length > 110) name = name.slice(0, 110).replace(/[\s,]+\S*$/, "");
  name = name.replace(/[\s,.:;–-]+$/, "").replace(/\s+(and|with|of|for|to|the)$/i, "");
  name = name.charAt(0).toUpperCase() + name.slice(1);
  const spec = all.replace(/\n/g, ". ").replace(/\.\. /g, ". ").slice(0, 2_000);
  return { name, spec: spec.toLowerCase() === name.toLowerCase() ? "" : spec };
}

const SKIP = /^(sub ?-?total|grand total|total|vat|discount|net|amount in words|note|terms|payment|validity|exclusions?|thank|regards)/i;
/** Null when no row looks like a heading with a description and a rate. */
export function ratesIn(rows: string[][]): SheetRates | null {
  let head = -1, at: Partial<Record<Col, number>> = {};
  for (let i = 0; i < Math.min(rows.length, 200) && head < 0; i++) {
    const found: typeof at = {};
    rows[i]?.forEach((t, c) => { const k = t ? colOf(t) : null; if (k && found[k] == null) found[k] = c; });
    if (found.name != null && (found.price != null || found.cost != null)) [head, at] = [i, found];
  }
  if (head < 0) return null;
  const items: SheetItem[] = [];
  const noRate: number[] = [];
  let section = "", lead = "";
  for (let i = head + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const v = (k: Col) => (at[k] == null ? "" : (r[at[k]!] ?? "").trim());
    const text = v("name") || (r.find((t) => /[a-z]{3}/i.test(t)) ?? "");
    if (!text || SKIP.test(text.trim())) continue;
    // The heading is often repeated on each page.
    if (colOf(v("name")) === "name" && (colOf(v("price")) || colOf(v("cost")))) continue;
    // A row with its own number starts a new item.
    if (at.name && r[0] && !/:\s*$/.test(text)) lead = "";
    const [qty, total] = [amountIn(v("qty")), amountIn(v("total"))];
    const cost = amountIn(v("cost")) || null;
    const price = amountIn(v("price")) || (at.price != null && qty && total ? Math.round((total / qty) * 100) / 100 : null);
    if (!price && !cost) {
      const mark = at.name ? (r[0] ?? "") : "";
      if (!v("unit") && !qty && (/^[A-Z]{1,3}[.)]?$/.test(mark) || (text.length <= 60 && text === text.toUpperCase()))) { section = title(text); lead = ""; }
      else if (!v("unit") && !qty && /:\s*$/.test(text) && text.length <= 120) lead = `${text.replace(/[\s:]+$/, "")} `.replace(LEAD, "").trim();
      else if (v("unit")) noRate.push(i + 1);
      continue;
    }
    const { name, spec } = shortName(v("name") ? (lead && text.length < 40 ? `${lead}, ${text}` : text) : text);
    items.push({ row: i + 1, name, spec: v("spec") || spec, unit: (v("unit") || "pcs").slice(0, 30), section: (v("section") || section).slice(0, 100), code: v("code").slice(0, 100), cost, price });
  }
  // The same thing at another price is kept, and says so. Exactly the same is kept once.
  const seen = new Map<string, SheetItem[]>();
  const out = items.filter((x) => {
    const key = `${x.code}|${x.name.toLowerCase()}|${x.unit.toLowerCase()}`;
    const twins = seen.get(key) ?? [];
    if (twins.some((t) => t.price === x.price && t.cost === x.cost)) return false;
    seen.set(key, [...twins, x]);
    if (twins.length) { x.name = `${x.name} (${twins.length + 1})`; if (x.code) x.code = `${x.code}-${twins.length + 1}`; }
    return true;
  });
  return { items: out, noRate, head: head + 1 };
}
const title = (t: string) => (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t).replace(/[\s:.-]+$/, "").slice(0, 100);

const TRADE_WORDS: [Trade, RegExp][] = [
  ["demolition", /demoli|strip-?out|dismantl|removal of|removing/i], ["painting", /\bpaint|emulsion|wallpaper/i], ["soft_furnishings", /blind|curtain|upholster/i],
  ["mep", /electric|socket|cable|conduit|\bdb\b|distribution board|data point|duct|\bac\b|air condition|diffuser|grill|sprinkler|smoke|fire alarm|extinguish|emergency light|exit light|plumb|drain|water (point|supply|heater)|exhaust|cctv|camera|switch|network|rack/i],
  ["lighting", /light|\blamps?\b|\bled\b/i], ["ceilings", /ceiling|bulkhead/i], ["glass_metal", /glass|glaz|steel|alumin|metal|film/i], ["partitions", /partition|gypsum|block ?work|cladding|wall panel|insulation/i],
  ["stone_tile", /tile(?!s? carpet)|porcelain|ceramic|marble|granite|quartz|water ?proof/i], ["flooring", /carpet|vinyl|\blvt\b|\bspc\b|floor|skirting|screed/i], ["sanitary", /\bw\/?c\b|basin|toilet|mixer|shower/i],
  ["furniture", /chair|desk|workstation|sofa|table/i], ["joinery", /door|cabinet|joinery|wood|counter|shel(f|ves)|wardrobe/i],
];
export const tradeOf = (x: Pick<SheetItem, "name" | "section">): Trade => (/carpet tile/i.test(x.name) ? "flooring" : (TRADE_WORDS.find(([, w]) => w.test(x.name))?.[0] ?? TRADE_WORDS.find(([, w]) => w.test(x.section))?.[0] ?? "other"));

export type Meaning = { /** What the one price in the sheet is. */ is: "sell" | "buy"; /** The profit that is usually in the selling price, as a share of it. Null when nobody has said. */ marginPct: number | null };
/** With only one of the two amounts, the other follows from the usual margin. Without that they stay equal, so nobody sells below cost unnoticed. */
export function bothPrices(x: Pick<SheetItem, "cost" | "price">, m: Meaning): { cost: number; price: number } {
  const keep = 1 - (m.marginPct ?? 0) / 100;
  const r = (n: number) => Math.round(n * 100) / 100;
  if (x.cost != null && x.price != null) return { cost: x.cost, price: x.price };
  const one = (x.price ?? x.cost)!;
  const sells = x.cost != null ? false : x.price != null && m.is === "sell";
  return sells ? { cost: r(one * keep), price: one } : { cost: one, price: r(one / keep) };
}
/** The items as the catalogue's own import format. Every item has its own code, the same one each time the file is read. */
export function itemsToCsv(items: SheetItem[], m: Meaning) {
  const used = new Set(items.flatMap((x) => (x.code ? [x.code] : [])));
  const codeOf = (x: SheetItem) => {
    if (x.code) return x.code;
    const base = codeFrom(x.name, x.unit);
    let code = base;
    for (let n = 2; used.has(code); n++) code = `${base}-${n}`;
    used.add(code);
    return code;
  };
  return toCsv([["Name", "Code", "Specification", "Category", "Collection", "Unit", "Cost (AED)", "Price (AED)"], ...items.map((x) => { const p = bothPrices(x, m); return [x.name, codeOf(x), x.spec, TRADE_LABEL[tradeOf(x)], x.section, x.unit, p.cost, p.price]; })]);
}

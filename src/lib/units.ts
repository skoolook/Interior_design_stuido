/** One way to write each unit, so that the same thing is recognised wherever it was typed. No database. */
const SAME: Record<string, string> = {};
const put = (unit: string, ...ways: string[]) => { for (const w of [unit, ...ways]) SAME[w.replace(/[^a-z0-9]/g, "")] = unit; };
put("pcs", "pc", "piece", "pieces", "no", "nos", "nr", "nrs", "number", "ea", "each", "unit", "units", "item", "items");
put("sqm", "sqmt", "sqmtr", "m2", "sm", "square metre", "square metres", "square meter", "square meters", "sq m", "sq meter", "sq mtr");
put("sq ft", "sqft", "sft", "ft2", "square feet", "square foot");
put("m", "mtr", "mtrs", "metre", "metres", "meter", "meters", "lm", "rm", "rmt", "lin m", "running metre", "running meter", "linear metre", "linear meter");
put("cum", "m3", "cbm", "cubic metre", "cubic meter");
put("kg", "kgs", "kilo", "kilos", "kilogram", "kilograms");
put("ltr", "l", "lt", "ltrs", "litre", "litres", "liter", "liters");
for (const u of ["sheet", "box", "bag", "roll", "set", "lot", "bundle", "pack", "pair", "tin", "drum", "pallet"]) put(u, `${u}s`, `${u}es`);

const known = (unit: string) => { const v = unit.toLowerCase().replace(/²/g, "2").replace(/³/g, "3").replace(/[^a-z0-9]/g, ""); return Object.hasOwn(SAME, v) ? SAME[v] : null; };
/** Are "m2" and "Sq.m", or "bag" and "bags", the same unit? */
export const unitKey = (unit: string) => known(unit) ?? unit.trim().toLowerCase();
export const sameUnit = (a: string, b: string) => unitKey(a) === unitKey(b);
/** Written the usual way: "Sq. M." becomes "sqm". A unit in its own words, such as "bags", stays. */
export function unitOf(unit: string) {
  const v = unit.trim(), k = known(v);
  return k && ["pcs", "sqm", "sq ft", "m", "cum", "kg", "ltr"].includes(k) && !/^(lm|nr)$/i.test(v) ? k : v;
}
/** "Porcelain Tile 60 x 60 cm" and "porcelain tile, 60x60cm" are one thing. */
export const nameKey = (name: string) => name.toLowerCase().normalize("NFKC").replace(/(\d)\s*[x×*]\s*(?=\d)/g, "$1x").replace(/(\d)\s+(mm|cm|m|kg|w|ltr|l)\b/g, "$1$2").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();

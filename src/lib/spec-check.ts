/**
 * Holds what a supplier offers against what was asked for: sizes, thickness, material, fire and wet rating,
 * finish, colour and codes. It only speaks up where both sides say something and it isn't the same thing.
 * No database, so it can be unit-tested.
 */
import { western } from "./digits";

import type { Say } from "./say";
export type Point = "size" | "thickness" | "material" | "finish" | "colour" | "fire" | "wet" | "slip" | "ip" | "power" | "light" | "code";
export const POINT_LABEL: Record<Point, string> = { size: "Size", thickness: "Thickness", material: "Material", finish: "Finish", colour: "Colour", fire: "Fire rating", wet: "For wet rooms", slip: "Slip rating", ip: "Protection from water", power: "Power", light: "Light colour", code: "Code" };
type Said = Partial<Record<Point, string[]>>;

const MATERIALS: [string, RegExp][] = [
  ["MDF", /\bmdf\b/], ["HDF", /\bhdf\b/], ["plywood", /\bply ?wood\b|\bply\b/], ["chipboard", /\bchip ?board\b|\bparticle ?board\b/], ["gypsum", /\bgypsum\b|\bplaster ?board\b|\bdrywall\b/], ["cement board", /\bcement board\b/],
  ["porcelain", /\bporcelain\b/], ["ceramic", /\bceramic\b/], ["marble", /\bmarble\b/], ["granite", /\bgranite\b/], ["quartz", /\bquartz\b/], ["terrazzo", /\bterrazzo\b/], ["solid surface", /\bsolid surface\b|\bcorian\b/],
  ["SPC", /\bspc\b/], ["LVT", /\blvt\b/], ["vinyl", /\bvinyl\b/], ["carpet", /\bcarpet\b/], ["parquet", /\bparquet\b|\bengineered wood\b/], ["acrylic", /\bacrylic\b/], ["laminate", /\blaminate\b|\bhpl\b/], ["melamine", /\bmelamine\b/], ["veneer", /\bveneer\b/],
  ["aluminium", /\balumin(i)?um\b/], ["stainless steel", /\bstainless\b|\bss ?(304|316)\b/], ["brass", /\bbrass\b/], ["leather", /\bleather\b/], ["fabric", /\bfabric\b/], ["velvet", /\bvelvet\b/],
];
const FINISHES: [string, RegExp][] = [["matt", /\bmatt?e?\b/], ["gloss", /\b(high )?gloss(y)?\b/], ["satin", /\bsatin\b/], ["polished", /\bpolished\b/], ["honed", /\bhoned\b/], ["textured", /\btextured\b/], ["brushed", /\bbrushed\b/], ["silk", /\bsilk\b/]];
const COLOURS = ["white", "black", "grey", "beige", "cream", "ivory", "brown", "blue", "green", "red", "yellow", "gold", "silver", "bronze", "walnut", "oak", "teak", "ash", "maple", "wenge", "charcoal", "anthracite"];
const UNIT = { mm: 1, cm: 10, m: 1000 } as const;

/** What a text says for sure about a thing. */
export function readSpec(input: string | null | undefined): Said {
  const raw = western(input ?? ""), v = ` ${raw.toLowerCase().replace(/gray/g, "grey").replace(/\s+/g, " ")} `, out: Said = {};
  const put = (p: Point, x: string) => { if (!out[p]?.includes(x)) (out[p] ??= []).push(x); };
  let rest = v;
  for (const m of v.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?(?:\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?)?(?![\d\w])/g)) {
    rest = rest.replace(m[0], " ");
    const unit = (m[6] ?? m[4] ?? m[2]) as keyof typeof UNIT | undefined;
    const sides = [[m[1], m[2]], [m[3], m[4]], [m[5], m[6]]].filter(([n]) => n).map(([n, u]) => Number(n) * UNIT[(u as keyof typeof UNIT) ?? unit ?? "mm"]);
    // Nobody makes a tile of 60 by 60 millimetres and leaves the unit out: those are centimetres.
    const big = !unit && sides.slice(0, 2).every((n) => n < 130) ? sides.map((n) => n * 10) : sides;
    const [a, b, c] = [...big].sort((x, y) => y - x);
    put("size", `${a} x ${b}${c && c > 60 ? ` x ${c}` : ""} mm`);
    if (c && c <= 60) put("thickness", `${c} mm`);
  }
  for (const m of rest.matchAll(/(?<![\d.,])(\d{1,2}(?:\.\d+)?)\s*mm\b/g)) put("thickness", `${Number(m[1])} mm`);
  for (const [name, re] of MATERIALS) if (re.test(v)) put("material", name);
  for (const [name, re] of FINISHES) if (re.test(v)) put("finish", name);
  for (const c of COLOURS) if (new RegExp(`\\b${c}\\b`).test(v)) put("colour", c);
  for (const m of v.matchAll(/\bral ?(\d{4})\b/g)) put("colour", `RAL ${m[1]}`);
  for (const m of v.matchAll(/\b(30|45|60|90|120|180) ?-?(?:min(?:ute)?s?)\b|\bfd ?(30|60|90|120)\b/g)) put("fire", `${m[1] ?? m[2]} minutes`);
  if (/\b(not|non)[ -]?fire[ -]?(rated|resistant|retardant)\b|\bwithout fire\b/.test(v)) put("fire", "not fire rated");
  else if (!out.fire && /\bfire[ -]?(rated|resist\w*|retard\w*)\b|\bfr\b/.test(v)) put("fire", "fire rated");
  if (/\bnot (water|moisture)\b|\bnon[ -]?(mr|water|moisture)\b/.test(v)) put("wet", "not for wet rooms");
  else if (/\b(mr|wbp|wr)\b|\b(moisture|water)[ -]?(resist\w*|proof)\b/.test(v)) put("wet", "for wet rooms");
  for (const m of v.matchAll(/\br ?(9|10|11|12|13)\b/g)) put("slip", `R${m[1]}`);
  for (const m of v.matchAll(/\bip ?(\d\d)\b/g)) put("ip", `IP${m[1]}`);
  for (const m of v.matchAll(/(?<![\d.])(\d{1,4}(?:\.\d)?) ?(?:w|watts?)\b/g)) put("power", `${Number(m[1])} W`);
  for (const m of v.matchAll(/\b([2-6]\d00) ?k\b/g)) put("light", `${m[1]} K`);
  // A maker's code is written in capitals with figures: "HPL-4501", "CP3010".
  for (const m of raw.matchAll(/(?<![\w-])(?=[A-Z0-9-]*\d{2})[A-Z]{1,6}-?\d[A-Z0-9-]*(?![\w])/g)) if (!/^(RAL|IP|FD|R|SS|PO|RFQ|AED|K|W|MM)-?\d+$/.test(m[0])) put("code", m[0]);
  return out;
}

const numbers = (s: string) => s.match(/\d+(\.\d+)?/g)!.map(Number);
/** Trade sizes: a sheet of 1200 by 2400 is sold as 1220 by 2440. */
const near = (a: string, b: string, by: number) => { const [x, y] = [numbers(a), numbers(b)]; return x.length === y.length ? x.every((n, i) => Math.abs(n - y[i]) <= Math.max(0.3, n * by)) : x.slice(0, 2).every((n, i) => Math.abs(n - y[i]) <= n * by); };
const fits: Partial<Record<Point, (asked: string, offered: string) => boolean>> = {
  size: (a, b) => near(a, b, 0.025), thickness: (a, b) => near(a, b, 0.03), power: (a, b) => near(a, b, 0.05),
  // More protection than asked for is fine.
  fire: (a, b) => (b === "not fire rated" ? a === b : a === "fire rated" ? true : b !== "fire rated" && numbers(b)[0] >= numbers(a)[0]),
  slip: (a, b) => numbers(b)[0] >= numbers(a)[0],
  ip: (a, b) => [0, 1].every((n) => Number(b[2 + n]) >= Number(a[2 + n])),
};
export type Differs = { point: Point; asked: string; offered: string };
export type Checked = { same: Point[]; differs: Differs[]; /** Asked for, and not a word about it from them. */ silent: Point[] };
/** Null when they said nothing about the goods: then they price what was asked for. */
export function checkOffer(asked: string, offered: string | null | undefined): Checked | null {
  const a = readSpec(asked), b = readSpec(offered);
  if (!Object.keys(b).length) return null;
  const out: Checked = { same: [], differs: [], silent: [] };
  for (const p of Object.keys(POINT_LABEL) as Point[]) {
    const [x, y] = [a[p], b[p]];
    if (!x) continue;
    if (!y) { out.silent.push(p); continue; }
    const ok = y.some((o) => x.some((w) => (fits[p] ?? ((q, r) => q === r))(w, o)));
    if (ok) out.same.push(p); else out.differs.push({ point: p, asked: x.join(" or "), offered: y.join(" or ") });
  }
  return out;
}
/** "walnut or oak": each word on its own. */
const each = (s: string, say: Say) => s.split(" or ").map((w) => say(w)).join(say(" or "));
/** In another language with `say`. English is what gets stored. */
export const differsText = (d: Differs[], say?: Say) => d.map((x) => say
  ? say("{point}: {offered} instead of {asked}", { point: say(POINT_LABEL[x.point]), offered: each(x.offered, say), asked: each(x.asked, say) })
  : `${POINT_LABEL[x.point].toLowerCase()} ${x.offered} instead of ${x.asked}`).join(", ");
/** The lines of each quote where something else is offered than was asked for. */
export function otherOffers(items: { id: string; name: string; spec: string | null }[], lines: { rfqItemId: string; note: string | null }[]): Record<string, Differs[]> {
  return Object.fromEntries(lines.flatMap((l) => {
    const i = items.find((x) => x.id === l.rfqItemId), d = i && l.note ? checkOffer(`${i.name} ${i.spec ?? ""}`, l.note)?.differs : null;
    return d?.length ? [[l.rfqItemId, d]] : [];
  }));
}

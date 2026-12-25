/** One colour in, a whole look out. Whatever colour a studio picks, text on it stays easy to read. */
import type { CSSProperties } from "react";

/** Fitwise's own colour, and what a new studio starts with. */
export const FITWISE = "#ab4727";
export const PALETTES: { name: string; hex: string }[] = [
  { name: "Terracotta", hex: FITWISE }, { name: "Ocean", hex: "#17658a" }, { name: "Berry", hex: "#a12d55" }, { name: "Violet", hex: "#6a3f96" },
  { name: "Forest", hex: "#2c6a4b" }, { name: "Lagoon", hex: "#12696c" }, { name: "Amber", hex: "#8f5a0c" }, { name: "Ink", hex: "#2a2522" },
];

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hexOf = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** So much of the second colour goes into the first. */
export const mix = (a: string, b: string, part: number) => { const [x, y] = [rgb(a), rgb(b)]; return hexOf(x.map((v, i) => v + (y[i] - v) * part) as RGB); };
const light = (hex: string) => { const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Moves a colour towards another in small steps until it stands out enough. */
const until = (from: string, to: string, against: string, ratio: number) => { let c = from; for (let n = 1; n <= 50 && contrast(c, against) < ratio; n++) c = mix(from, to, n / 50); return c; };

const IVORY = "#ebe5da";
/** Blacks and greys have no hue worth painting a wall with: they get ivory. */
const quiet = (hex: string) => { if (!/^#[0-9a-f]{6}$/i.test(hex)) return true; const c = rgb(hex), hi = Math.max(...c), lo = Math.min(...c); return hi - lo < 0.25 * Math.max(1, hi); };
/** The same hue as light as a painted wall, never muddy. */
function tint(hex: string, l: number) {
  if (quiet(hex)) return mix(IVORY, "#ffffff", (l - 0.89) * 8);
  const [r, g, b] = rgb(hex).map((v) => v / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const h = d === 0 ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const s = d === 0 ? 0 : Math.min(0.42, d / (1 - Math.abs(hi + lo - 1)));
  const f = (n: number) => { const k = (n + h * 2) % 12; return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
  return hexOf([f(0), f(8), f(4)]);
}
const NIGHT = "#1c1c1e";
export function brandOf(hex: string) {
  const base = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : FITWISE;
  const brand = until(base, "#000000", "#ffffff", 5.5);
  return {
    /** Buttons, the page one is on. White text. */
    brand, hover: mix(brand, "#000000", 0.22),
    /** Large dark cards. */
    deep: until(mix(brand, "#0c0c0d", 0.5), "#000000", "#ffffff", 13),
    /** The same buttons at night: a light fill with dark text. */
    lit: quiet(base) ? "#e9e1d3" : until(mix(base, "#ffffff", 0.6), "#ffffff", NIGHT, 8),
    /** The walls behind every page. */
    wall: tint(brand, 0.89), haze: tint(brand, 0.955),
    /** What the pictures are painted with. */
    art: mix(brand, "#ffffff", 0.12), art2: mix(brand, "#000000", 0.18), soft: mix(mix(brand, "#ffffff", 0.45), "#c9b08a", 0.25),
    /** Three colours for small tiles that go together: the brand, plum and lagoon. A black or grey brand gets clay, so nothing goes dull. */
    paint1: quiet(base) ? "#c0673f" : mix(brand, "#ffffff", 0.14), paint2: "#8a3f5c", paint3: "#2f7f8c",
  };
}
/** Screens in the way of a mashrabiya: strokes that join up at the edges of the tile. */
const SCREENS: [number, number, string][] = [
  [80, 80, "M40 14L66 40L40 66L14 40ZM21.6 21.6H58.4V58.4H21.6ZM40 0V14M40 66V80M0 40H14M66 40H80M0 0L21.6 21.6M80 0L58.4 21.6M0 80L21.6 58.4M80 80L58.4 58.4"],
  [60, 104, "M0 26L30 78L60 26ZM0 78L30 26L60 78ZM30 0V26M30 78V104M0 0V26M60 0V26M0 78V104M60 78V104"],
  [80, 80, "M0 40A40 40 0 0 1 80 40A40 40 0 0 1 0 40M40 0A40 40 0 0 1 0 40A40 40 0 0 1 40 80A40 40 0 0 1 80 40A40 40 0 0 1 40 0"],
  [80, 80, "M0 40L40 0L80 40L40 80ZM20 20H60V60H20ZM40 28L52 40L40 52L28 40ZM0 0L20 20M80 0L60 20M0 80L20 60M80 80L60 60"],
];
/** A studio's own screen. The same name always gives the same one. */
export function screenOf(name: string): string {
  let n = 7; for (const c of name.trim().toLowerCase()) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  const [w, h, d] = SCREENS[n % SCREENS.length], size = [0.8, 0.95, 1.1][(n >>> 4) % 3], line = [2, 2.6][(n >>> 8) % 2];
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * size}" height="${h * size}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="#000" stroke-width="${line}"/></svg>`)}")`;
}
export function brandStyle(hex: string, name = "Fitwise"): CSSProperties {
  return { ...Object.fromEntries(Object.entries(brandOf(hex)).map(([k, v]) => [k === "brand" || k.startsWith("paint") ? `--${k}` : `--brand-${k}`, v])), "--screen": screenOf(name) } as CSSProperties;
}

/** The colour a logo is known by: the strongest one that isn't white, grey or see-through. Null for a black and white logo. */
export function mainColour(px: Uint8ClampedArray): string | null {
  const bins = new Map<number, [number, number, number, number]>();
  let seen = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    seen++;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (hi - lo < 40 || hi < 40) continue;
    const key = (r >> 5) << 10 | (g >> 5) << 5 | (b >> 5), at = bins.get(key) ?? [0, 0, 0, 0];
    bins.set(key, [at[0] + r, at[1] + g, at[2] + b, at[3] + 1]);
  }
  const best = [...bins.values()].sort((a, b) => b[3] - a[3])[0];
  return best && best[3] > seen * 0.02 ? hexOf([best[0] / best[3], best[1] / best[3], best[2] / best[3]]) : null;
}

import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type PDFDocument, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

/** Text for the app's own PDFs, in Latin and in Arabic letters, also mixed in one line. */
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
/** A piece of Arabic: words and the spaces between them. Numbers stay outside, so they never turn round. */
const PIECES = /([\u0600-\u065f\u066a-\u06ef\u06fa-\u06ff\u0750-\u077f]+(?: +[\u0600-\u065f\u066a-\u06ef\u06fa-\u06ff\u0750-\u077f]+)*)/;
const files = new Map<string, Promise<Buffer>>();
const fileOf = (name: string) => files.get(name) ?? files.set(name, readFile(path.join(process.cwd(), "src/fonts", name))).get(name)!;

export type Type = { width: (s: string, size: number) => number; draw: (page: PDFPage, s: string, at: { x: number; y: number; size: number; color: RGB }) => void; clean: (s: string) => string };
/** Loads the Arabic letters only when a text needs them, so other letters stay small. */
export async function typeOf(doc: PDFDocument, bold: boolean, texts: (string | null | undefined)[]): Promise<Type> {
  const latin = await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  let arabic: PDFFont | null = null;
  if (texts.some((t) => t && ARABIC.test(t))) {
    doc.registerFontkit(fontkit);
    arabic = await doc.embedFont(await fileOf(bold ? "almarai-bold.ttf" : "almarai-regular.ttf"));
  }
  const inLatin = new Set(latin.getCharacterSet()), inArabic = new Set(arabic?.getCharacterSet() ?? []);
  const clean = (s: string) => [...s.normalize("NFC").replace(/\s+/g, " ")].filter((c) => { const n = c.codePointAt(0)!; return inLatin.has(n) || (ARABIC.test(c) && inArabic.has(n)); }).join("").trim();
  /** The pieces of a line from left to right. When the line starts in Arabic, the whole line reads from the right. */
  const pieces = (s: string) => {
    const all = s.split(PIECES).filter(Boolean).map((t) => ({ t, font: arabic && ARABIC.test(t) ? arabic : latin }));
    if (!ARABIC.test(s.match(/\p{L}/u)?.[0] ?? "")) return all;
    // Commas and spaces change sides together with the words around them.
    const turned = all.flatMap(({ t, font }) => t.split(/( *[,|] *|^ +| +$)/).filter(Boolean).map((x) => ({ t: /^[ ,|]+$/.test(x) ? [...x].reverse().join("") : x, font })));
    return turned.reverse();
  };
  return {
    clean,
    width: (s, size) => pieces(s).reduce((w, p) => w + p.font.widthOfTextAtSize(p.t, size), 0),
    draw: (page, s, { x, y, size, color }) => { for (const p of pieces(s)) { page.drawText(p.t, { x, y, size, font: p.font, color }); x += p.font.widthOfTextAtSize(p.t, size); } },
  };
}

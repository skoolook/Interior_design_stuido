/** Reads the cells of an Excel file (.xlsx), in the browser or on the server. Nothing is run: formulas give the value Excel saved. */

export type Sheet = { name: string; rows: string[][] };
export class SheetError extends Error {}
const MOST = 80_000_000;
const SIG = { end: 0x06054b50, entry: 0x02014b50 };

type Entry = { at: number; packed: number; size: number; method: number };
function entries(v: DataView): Map<string, Entry> {
  let end = -1;
  for (let i = v.byteLength - 22; i >= Math.max(0, v.byteLength - 22 - 65_535); i--) if (v.getUint32(i, true) === SIG.end) { end = i; break; }
  if (end < 0) throw new SheetError("This isn't an Excel file (.xlsx). Open it in Excel and save it as .xlsx.");
  const out = new Map<string, Entry>();
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && p + 46 <= v.byteLength && v.getUint32(p, true) === SIG.entry; n--) {
    const [name, extra, note] = [28, 30, 32].map((o) => v.getUint16(p + o, true));
    out.set(new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + p + 46, name)), { method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) });
    p += 46 + name + extra + note;
  }
  return out;
}

async function unpack(v: DataView, e: Entry): Promise<string> {
  if (e.size > MOST) throw new SheetError("This file is too large. Split it, or save the sheet as CSV.");
  const from = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true);
  const raw = new Uint8Array(v.buffer as ArrayBuffer, v.byteOffset + from, e.packed);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) throw new SheetError("This file is packed in a way we can't read. Save it again in Excel.");
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const text = new TextDecoder();
  let out = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + text.decode();
    // The size written in the file can lie.
    if ((size += value.length) > MOST) { await reader.cancel(); throw new SheetError("This file is too large. Split it, or save the sheet as CSV."); }
    out += text.decode(value, { stream: true });
  }
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (t: string) => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (all, k: string) => { if (k[0] !== "#") return NAMED[k.toLowerCase()]; const n = parseInt(k[1].toLowerCase() === "x" ? k.slice(2) : k.slice(1), k[1].toLowerCase() === "x" ? 16 : 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all; }).replace(/_x000D_/g, "");
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
/** All the words of a cell, without the reading aids some languages have. */
const words = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => plain(m[1])).join("");
const column = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Visible sheets only, in the order Excel shows them. Row 1 of the sheet is always rows[0]. */
export async function readXlsx(file: ArrayBuffer): Promise<Sheet[]> {
  const v = new DataView(file);
  if (file.byteLength > 4 && v.getUint32(0) === 0xd0cf11e0) throw new SheetError("This is an old Excel file (.xls), or it has a password. Open it in Excel and save it as .xlsx without a password.");
  if (file.byteLength < 22) throw new SheetError("This file is empty.");
  const zip = entries(v);
  const part = async (name: string) => { const e = zip.get(name); return e ? unpack(v, e) : ""; };
  const book = await part("xl/workbook.xml");
  if (!book) throw new SheetError("This isn't an Excel file (.xlsx). Open it in Excel and save it as .xlsx.");
  const links = new Map([...(await part("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")]));
  const shared = [...(await part("xl/sharedStrings.xml")).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => words(m[1] ?? ""));
  const out: Sheet[] = [];
  for (const [tag] of book.matchAll(/<sheet\b[^>]*>/g)) {
    const target = links.get(attr(tag, "r:id"));
    if (!target || (attr(tag, "state") ?? "visible") !== "visible") continue;
    const xml = await part(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    const rows: string[][] = [];
    let last = 0;
    for (const [, head, body] of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const n = Number(attr(head, "r") ?? last + 1);
      if (n > 200_000) break;
      last = n;
      const row: string[] = [];
      for (const [, cell, inner] of (body ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = attr(cell, "r");
        const c = at ? column(at) : row.length;
        if (c < 0 || c > 200 || !inner) continue;
        const type = attr(cell, "t");
        const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
        while (row.length < c) row.push("");
        // A formula that failed has no value worth reading.
        row[c] = (type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? words(inner) : type === "e" ? "" : plain(value)).trim();
      }
      while (rows.length < n - 1) rows.push([]);
      rows[n - 1] = row;
    }
    out.push({ name: plain(attr(tag, "name") ?? "Sheet"), rows });
  }
  return out;
}

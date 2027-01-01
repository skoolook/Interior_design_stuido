import "server-only";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { typeOf, type Type } from "./pdf-type";

/** The cover form of a material approval request, on the studio's own paper, with room for the answer and stamp. */

const A4: [number, number] = [595.28, 841.89];
const L = 48, R = A4[0] - 48;
const INK = rgb(0.09, 0.09, 0.1), SOFT = rgb(0.38, 0.38, 0.4), LINE = rgb(0.8, 0.8, 0.82);
export type FormFacts = {
  code: string; company: string; color: string; address: string | null; project: string; where: string | null; date: string; sentTo: string | null;
  name: string; spec: string | null; maker: string | null; product: string | null; place: string | null; reference: string | null; differs: string | null; sample: boolean; by: string;
  papers: { label: string; here: boolean }[];
};
const hex = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c); const n = m ? parseInt(m[1], 16) : 0x18181b; return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
function wrap(text: string, font: Type, size: number, width: number) {
  const out: string[] = [];
  let line = "";
  for (let w of text.split(" ")) {
    while (font.width(w, size) > width) { let n = w.length; while (n > 1 && font.width(w.slice(0, n), size) > width) n--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, n)); w = w.slice(n); }
    if (line && font.width(`${line} ${w}`, size) > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  return line ? [...out, line] : out;
}

export async function formPdf(f: FormFacts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Material approval request ${f.code}`);
  const said = [f.company, f.address, f.project, f.where, f.sentTo, f.name, f.spec, f.maker, f.product, f.place, f.reference, f.differs, f.by];
  const [normal, bold] = [await typeOf(doc, false, said), await typeOf(doc, true, [f.company])];
  let page: PDFPage = doc.addPage(A4), y = A4[1] - 48;
  const next = (need: number) => { if (y - need < 48) { page = doc.addPage(A4); y = A4[1] - 48; } };
  const text = (s: string, size: number, font = normal, color = INK, x = L, width = R - L) => { for (const l of wrap(font.clean(s), font, size, width)) { next(size * 1.4); font.draw(page, l, { x, y: y - size, size, color }); y -= size * 1.4; } };
  page.drawRectangle({ x: L, y: y + 8, width: 44, height: 4, color: hex(f.color) });
  text(f.company, 15, bold);
  if (f.address) text(f.address, 8.5, normal, SOFT);
  y -= 12;
  text("Material approval request", 18, bold);
  text(`${f.code}  |  ${f.date}`, 10, normal, SOFT);
  y -= 8;
  const row = (k: string, v: string | null) => {
    const lines = wrap(normal.clean(v || "") || "-", normal, 10, R - L - 150).slice(0, 14);
    next(lines.length * 14 + 8);
    normal.draw(page, k, { x: L, y: y - 11, size: 9.5, color: SOFT });
    lines.forEach((l, i) => normal.draw(page, l, { x: L + 150, y: y - 11 - i * 14, size: 10, color: INK }));
    y -= lines.length * 14 + 4;
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: LINE });
    y -= 3;
  };
  row("To", f.sentTo);
  row("Project", [f.project, f.where].filter(Boolean).join(", "));
  row("Material", f.name);
  row("Description", f.spec);
  row("Manufacturer or brand", f.maker);
  row("Product code", f.product);
  row("Where it is used", f.place);
  row("Specification or BOQ item", f.reference);
  row("Difference from the specification", f.differs || "None");
  row("Sample", f.sample ? "Attached" : "On request");
  y -= 12;
  text("Papers with this request", 11, bold);
  y -= 2;
  for (const p of f.papers) {
    next(18);
    page.drawRectangle({ x: L, y: y - 11, width: 9, height: 9, borderColor: INK, borderWidth: 0.8, color: p.here ? INK : undefined });
    normal.draw(page, `${p.label}: ${p.here ? "attached" : "to follow"}`, { x: L + 16, y: y - 10, size: 10, color: INK });
    y -= 17;
  }
  y -= 10;
  next(60);
  text(`Prepared by ${f.by}`, 10);
  y -= 22;
  page.drawLine({ start: { x: L, y }, end: { x: L + 180, y }, thickness: 0.7, color: INK });
  text("Signature and stamp", 8, normal, SOFT);
  y -= 14;
  next(150);
  const top = y;
  page.drawRectangle({ x: L, y: top - 140, width: R - L, height: 140, borderColor: INK, borderWidth: 0.8 });
  bold.draw(page, "Answer", { x: L + 12, y: top - 20, size: 11, color: INK });
  ["Approved", "Approved as noted", "Revise and send again", "Rejected"].forEach((s, n) => {
    const x = L + 12 + (n % 2) * 220, at = top - 42 - Math.floor(n / 2) * 20;
    page.drawRectangle({ x, y: at - 1, width: 10, height: 10, borderColor: INK, borderWidth: 0.8 });
    normal.draw(page, s, { x: x + 17, y: at, size: 10, color: INK });
  });
  normal.draw(page, "Comments", { x: L + 12, y: top - 86, size: 9, color: SOFT });
  normal.draw(page, "Name, signature, date and stamp", { x: L + 12, y: top - 130, size: 9, color: SOFT });
  return doc.save();
}

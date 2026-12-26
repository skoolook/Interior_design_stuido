import "server-only";
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFName, PDFTextField, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { boxFor, type FormFacts } from "./gate";

/** Makes the letter, fills the gate's own form and joins everything into one file. */

const A4: [number, number] = [595.28, 841.89];
const L = 56, R = A4[0] - 56;
const INK = rgb(0.09, 0.09, 0.1), SOFT = rgb(0.38, 0.38, 0.4), LINE = rgb(0.85, 0.85, 0.87);

export type LetterFacts = FormFacts & {
  kindLabel: string; address: string | null; trn: string | null; deliveryTo: string; backOn: string | null; attached: string[]; stamp: boolean; color: string;
};
const hex = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c); const n = m ? parseInt(m[1], 16) : 0x18181b; return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
/** The built-in letters are Latin only. Anything else is left out here and stays readable in the app. */
const plain = (font: PDFFont) => {
  const ok = new Set(font.getCharacterSet());
  return (s: string) => [...s.normalize("NFC").replace(/\s+/g, " ")].filter((c) => ok.has(c.codePointAt(0)!)).join("").trim();
};
function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  let line = "";
  for (let w of text.split(" ")) {
    while (font.widthOfTextAtSize(w, size) > width) { let n = w.length; while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, n)); w = w.slice(n); }
    if (line && font.widthOfTextAtSize(`${line} ${w}`, size) > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  return line ? [...out, line] : out;
}

export async function letterPdf(f: LetterFacts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Gate pass request ${f.number}`);
  const [normal, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const clean = plain(normal);
  let page: PDFPage = doc.addPage(A4), y = A4[1] - 56;
  const next = (need: number) => { if (y - need < 60) { page = doc.addPage(A4); y = A4[1] - 60; return true; } return false; };
  const text = (s: string, o: { x?: number; size?: number; font?: PDFFont; color?: typeof INK; width?: number; gap?: number } = {}) => {
    const { x = L, size = 10.5, font = normal, color = INK, width = R - (o.x ?? L), gap = 1.45 } = o;
    for (const line of wrap(clean(s), font, size, width)) { next(size); page.drawText(line, { x, y: y - size, size, font, color }); y -= size * gap; }
  };
  page.drawRectangle({ x: L, y: y + 12, width: 44, height: 4, color: hex(f.color) });
  text(f.company, { size: 17, font: bold });
  text([f.address, f.trn && `TRN ${f.trn}`].filter(Boolean).join("  |  "), { size: 9, color: SOFT });
  y -= 18;
  text(`${f.todayText}  |  Our reference ${f.number}`, { color: SOFT });
  y -= 8;
  text(`To: ${f.host ?? "Security and gate pass office"}`, { font: bold });
  y -= 8;
  text(`Request for a gate pass: goods going ${f.direction}`, { size: 14, font: bold });
  y -= 4;
  text(`Please allow the vehicle and driver below to ${f.direction === "in" ? "enter with" : "leave with"} the listed goods on ${f.dayText}.${f.backOn ? ` The same goods will leave again by ${f.backOn}.` : ""}`);
  y -= 10;
  const row = (k: string, v: string | null) => {
    const lines = wrap(clean(v || "To be confirmed"), normal, 10.5, R - L - 150);
    next(lines.length * 15 + 8);
    page.drawText(k, { x: L, y: y - 11, size: 10, font: normal, color: SOFT });
    lines.forEach((l, i) => page.drawText(l, { x: L + 150, y: y - 11 - i * 15, size: 10.5, font: normal, color: INK }));
    y -= lines.length * 15 + 5;
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: LINE });
    y -= 3;
  };
  row("Date", f.dayText);
  row("Place", [f.unit, f.deliveryTo].filter(Boolean).join(", "));
  row("Reason", f.reason);
  row("Driver", [f.driverName, f.driverPhone].filter(Boolean).join(", "));
  if (f.driverIdNo) row("Emirates ID", f.driverIdNo);
  row("Vehicle", [f.plate, f.truck].filter(Boolean).join(", "));
  row("Contact", [f.contact, f.contactPhone].filter(Boolean).join(", "));
  y -= 16;
  const head = () => { page.drawText("No.", { x: L, y: y - 10, size: 9, font: bold, color: SOFT }); page.drawText("Goods", { x: L + 34, y: y - 10, size: 9, font: bold, color: SOFT }); page.drawText("Quantity", { x: R - 90, y: y - 10, size: 9, font: bold, color: SOFT }); y -= 16; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: INK }); y -= 4; };
  next(60);
  head();
  f.items.forEach((i, n) => {
    const lines = wrap(clean(i.name) || "Item, see the list in the app", normal, 10, R - L - 140);
    if (next(lines.length * 14 + 6)) head();
    page.drawText(String(n + 1), { x: L, y: y - 11, size: 10, font: normal, color: SOFT });
    lines.forEach((l, k) => page.drawText(l, { x: L + 34, y: y - 11 - k * 14, size: 10, font: normal, color: INK }));
    page.drawText(clean(`${i.quantity.toLocaleString("en-US")} ${i.unit}`).slice(0, 18), { x: R - 90, y: y - 11, size: 10, font: normal, color: INK });
    y -= lines.length * 14 + 5;
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: LINE });
    y -= 2;
  });
  y -= 14;
  if (f.attached.length) text(`Attached: ${f.attached.join(", ")}.`, { size: 9.5, color: SOFT });
  y -= 10;
  next(110);
  text("Yours sincerely,");
  y -= 40;
  page.drawLine({ start: { x: L, y }, end: { x: L + 190, y }, thickness: 0.7, color: INK });
  if (f.stamp) { page.drawRectangle({ x: R - 150, y: y - 24, width: 150, height: 74, borderColor: LINE, borderWidth: 1 }); page.drawText("Company stamp", { x: R - 144, y: y - 18, size: 8, font: normal, color: SOFT }); }
  y -= 6;
  text([f.contact, f.company].filter(Boolean).join(", "), { size: 9.5, width: 240 });
  return doc.save();
}

/** How many boxes a blank form has. Null: it can't be opened, often because it has a password. */
export async function countBoxes(data: Uint8Array): Promise<number | null> {
  try { return (await PDFDocument.load(data)).getForm().getFields().filter((f) => f instanceof PDFTextField || f instanceof PDFCheckBox).length; } catch { return null; }
}
/** Fills what is certain and leaves the rest empty. Signatures and "for office use" are never touched. */
export async function fillForm(data: Uint8Array, f: FormFacts): Promise<{ data: Uint8Array; filled: number; boxes: number; empty: string[] }> {
  const doc = await PDFDocument.load(data);
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const clean = plain(font);
  let filled = 0, boxes = 0;
  const empty: string[] = [];
  for (const field of form.getFields()) {
    const name = field.getName();
    try {
      if (field instanceof PDFTextField) {
        boxes++;
        const v = clean(boxFor(name, f) ?? "");
        if (!v || field.isReadOnly()) { if (!field.isReadOnly()) empty.push(name); continue; }
        const max = field.getMaxLength();
        // Half a number is worse than none.
        if (max != null && v.length > max) { empty.push(name); continue; }
        field.setText(v);
        filled++;
      } else if (field instanceof PDFCheckBox) {
        boxes++;
        const s = ` ${name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^a-z]+/gi, " ").toLowerCase()} `;
        const way = / (in|entry|incoming|delivery) /.test(s) ? "in" : / (out|exit|outgoing|removal) /.test(s) ? "out" : null;
        if (way === f.direction) { field.check(); filled++; } else if (!way) empty.push(name);
      } else if (field instanceof PDFDropdown) empty.push(name);
    } catch { empty.push(name); }
  }
  form.updateFieldAppearances(font);
  return { data: await doc.save(), filled, boxes, empty };
}

/** One file for the gate, the printer or a phone. A paper that can't be read is named, never dropped in silence. */
export async function joinPdf(parts: { name: string; type: string; data: Uint8Array }[]): Promise<{ data: Uint8Array; left: string[] }> {
  const doc = await PDFDocument.create();
  const left: string[] = [];
  for (const p of parts) {
    try {
      if (p.type === "application/pdf") {
        let from = await PDFDocument.load(p.data);
        try {
          // Only what is filled in stays, as plain text. Some readers complain about the empty shells of the boxes.
          if (from.getForm().getFields().length) {
            from.getForm().flatten();
            for (const pg of from.getPages()) pg.node.delete(PDFName.of("Annots"));
            from = await PDFDocument.load(await from.save());
          }
        } catch { /* No form in it. */ }
        for (const pg of await doc.copyPages(from, from.getPageIndices())) doc.addPage(pg);
      } else if (p.type === "image/jpeg" || p.type === "image/png") {
        const img = p.type === "image/png" ? await doc.embedPng(p.data) : await doc.embedJpg(p.data);
        const pg = doc.addPage(A4);
        const { width, height } = img.scaleToFit(A4[0] - 80, A4[1] - 80);
        pg.drawImage(img, { x: (A4[0] - width) / 2, y: (A4[1] - height) / 2, width, height });
      } else left.push(p.name);
    } catch { left.push(p.name); }
  }
  return { data: await doc.save(), left };
}

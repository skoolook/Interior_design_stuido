import "server-only";
import { crc32, deflateRawSync } from "node:zlib";

/** Writes an Excel file (.xlsx): a title, totals that follow the filter, headings, then the rows. */

export type Kind = "text" | "money" | "num" | "day" | "pct";
export type Col = { h: string; k?: Kind; /** Added up above the headings. */ sum?: boolean; w?: number };
/** Money in fils, days as YYYY-MM-DD, percentages from 0 to 100. A formula gets its row and says what it comes to today. */
export type Cell = string | number | null | undefined | { f: (row: number) => string; v: number };
export type OutSheet = { name: string; title: string; cols: Col[]; rows: Cell[][]; /** For a row: the sheet that its first cell opens. */ opens?: (row: number) => string | null };
export const HEAD_ROW = 4;

const esc = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const letter = (n: number): string => (n < 26 ? "" : letter(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
const serial = (day: string) => Math.round(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) / 86_400_000) + 25_569;
const LOOK = { text: 0, money: 1, num: 2, day: 3, pct: 4 }, TITLE = 5, SMALL = 6, HEAD = 7, SUM = 8, LINK = 9, HEAD_RIGHT = 10;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]\\-#,##0.00"/><numFmt numFmtId="165" formatCode="dd\\ mmm\\ yyyy"/><numFmt numFmtId="166" formatCode="#,##0.###"/></numFmts><fonts count="6"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="15"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF595959"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><u/><sz val="10"/><color rgb="FF9A3D20"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF9A3D20"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left/><right/><top/><bottom style="hair"><color rgb="FFBFBFBF"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="11">${[
  [0, 0, 0, 1, '<alignment horizontal="left" vertical="top" wrapText="1" indent="1"/>'], [164, 0, 0, 1, '<alignment vertical="top"/>'], [166, 0, 0, 1, '<alignment vertical="top"/>'], [165, 0, 0, 1, '<alignment horizontal="left" vertical="top" indent="1"/>'], [9, 0, 0, 1, '<alignment vertical="top"/>'],
  [0, 1, 0, 0, ""], [0, 2, 0, 0, ""], [0, 3, 2, 0, '<alignment horizontal="left" vertical="center" wrapText="1" indent="1"/>'], [164, 4, 0, 0, ""], [0, 5, 0, 1, '<alignment horizontal="left" vertical="top" indent="1"/>'], [0, 3, 2, 0, '<alignment horizontal="right" vertical="center" wrapText="1"/>'],
].map(([n, f, fill, b, a]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${a}</xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const text = (ref: string, t: string, s: number) => (t ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(t.slice(0, 32_000))}</t></is></c>` : `<c r="${ref}" s="${s}"/>`);
const numberOf = (k: Kind, n: number) => (k === "money" || k === "pct" ? n / 100 : n);
function cell(ref: string, row: number, c: Cell, k: Kind, s: number) {
  if (c == null || c === "") return `<c r="${ref}" s="${s}"/>`;
  if (typeof c === "object") return `<c r="${ref}" s="${s}"><f>${esc(c.f(row))}</f><v>${numberOf(k, c.v)}</v></c>`;
  if (k === "text") return text(ref, String(c), s);
  const n = k === "day" ? serial(String(c)) : numberOf(k, Number(c));
  return Number.isFinite(n) ? `<c r="${ref}" s="${s}"><v>${n}</v></c>` : text(ref, String(c), LOOK.text);
}
const plainOf = (c: Cell) => (typeof c === "object" && c ? c.v : Number(c ?? 0));

function sheetXml(s: OutSheet, under: string) {
  const last = letter(s.cols.length - 1), end = HEAD_ROW + s.rows.length;
  const width = (c: Col, i: number) => c.w ?? (c.k && c.k !== "text" ? { money: 16, num: 10, day: 13, pct: 9 }[c.k] : Math.min(46, Math.max(c.h.length + 4, 12, ...s.rows.slice(0, 200).map((r) => String(r[i] ?? "").length + 2))));
  const sums = s.cols.map((c, i) => (c.sum ? `<c r="${letter(i)}3" s="${SUM}"><f>SUBTOTAL(109,${letter(i)}${HEAD_ROW + 1}:${letter(i)}${Math.max(end, HEAD_ROW + 1)})</f><v>${numberOf(c.k ?? "num", s.rows.reduce((n, r) => n + plainOf(r[i]), 0))}</v></c>` : "")).join("");
  const links = s.opens ? s.rows.flatMap((_, n) => { const to = s.opens!(n); return to ? [`<hyperlink ref="A${HEAD_ROW + 1 + n}" location="${esc(`'${to}'!A1`)}" display="${esc(to)}"/>`] : []; }) : [];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${Math.max(end, HEAD_ROW)}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${HEAD_ROW}" topLeftCell="A${HEAD_ROW + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${s.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(c, i)}" customWidth="1"/>`).join("")}</cols><sheetData><row r="1" ht="22" customHeight="1">${text("A1", s.title, TITLE)}</row><row r="2">${text("A2", under, SMALL)}</row><row r="3">${sums}</row><row r="${HEAD_ROW}" ht="28" customHeight="1">${s.cols.map((c, i) => text(`${letter(i)}${HEAD_ROW}`, c.h, c.k && c.k !== "text" && c.k !== "day" ? HEAD_RIGHT : HEAD)).join("")}</row>${s.rows
    .map((r, n) => { const at = HEAD_ROW + 1 + n; return `<row r="${at}">${s.cols.map((c, i) => cell(`${letter(i)}${at}`, at, r[i], c.k ?? "text", i === 0 && s.opens?.(n) ? LINK : LOOK[c.k ?? "text"])).join("")}</row>`; })
    .join("")}</sheetData><autoFilter ref="A${HEAD_ROW}:${last}${Math.max(end, HEAD_ROW + 1)}"/>${links.length ? `<hyperlinks>${links.join("")}</hyperlinks>` : ""}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;A&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>`;
}

function zip(files: [string, string][]) {
  const parts: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, body] of files) {
    const raw = Buffer.from(body), data = deflateRawSync(raw, { level: 6 }), n = Buffer.from(name);
    // From "version needed" to "extra length": the same in both places. The day is 1 January 1980.
    const same = Buffer.alloc(26);
    [[20, 0], [0x0800, 2], [8, 4], [0, 6], [0x21, 8]].forEach(([v, o]) => same.writeUInt16LE(v, o));
    [[crc32(raw), 10], [data.length, 14], [raw.length, 18]].forEach(([v, o]) => same.writeUInt32LE(v, o));
    same.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from([0x50, 0x4b, 3, 4]), same, n, data);
    list.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), same, tail, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

/** `under` stands below every title: whose it is, and from when. Names of sheets are at most 31 letters. */
export function writeXlsx(sheets: OutSheet[], under: string): Buffer {
  const each = <T,>(f: (s: OutSheet, n: number) => T) => sheets.map((s, i) => f(s, i + 1));
  const ns = "http://schemas.openxmlformats.org", head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    ["[Content_Types].xml", `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${each((s, n) => `<sheet name="${esc(s.name)}" sheetId="${n}" r:id="rId${n}"/>`).join("")}</sheets><definedNames>${each((s, n) => `<definedName name="_xlnm.Print_Titles" localSheetId="${n - 1}">${esc(`'${s.name}'!$${HEAD_ROW}:$${HEAD_ROW}`)}</definedName>`).join("")}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${head}<Relationships xmlns="${ns}/package/2006/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...each((s, n): [string, string] => [`xl/worksheets/sheet${n}.xml`, sheetXml(s, under)]),
  ]);
}

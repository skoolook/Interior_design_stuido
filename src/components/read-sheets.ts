import { rowsOf } from "@/lib/bank";
import { SheetError, readXlsx } from "@/lib/xlsx";

/** Reads a file in the browser by what is in it. Software often names a web page or plain text ".xls". */
export async function sheetsOf(file: File): Promise<{ name: string; rows: string[][] }[]> {
  const buf = await file.arrayBuffer(), [a, b] = new Uint8Array(buf);
  if (a === 0x50 && b === 0x4b) return readXlsx(buf);
  if (a === 0xd0 && b === 0xcf) throw new SheetError("This is an old Excel file. Open it in Excel, save it as .xlsx, and choose it again.");
  if (a === 0x25 && b === 0x50) throw new SheetError("This is a PDF. Choose the Excel or CSV file instead.");
  const text = new TextDecoder(a === 0xff && b === 0xfe ? "utf-16le" : a === 0xfe && b === 0xff ? "utf-16be" : "utf-8").decode(buf);
  if (!/<table/i.test(text.slice(0, 200_000))) return [{ name: file.name, rows: rowsOf(text) }];
  // Parsed only: nothing in it runs or loads.
  const page = new DOMParser().parseFromString(text, "text/html");
  return [...page.querySelectorAll("table")].map((t, n) => ({ name: `${file.name}, table ${n + 1}`, rows: [...t.rows].map((r) => [...r.cells].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())) }));
}

/** Reads a bank statement and finds what each line paid. No database, so it runs in the browser and can be unit-tested. */
import { western } from "./digits";
import { addDays, isDay, parseDelimited } from "./procurement";

export type BankLine = { day: string; text: string; /** Money in is above zero, money out below. */ fils: number };
export type Statement = { lines: BankLine[]; /** Rows with a day or an amount that couldn't be read whole. */ unread: number };
export const MOST_LINES = 3000;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");
const dayOf = (y: number, m: number, d: number) => { const s = `${y < 100 ? 2000 + y : y}-${two(m)}-${two(d)}`; return isDay(s) ? s : null; };
/** UAE banks write the day first. Only a sheet that can't be read that way is taken as month first. */
export function bankDay(text: string, monthFirst = false): string | null {
  const t = western(text).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t);
  if (m) return dayOf(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s.*)?$/.exec(t);
  if (m) return monthFirst ? dayOf(+m[3], +m[1], +m[2]) : dayOf(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*[-/., ]*(\d{4}|\d{2})(?:\s.*)?$/i.exec(t);
  if (m) return dayOf(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  // Excel keeps a day as a count from the end of 1899.
  return /^\d{5}(\.\d+)?$/.test(t) && +t > 36_000 && +t < 80_000 ? addDays("1899-12-30", Math.floor(+t)) : null;
}
/** Null when there is no amount in the cell. */
export function bankAmount(text: string): number | null {
  const t = western(text).replace(/aed|dhs?\.?|\s|,|\u00a0/gi, "").replace(/\u2212/g, "-");
  const m = /^([-+(]?)(\d+(?:\.\d+)?|\.\d+)(-?)\)?(cr|dr)?\.?$/i.exec(t);
  if (!m || +m[2] > 1e9) return null;
  const n = Math.round(+m[2] * 100);
  return m[1] === "-" || m[1] === "(" || m[3] || m[4]?.toLowerCase() === "dr" ? -n : n;
}

type Col = "day" | "text" | "out" | "in" | "amount" | "sign";
const HEADS: [Col, RegExp][] = [
  ["out", /^(debits?|dr|withdrawals?|paid out|money out|payments?)( amounts?)?$/], ["in", /^(credits?|cr|deposits?|paid in|money in|receipts?)( amounts?)?$/],
  ["sign", /^(dr ?cr|cr ?dr|debit credit|credit debit|type|transaction type)$/], ["amount", /^(transaction |account )?amounts?$/],
  ["day", /^(transaction |trans |txn |posting |posted |booking )?date( time| and time)?$/], ["text", /descri|narra|detail|particular|remark|reference|^ref( no)?$|beneficiary|payee/],
];
const clean = (t: string) => t.toLowerCase().replace(/\(.*?\)|\baed\b/g, " ").replace(/[^a-z]+/g, " ").trim();
/** What stands between the cells: some banks use a semicolon, and the first rows may have nothing in between. */
export function rowsOf(text: string): string[][] {
  const count = (c: string) => text.slice(0, 20_000).split(c).length;
  const sep = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  // The first line decides how the rest is read, so it gets the right mark. It has no headings.
  return sep === "," ? parseDelimited(text) : parseDelimited(`\t\n${sep === "\t" ? text : swap(text)}`);
}
/** Semicolons to tabs, except inside quotes. */
function swap(text: string) {
  let quoted = false, out = "";
  for (const c of text) { if (c === '"') quoted = !quoted; out += c === ";" && !quoted ? "\t" : c; }
  return out;
}
/** Null when no row holds the headings of a statement. */
export function readStatement(rows: string[][]): Statement | null {
  let head = -1, at: Partial<Record<Col, number>> = {}, texts: number[] = [];
  for (let i = 0; i < Math.min(rows.length, 100) && head < 0; i++) {
    const found: typeof at = {}, words: number[] = [];
    let value = -1;
    rows[i].forEach((c, n) => {
      const k = c && c.length < 40 ? HEADS.find(([, w]) => w.test(clean(c)))?.[0] : undefined;
      if (c && value < 0 && clean(c) === "value date") value = n;
      if (k === "text") words.push(n);
      if (k && found[k] == null) found[k] = n;
    });
    if (found.day == null && value >= 0) found.day = value;
    if (found.day != null && words.length && (found.amount != null || (found.in != null && found.out != null))) [head, at, texts] = [i, found, words];
  }
  if (head < 0) return null;
  const body = rows.slice(head + 1), cell = (r: string[], k: Col) => (at[k] == null ? "" : (r[at[k]!] ?? "").trim());
  const days = body.map((r) => cell(r, "day")).filter(Boolean);
  const monthFirst = days.some((d) => /^\d/.test(d) && !bankDay(d) && bankDay(d, true)) && !days.some((d) => bankDay(d) && !bankDay(d, true) && /^\d{1,2}[-/.]\d{1,2}[-/.]/.test(d));
  const lines: BankLine[] = [];
  let unread = 0, last: BankLine | null = null;
  for (const r of body) {
    const day = bankDay(cell(r, "day"), monthFirst);
    const one = bankAmount(cell(r, "amount")), out = bankAmount(cell(r, "out")), into = bankAmount(cell(r, "in"));
    const sign = /^(dr|debit|d)\.?$/i.test(cell(r, "sign")) ? -1 : /^(cr|credit|c)\.?$/i.test(cell(r, "sign")) ? 1 : 0;
    const fils = at.in != null && at.out != null ? Math.abs(into ?? 0) - Math.abs(out ?? 0) : one == null ? 0 : sign ? sign * Math.abs(one) : one;
    const words = texts.map((n) => (r[n] ?? "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ");
    if (day && fils) lines.push((last = { day, fils, text: words.slice(0, 300) || "No description" }));
    // Long descriptions run on in the rows below, and nothing else stands there.
    else if (last && words && r.filter((c) => c.trim()).length === texts.filter((n) => r[n]?.trim()).length && !/^(total|closing|opening|balance|page|statement)/i.test(words)) last.text = `${last.text} ${words}`.slice(0, 300);
    // Totals and opening balances have no day. A day beside an amount that can't be read is worth saying.
    else if ((last = null) || (day && [cell(r, "amount"), cell(r, "in"), cell(r, "out")].some((c) => /[1-9]/.test(c))) || (!day && cell(r, "day") && fils)) unread++;
  }
  return { lines, unread };
}

// What a line paid -------------------------------------------------------------------------------------------

export type PaidKind = "client" | "part" | "refund" | "bill" | "expense";
export type Paper = { kind: PaidKind; id: string; /** Its own number, or nothing. */ no: string | null; who: string; fils: number; /** Made on. Nothing is paid long before that. */ from: string; settledOn: string | null; ref: string | null };
export const LABELS = { fee: "Bank charge", salary: "Salaries", staff: "Money back to staff", tax: "VAT or other tax", own: "Between our own accounts", owner: "The owner's money", other: "Something else" } as const;
export type Label = keyof typeof LABELS;

const squash = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** "INV-0005" is in "INV0005 PAYMENT", and not in "INV-00051". */
export function names(text: string, no: string | null) {
  const n = no ? squash(no) : "", t = squash(text);
  if (n.length < 4) return false;
  for (let i = t.indexOf(n); i >= 0; i = t.indexOf(n, i + 1)) if (!/\d/.test(t[i + n.length] ?? "") && !(/\d/.test(n[0]) && /\d/.test(t[i - 1] ?? ""))) return true;
  return false;
}
const SMALL = new Set(["TRADING", "GENERAL", "COMPANY", "INTERIORS", "INTERIOR", "DUBAI", "SAMPLE", "CLIENT", "SUPPLIES", "SERVICES", "FURNITURE", "OFFICE", "VILLA"]);
const byName = (text: string, who: string) => { const t = text.toUpperCase(); return who.toUpperCase().split(/[^A-Z0-9]+/).some((w) => w.length > 3 && !SMALL.has(w) && new RegExp(`\\b${w}\\b`).test(t)); };
const gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** Papers of exactly this amount, the likeliest first. `sure`: paid already, and nothing else fits, so a line only confirms it. */
export function match(line: BankLine, papers: Paper[]): { sure: boolean; likely: boolean; options: Paper[] } {
  const fit = papers.filter((p) => p.fils === line.fils && (p.settledOn ? gap(p.settledOn, line.day) <= 7 : line.day >= addDays(p.from, -3)))
    .map((p) => ({ p, score: (names(line.text, p.no) ? 8 : 0) + (names(line.text, p.ref) ? 8 : 0) + (byName(line.text, p.who) ? 4 : 0) + (p.settledOn ? 1 : 0) }))
    .sort((a, b) => b.score - a.score);
  const [a, b] = fit, clear = !!a && (!b || a.score >= b.score + 4);
  return { sure: clear && !!a.p.settledOn, likely: clear, options: fit.slice(0, 4).map((x) => x.p) };
}

/** Open invoices this money can be a part of, the likeliest first. Only those the bank's words point to: a person decides. */
export const partOf = (line: BankLine, papers: Paper[]) => (line.fils <= 0 ? [] : papers.filter((p) => p.kind === "client" && !p.settledOn && p.fils > line.fils && line.day >= addDays(p.from, -3))
  .map((p) => ({ p, score: (names(line.text, p.no) ? 8 : 0) + (byName(line.text, p.who) ? 4 : 0) })).filter((x) => x.score).sort((a, b) => b.score - a.score || a.p.from.localeCompare(b.p.from)).slice(0, 4).map((x) => x.p));

/**
 * One transfer for several papers of the same party. The amounts have to add up exactly, and only one way:
 * with round amounts several sets can fit, and then a person has to know, not guess.
 */
export function together(line: BankLine, papers: Paper[]): Paper[] | null {
  const parties = new Map<string, Paper[]>();
  for (const p of papers) if (!p.settledOn && p.kind !== "expense" && Math.sign(p.fils) === Math.sign(line.fils) && Math.abs(p.fils) < Math.abs(line.fils) && line.day >= addDays(p.from, -3)) parties.set(`${p.kind} ${p.who}`, [...(parties.get(`${p.kind} ${p.who}`) ?? []), p]);
  const sets: Paper[][] = [];
  for (const own of parties.values()) {
    const some = own.sort((a, b) => a.from.localeCompare(b.from)).slice(0, 14);
    for (let bits = 3; bits < 1 << some.length; bits++) {
      let sum = 0;
      for (let i = 0; i < some.length; i++) if (bits & (1 << i)) sum += some[i].fils;
      if (sum === line.fils) sets.push(some.filter((_, i) => bits & (1 << i)));
    }
  }
  if (sets.length <= 1) return sets[0] ?? null;
  // The numbers or the name in the words of the bank can still settle it.
  const told = sets.filter((s) => s.every((p) => names(line.text, p.no)));
  const named = sets.filter((s) => byName(line.text, s[0].who));
  return told.length === 1 ? told[0] : named.length === 1 ? named[0] : null;
}

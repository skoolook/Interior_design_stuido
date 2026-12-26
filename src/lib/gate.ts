/** Passes to bring things into and out of a place with a gate. No database, so it can be unit-tested. */
export const GATES = {
  jafza: {
    label: "Jebel Ali Free Zone or another DP World place", days: 3,
    // What companies there usually ask for. It changes, so the host always has the last word.
    know: [
      "The licensed company there usually applies on its own online account. Fitwise sends them everything they need.",
      "People and vehicles need their own passes. The pass for goods is separate.",
      "Tools need a list on a stamped letter, so they can leave again.",
      "Goods from a free zone company that leave for the mainland can need customs papers first. Ask the company or its clearing agent.",
    ],
    ids: true,
  },
  building: { label: "Tower, mall or office building", days: 2, know: ["Most buildings want the request a day or two before, with the lift booked.", "Some allow deliveries only at night or before opening. Write the hours below."], ids: false },
  community: { label: "Gated community", days: 1, know: ["Security usually wants the driver, the plate and the villa number."], ids: false },
} as const;
export type GateKind = keyof typeof GATES;
export const GATE_KINDS = Object.keys(GATES) as GateKind[];

/** What kind of gate a job is behind, from its address and notes. Null when there probably is none. */
export function gateGuess(j: { address: string | null; notes: string | null; building: string | null; community: string | null; home: boolean }): GateKind | null {
  const s = [j.address, j.community, j.building].filter(Boolean).join(", ").toLowerCase();
  if (/jafza|dp world|dubai world|jebel ali (free ?zone|port)|national industries park/.test(s) || (/jebel ali/.test(s) && !/palm jebel ali|jebel ali (industrial|village|hills)/.test(s))) return "jafza";
  const asks = /gate ?pass|entry pass|security pass|loading (bay|permit)|move.?in permit/i.test(j.notes ?? "");
  if (j.home) return asks || j.community ? "community" : null;
  return asks || j.building ? "building" : null;
}

export type PassItem = { name: string; quantity: number; unit: string };
export type PassStatus = "draft" | "sent" | "approved" | "used" | "cancelled";
export const PASS_SAYS: Record<PassStatus, string> = { draft: "Not sent", sent: "Asked for", approved: "Approved", used: "Used", cancelled: "Cancelled" };
export type PassFacts = { day: string; items: PassItem[]; driverName: string | null; driverPhone: string | null; driverIdNo: string | null; plate: string | null };
export type Paper = { kind: "company" | "person" | "vehicle"; name: string; expiresOn: string | null };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\d]/gu, "");
/** Which saved papers go along: the company's always, a driver's and a truck's when they are the ones coming. */
export const papersFor = <P extends Paper>(p: PassFacts, papers: P[]) => papers.filter((x) => x.kind === "company" || norm(x.name) === norm(x.kind === "person" ? p.driverName : p.plate));

/** What still keeps a pass from being sent. Empty means it is complete. */
export function missingOf(p: PassFacts, gate: { kind: GateKind; hostEmail: string | null }, papers: Paper[], today: string): string[] {
  const out: string[] = [];
  if (!p.items.length) out.push("what is coming");
  if (p.day < today) out.push("a day that isn't over");
  if (!p.driverName) out.push("the driver's name");
  if (!p.driverPhone) out.push("the driver's mobile");
  if (!p.plate) out.push("the number plate");
  if (GATES[gate.kind].ids && !p.driverIdNo) out.push("the driver's Emirates ID number");
  if (!gate.hostEmail) out.push("the email of who gives the pass");
  if (GATES[gate.kind].ids && !papers.some((x) => x.kind === "company")) out.push("your trade licence");
  for (const x of papersFor(p, papers)) if (x.expiresOn && x.expiresOn < p.day) out.push(`a new copy of ${x.name}, which runs out before that day`);
  return out;
}

/** Which box of the gate's own form gets what. Words in the box's name decide; anything unclear stays empty. */
export type FormFacts = PassFacts & { number: string; company: string; host: string | null; unit: string | null; direction: "in" | "out"; reason: string; contact: string | null; contactPhone: string | null; truck: string | null; todayText: string; dayText: string };
export function boxFor(field: string, f: FormFacts): string | null {
  const s = ` ${field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^\p{L}\d]+/gu, " ").toLowerCase()} `;
  const has = (re: RegExp) => re.test(s);
  const row = Number(s.match(/ (\d{1,2}) /)?.[1] ?? s.match(/[a-z](\d{1,2}) /)?.[1] ?? 0);
  if (row > 0 && has(/(item|description|material|desc|goods|article)/)) return f.items[row - 1]?.name ?? null;
  if (row > 0 && has(/(qty|quantity|nos)/)) return f.items[row - 1] ? String(f.items[row - 1].quantity) : null;
  if (row > 0 && has(/(unit|uom)/)) return f.items[row - 1]?.unit ?? null;
  if (has(/ (signature|sign|stamp|seal|approved|approval|security|office use|official|received by|remarks?) /)) return null;
  if (has(/driver/)) return has(/(mobile|phone|contact|tel)/) ? f.driverPhone : has(/( id |emirates|eid|passport|licen)/) ? (has(/(passport|licen)/) ? null : f.driverIdNo) : has(/(national|date|expiry)/) ? null : f.driverName;
  if (has(/(plate|vehicle|truck|car) .*(no|number|reg)|plate| vehicle no /)) return f.plate;
  if (has(/(vehicle|truck) .*type|type .*(vehicle|truck)/)) return f.truck;
  if (has(/( id |emirates|eid)/) && !has(/email/)) return f.driverIdNo;
  if (has(/(host|tenant|sponsor|consignee|client|occupier)/)) return has(/(mobile|phone|tel|email|licen)/) ? null : f.host;
  if (has(/(unit|plot|warehouse|office|villa|shop|location|premises|delivery to)/)) return f.unit;
  if (has(/(contractor|company|supplier|applicant|firm)/)) return has(/(mobile|phone|tel)/) ? f.contactPhone : has(/(person|contact)/) ? f.contact : has(/(email|licen|trn|address)/) ? null : f.company;
  if (has(/(entry|exit|delivery|valid|visit|movement|from) .*date|date .*(entry|exit|delivery|visit|movement|from)/)) return f.dayText;
  if (has(/ to date|date to | until /)) return f.dayText;
  if (has(/date/)) return has(/(expiry|birth|issue)/) ? null : f.todayText;
  if (has(/(purpose|reason)/)) return f.reason;
  if (has(/(reference|ref |ref no|pass no|request no)/)) return f.number;
  if (has(/(mobile|phone|telephone)/)) return f.contactPhone;
  if (has(/(contact|requested by|name of person)/)) return f.contact;
  if (has(/(description|materials|items|goods)/)) return f.items.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join("; ").slice(0, 900);
  return null;
}

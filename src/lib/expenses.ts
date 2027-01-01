/** Money spent without a purchase order. No database, so it can be unit-tested. */
export const KINDS = { labour: "Labour", transport: "Transport", materials: "Materials", tools: "Tools and hire", permits: "Permits and fees", food: "Food and client", other: "Other" } as const;
export type Kind = keyof typeof KINDS;
export const isKind = (v: string): v is Kind => Object.hasOwn(KINDS, v);

/** What kind of spending the words are about. */
export function kindOf(words: string): Kind {
  const t = ` ${words.toLowerCase()} `;
  const find: [Kind, RegExp][] = [
    ["permits", /\b(permits?|noc|municipality|dcd|fees?|fine|typing|attestation|gate ?pass)\b/],
    ["transport", /\b(taxi|careem|uber|petrol|fuel|diesel|parking|salik|toll|truck|pick ?up|delivery|transport|driver|courier)\b/],
    ["labour", /\b(labou?r(ers?)?|workers?|helpers?|men|man|overtime|carpenters?|painters?|masons?|electricians?|plumbers?|cleaners?|cleaning|wages?)\b/],
    ["tools", /\b(tools?|drill|blades?|scaffold(ing)?|ladder|rent|rental|hire|generator|skip)\b/],
    ["food", /\b(lunch|dinner|coffee|water|food|snacks?|breakfast|tea)\b/],
    ["materials", /\b(screws?|glue|silicone|paint|tiles?|grout|cement|plywood|mdf|gypsum|cables?|wires?|sockets?|switch(es)?|bulbs?|hinges?|handles?|laminates?|sealant|nails?|tape|material|hardware|pipes?|timber|wood|sheets?|boards?)\b/],
  ];
  return find.find(([, re]) => re.test(t))?.[0] ?? "other";
}

/** An amount as it stands on the receipt, taken apart. VAT is only claimed with a tax invoice. */
export function splitVat(grossFils: number, taxInvoice: boolean) {
  const vatFils = taxInvoice ? Math.round((grossFils * 5) / 105) : 0;
  return { netFils: grossFils - vatFils, vatFils };
}

type Row = { id: string; grossFils: number; spentOn: string; what: string; by: string | null; status: string };
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
/** The same amount within three days: perhaps one receipt, handed in twice. */
export function twin(e: Row, all: Row[]) {
  return all.find((x) => x.id !== e.id && x.status !== "rejected" && x.grossFils === e.grossFils && days(x.spentOn, e.spentOn) <= 3) ?? null;
}

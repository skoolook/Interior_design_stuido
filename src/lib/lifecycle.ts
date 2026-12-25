/** A customer from the first call to the next job: what each step needs, when money is likely to come, and who stays in touch. No database, so it can be unit-tested. */
import type { LeadStage } from "@/db/schema";

export const PHASES = ["First call", "Qualify", "Survey", "Design", "Quotation", "Agreement", "Handover", "After-care"] as const;

export const HANDOVER = {
  promised: { label: "What did you promise that isn't in the quotation?", hint: "Dates, samples, a favour. Write 'nothing' if there is nothing." },
  matters: { label: "What matters most to them?", hint: "Quiet mornings, one contact, the marble" },
  decides: { label: "Who decides on site, and how do they like to be reached?", hint: "" },
  access: { label: "Access, neighbours, building rules", hint: "" },
  worry: { label: "What could go wrong?", hint: "" },
} as const;
export type HandoverKey = keyof typeof HANDOVER;
export type Handover = Partial<Record<HandoverKey, string>> & { by?: string; on?: string };

export type Facts = {
  stage: LeadStage; phone: boolean; email: boolean; called: boolean; budget: boolean; size: boolean; answered: number; questions: number; visitAt: Date | null; closeOn: string | null;
  survey: { done: boolean; rooms: number } | null; design: { shared: boolean; viewed: boolean; chosen: boolean } | null;
  quote: { status: string; opened: boolean } | null; /** The client wrote and waits. */ waiting: boolean;
  handover: boolean; payments: { all: number; paid: number }; steps: number; handedOver: boolean; review: number | null; friends: number;
};
type Known = { stage: LeadStage; firstContactAt: Date | null; budgetMaxAed: number | null; budgetMinAed: number | null; areaSqft: number | null; answers: Record<string, string>; visitAt: Date | null; closeOn: string | null; handover: unknown; handedOverAt: Date | null };
/** What is known about one lead, in the form the steps are checked with. */
export function factsOf(l: Known, client: { phone: string | null; email: string | null }, life: { waiting: boolean; payments: Facts["payments"]; steps: number; friends: number; review: { stars: number } | null }, early: { survey: Facts["survey"]; design: { shared: boolean; viewed: boolean; chosen: string | null } | null }, quote: Facts["quote"], questions: { key: string; options: readonly string[] }[]): Facts {
  return {
    stage: l.stage, phone: !!client.phone, email: !!client.email, called: !!l.firstContactAt, budget: !!(l.budgetMaxAed || l.budgetMinAed), size: !!l.areaSqft, answered: questions.filter((q) => q.options.includes(l.answers[q.key])).length, questions: questions.length, visitAt: l.visitAt, closeOn: l.closeOn,
    survey: early.survey, design: early.design && { shared: early.design.shared, viewed: early.design.viewed, chosen: !!early.design.chosen }, quote, waiting: life.waiting,
    handover: !!l.handover, payments: life.payments, steps: life.steps, handedOver: !!l.handedOverAt, review: life.review?.stars ?? null, friends: life.friends,
  };
}
export type Check = { text: string; done: boolean; to?: "survey" | "design" | "quote" | "project" | "site" };
export const phaseOf = (f: Pick<Facts, "stage" | "handedOver">) => (f.stage === "won" ? (f.handedOver ? 7 : 6) : ({ new: 0, qualified: 1, survey: 2, design: 3, quoted: 4, negotiation: 5, lost: 0 } as const)[f.stage]);

/** What makes a step finished. It advises and never blocks: real clients skip steps. */
export function checksFor(phase: number, f: Facts, now = new Date()): Check[] {
  const c = (text: string, done: boolean, to?: Check["to"]): Check => ({ text, done, ...(to && { to }) });
  switch (phase) {
    case 0: return [c("Speak to them", f.called), c("Have a phone number and an email", f.phone && f.email)];
    case 1: return [c("Know the budget", f.budget), c("Know the size", f.size), c("Ask the first questions", f.questions > 0 && f.answered >= f.questions), c("Agree on a visit", !!f.visitAt)];
    case 2: return [c("Go and see the place", !!f.visitAt && f.visitAt <= now), c("Finish the survey", !!f.survey?.done, "survey")];
    case 3: return [c("Make the design options", !!f.design, "design"), c("Send them to the client", !!f.design?.shared, "design"), c("The client chooses one", !!f.design?.chosen, "design")];
    case 4: return [c("Send the quotation", ["sent", "accepted", "declined"].includes(f.quote?.status ?? ""), "quote"), c("The client opens it", !!f.quote?.opened, "quote"), c("Agree on the day they decide", !!f.closeOn)];
    case 5: return [c("Answer everything they wrote", !f.waiting, "quote"), c("Agree on the day they decide", !!f.closeOn), c("The client accepts", f.quote?.status === "accepted", "quote")];
    case 6: return [c("Tell the project team what you promised", f.handover), c("Receive the first payment", f.payments.paid > 0, "project"), c("The programme is made", f.steps > 0, "project"), c("The client takes over", f.handedOver, "site")];
    default: return [c("Ask how it went", f.review != null), c("All payments are in", f.payments.all > 0 && f.payments.paid === f.payments.all, "project"), c("A friend of theirs asks you", f.friends > 0)];
  }
}
/** Steps left open further back, which come back to bite later. */
export const leftBehind = (f: Facts, now = new Date()) => (f.stage === "lost" ? [] : Array.from({ length: Math.min(phaseOf(f), 6) }, (_, n) => n).flatMap((n) => checksFor(n, f, now).filter((x) => !x.done && MATTERS.includes(x.text))));
const MATTERS = ["Know the budget", "Finish the survey"];

// After-care ----------------------------------------------------------------------------------------

export const CARE: { day: number; title: (name: string) => string; say: string }[] = [
  { day: 30, title: (n) => `Ask ${n} how they are settling in`, say: "Check that everything works, and ask for their stars on the project page." },
  { day: 180, title: (n) => `Half a year on: call ${n}`, say: "Offer a touch-up, new cushions or the next room. Ask who they know that is planning something." },
  { day: 330, title: (n) => `Nearly a year: look at everything with ${n}`, say: "Fix what is still under your guarantee before they find it, and ask about next year's plans." },
];

// Forecast --------------------------------------------------------------------------------------------

/** Days a lead usually still needs from each stage, for those without an agreed day. */
const NEEDS: Partial<Record<LeadStage, number>> = { new: 75, qualified: 60, survey: 45, design: 35, quoted: 21, negotiation: 10 };
export type Deal = { id: string; title: string; ownerId: string | null; stage: LeadStage; stageAt: Date; valueAed: number; chance: number; closeOn: string | null };
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** When this deal is likely to be decided. `known` when the client named the day. */
export function closesOn(d: Pick<Deal, "stage" | "stageAt" | "closeOn">, today: string) {
  if (d.closeOn) return { day: d.closeOn < today ? today : d.closeOn, known: true, late: d.closeOn < today };
  const day = dayOf(d.stageAt.getTime() + (NEEDS[d.stage] ?? 60) * 86_400_000);
  return { day: day < today ? dayOf(Date.parse(today) + 14 * 86_400_000) : day, known: false, late: false };
}
export const addMonths = (m: string, by: number) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7); };
/** Three months ahead: sure, likely and best case. */
export function forecast(deals: Deal[], today: string) {
  const months = [0, 1, 2].map((n) => addMonths(today.slice(0, 7), n));
  const rows = deals.map((d) => ({ ...d, ...closesOn(d, today) }));
  const sum = (list: typeof rows, f: (d: (typeof rows)[number]) => number) => Math.round(list.reduce((s, d) => s + f(d), 0));
  const of = (list: typeof rows) => ({ deals: list, best: sum(list, (d) => d.valueAed), likely: sum(list, (d) => (d.valueAed * d.chance) / 100), sure: sum(list, (d) => (d.chance >= 70 && d.known && !d.late ? d.valueAed : 0)) });
  return { months: months.map((m) => ({ month: m, ...of(rows.filter((d) => d.day.startsWith(m))) })), later: of(rows.filter((d) => d.day.slice(0, 7) > months[2])), late: rows.filter((d) => d.late).sort((a, b) => b.valueAed - a.valueAed), unknown: rows.filter((d) => !d.known && (d.stage === "quoted" || d.stage === "negotiation")) };
}
/** Commission on what a client has paid, before VAT. */
export const commission = (netFils: number, bps: number) => Math.round((netFils * bps) / 10_000);
export const pctText = (bps: number) => `${bps / 100}%`;

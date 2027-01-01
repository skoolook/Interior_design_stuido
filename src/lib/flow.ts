/** Whose move it is on every lead and job, and since when. No database, so it can be unit-tested. */
import type { LeadStage, QuotationStatus } from "@/db/schema";

export const DESKS = { sales: "Sales", design: "Design", estimation: "Estimation", manager: "Manager", client: "Client", site: "Site", accounts: "Accounts" } as const;
export type Desk = keyof typeof DESKS;
/** Days a desk may hold something before it counts as stuck. */
export const PATIENCE: Record<Desk, number> = { sales: 3, design: 5, estimation: 3, manager: 1, client: 7, site: 0, accounts: 3 };

type LeadIn = { stage: LeadStage; stageAt: Date; assignedAt: Date | null; createdAt: Date; firstContactAt: Date | null; owner: string | null };
type QuoteIn = { status: QuotationStatus; number: string; updatedAt: Date; readyAt: Date | null; sentAt: Date | null; decidedAt: Date | null; createdAt: Date; estimator: string | null } | null;
type JobIn = { step: string | null; blocker: string | null; since: Date | null; daysLate: number } | null;
type PayIn = { name: string; dueOn: string; invoiced: boolean } | null;
export type Move = { desk: Desk; what: string; since: Date; who: string | null };

export function whoseMove(l: LeadIn, q: QuoteIn, job: JobIn = null, late: PayIn = null): Move | null {
  if (l.stage === "lost") return null;
  if (l.stage === "won") {
    if (late) return { desk: "accounts", what: `${late.name} payment is late`, since: new Date(`${late.dueOn}T00:00:00+04:00`), who: null };
    if (!job) return { desk: "site", what: "Make the site programme", since: l.stageAt, who: null };
    if (!job.step) return null;
    return { desk: "site", what: job.blocker ? `Held up: ${job.blocker}` : job.step, since: job.since ?? l.stageAt, who: null };
  }
  if (l.stage === "new" && !l.firstContactAt) return { desk: "sales", what: "First call", since: l.assignedAt ?? l.createdAt, who: l.owner };
  if (q)
    switch (q.status) {
      case "requested": return { desk: "estimation", what: `Price ${q.number}`, since: q.createdAt, who: q.estimator };
      case "pricing": return { desk: "estimation", what: `Finish pricing ${q.number}`, since: q.createdAt, who: q.estimator };
      case "review": return { desk: "manager", what: `Approve ${q.number}`, since: q.updatedAt, who: null };
      case "ready": return { desk: "sales", what: `Send ${q.number}`, since: q.readyAt ?? q.updatedAt, who: l.owner };
      case "sent": return { desk: "client", what: `Decide on ${q.number}`, since: q.sentAt ?? q.updatedAt, who: l.owner };
      case "declined": return { desk: "sales", what: `${q.number} was declined. Offer again or close`, since: q.decidedAt ?? q.updatedAt, who: l.owner };
    }
  const at = (desk: Desk, what: string, who: string | null = null) => ({ desk, what, since: l.stageAt, who });
  switch (l.stage) {
    case "survey": return at("site", "Measure the site");
    case "design": return at("design", "Layout and 3D room");
    case "quoted":
    case "negotiation": return at("client", "Agree the price", l.owner);
    default: return at("sales", "Book the site visit", l.owner);
  }
}
export const daysHeld = (m: Move, now = new Date()) => Math.max(0, Math.floor((now.getTime() - m.since.getTime()) / 86_400_000));
export const isStuck = (m: Move, now = new Date()) => (m.desk === "site" ? /^Held up/.test(m.what) || (m.what !== "Measure the site" ? false : daysHeld(m, now) > 3) : daysHeld(m, now) > PATIENCE[m.desk]);

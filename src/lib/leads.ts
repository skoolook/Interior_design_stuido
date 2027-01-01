import type { LeadStage, ProjectType, Role } from "@/db/schema";

export const STAGES: { id: LeadStage; label: string }[] = [
  { id: "new", label: "New" },
  { id: "qualified", label: "Qualified" },
  { id: "survey", label: "Site survey" },
  { id: "design", label: "Design" },
  { id: "quoted", label: "Quoted" },
  { id: "negotiation", label: "Negotiation" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];
export const OPEN_STAGES = STAGES.filter((s) => s.id !== "won" && s.id !== "lost").map((s) => s.id);
export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.id, s.label])) as Record<LeadStage, string>;

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  villa: "Villa",
  apartment: "Apartment",
  office: "Office",
  retail: "Retail",
  f_and_b: "Restaurant / café",
  hospitality: "Hospitality",
  other: "Other",
};

export const SCOPE_LABEL = {
  full_fit_out: "Full fit-out",
  renovation: "Renovation",
  joinery: "Joinery only",
  furniture: "Furniture / FF&E",
  design_only: "Design only",
} as const;
export type Scope = keyof typeof SCOPE_LABEL;

export const CHANNEL_LABEL = {
  website: "Website",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  phone: "Phone call",
  walk_in: "Walk-in",
  referral: "Referral",
  repeat_client: "Repeat client",
  other: "Other",
} as const;
export type Channel = keyof typeof CHANNEL_LABEL;

export const ACTIVITY_LABEL = {
  note: "Note",
  call: "Call",
  whatsapp: "WhatsApp",
  email: "Email",
  meeting: "Meeting",
  site_visit: "Site visit",
  stage_change: "Stage change",
  assignment: "Assignment",
  system: "System",
} as const;

/** Activities that count as the studio having contacted the client. */
export const CONTACT_ACTIVITIES = ["call", "whatsapp", "email", "meeting", "site_visit"] as const;

export const LOST_REASONS = [
  "Price too high",
  "Chose a competitor",
  "Timeline didn't suit",
  "Budget not approved",
  "Project cancelled or postponed",
  "No response from client",
  "Out of our scope",
  "Other",
];

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export type ScoreInput = {
  budgetMaxAed: number | null;
  areaSqft: number | null;
  projectType: ProjectType;
  scope: Scope;
  source: "self" | "partner";
  channel: Channel;
  timelineWeeks: number | null;
  hasPhone: boolean;
  hasEmail: boolean;
};

export type ScorePart = { label: string; points: number; max: number };

/**
 * Rule-based score from 0 to 100. It is transparent on purpose: the lead page
 * shows every part, so salespeople can see why a lead ranks where it does.
 * Week 4 adds the AI profile; win/loss history will tune these weights later.
 */
export function scoreLead(i: ScoreInput): { score: number; parts: ScorePart[] } {
  const budget = i.budgetMaxAed ?? 0;
  const budgetPts = budget >= 1_000_000 ? 35 : budget >= 500_000 ? 28 : budget >= 200_000 ? 20 : budget >= 75_000 ? 12 : budget > 0 ? 6 : 0;

  const area = i.areaSqft ?? 0;
  const areaPts = area >= 5000 ? 15 : area >= 2000 ? 10 : area >= 800 ? 6 : area > 0 ? 3 : 0;

  const typePts = { villa: 10, office: 10, hospitality: 10, f_and_b: 10, retail: 8, apartment: 6, other: 4 }[i.projectType];
  const scopePts = { full_fit_out: 15, renovation: 12, joinery: 8, furniture: 6, design_only: 4 }[i.scope];

  const channelPts =
    i.source === "partner" || i.channel === "referral" || i.channel === "repeat_client"
      ? 10
      : i.channel === "website" || i.channel === "whatsapp" || i.channel === "phone" || i.channel === "walk_in"
        ? 6
        : i.channel === "instagram"
          ? 5
          : 4;

  const t = i.timelineWeeks;
  const timelinePts = t == null ? 2 : t <= 8 ? 10 : t <= 16 ? 7 : 3;

  const contactPts = i.hasPhone && i.hasEmail ? 5 : i.hasPhone || i.hasEmail ? 3 : 0;

  const parts: ScorePart[] = [
    { label: "Budget", points: budgetPts, max: 35 },
    { label: "Scope", points: scopePts, max: 15 },
    { label: "Size", points: areaPts, max: 15 },
    { label: "Project type", points: typePts, max: 10 },
    { label: "Source", points: channelPts, max: 10 },
    { label: "Timeline", points: timelinePts, max: 10 },
    { label: "Contact details", points: contactPts, max: 5 },
  ];
  return { score: parts.reduce((s, p) => s + p.points, 0), parts };
}

/** How likely a lead is to be won, from where it stands and what happened lately. A rule of thumb that shows its reasons. */
export function winChance(l: { stage: LeadStage; score: number; touchedAt: Date; quoteOpenedAt?: Date | null; visitAt?: Date | null; warm: boolean }, now = new Date()): { pct: number; why: { label: string; points: number }[] } {
  if (l.stage === "won" || l.stage === "lost") return { pct: l.stage === "won" ? 100 : 0, why: [] };
  const days = (d: Date) => (now.getTime() - d.getTime()) / 86_400_000;
  const quiet = days(l.touchedAt);
  const why = [
    { label: `Stage: ${STAGE_LABEL[l.stage]}`, points: { new: 10, qualified: 20, survey: 35, design: 45, quoted: 50, negotiation: 65 }[l.stage] },
    { label: "Fits what you sell", points: Math.round((l.score - 50) / 5) },
    { label: "Knows you already", points: l.warm ? 5 : 0 },
    { label: "Site visit booked", points: l.visitAt && l.visitAt > now ? 5 : 0 },
    { label: "Opened the quotation this week", points: l.quoteOpenedAt && days(l.quoteOpenedAt) <= 7 ? 10 : 0 },
    { label: `Quiet for ${Math.floor(quiet)} days`, points: quiet > 30 ? -25 : quiet > 14 ? -12 : quiet > 7 ? -5 : 0 },
  ].filter((w) => w.points !== 0);
  return { pct: Math.min(95, Math.max(3, why.reduce((s, w) => s + w.points, 0))), why };
}

/** High value and likely to close: the leads to work first. */
export function isCashCow(score: number, budgetMaxAed: number | null) {
  return score >= 70 && (budgetMaxAed ?? 0) >= 500_000;
}

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

export type LeadAccess = "all" | "own" | "partner";

/** Which leads a role can see. Designers, estimators, surveyors and PMs read all. */
export function leadVisibility(role: Role): LeadAccess {
  if (role === "partner") return "partner";
  if (role === "salesperson") return "own";
  return "all";
}

/** Their own lead, one they added, or one of a colleague they stand in for today. */
export const isTheirs = (who: { userId: string; covers?: readonly string[] }, lead: { ownerId: string | null; createdById: string | null }) =>
  lead.ownerId === who.userId || lead.createdById === who.userId || (!!lead.ownerId && !!who.covers?.includes(lead.ownerId));

export function canEditLead(role: Role, userId: string, lead: { ownerId: string | null; createdById: string | null }, covers: readonly string[] = []) {
  if (role === "owner" || role === "sales_manager" || role === "sales_coordinator") return true;
  if (role === "salesperson") return isTheirs({ userId, covers }, lead);
  return false;
}

export function canAssign(role: Role) {
  return role === "owner" || role === "sales_manager" || role === "sales_coordinator";
}

/** Roles that receive leads from round-robin assignment, in order of preference. */
export const SELLING_ROLES: Role[] = ["salesperson", "sales_manager", "owner"];
/** Everyone who works on a sale with the client: those who sell, and who coordinates them. */
export const SALES_DESK: Role[] = [...SELLING_ROLES, "sales_coordinator"];

// ---------------------------------------------------------------------------
// Speed to lead
// ---------------------------------------------------------------------------

export function isOverdue(
  lead: { stage: LeadStage; firstContactAt: Date | null; assignedAt: Date | null; createdAt: Date },
  minutes: number,
  now = new Date(),
) {
  if (lead.stage !== "new" || lead.firstContactAt) return false;
  const since = lead.assignedAt ?? lead.createdAt;
  return now.getTime() - since.getTime() > minutes * 60_000;
}

export function commissionAed(
  profile: { commissionType: "percent" | "fixed"; commissionValue: number } | null,
  wonValueAed: number | null,
) {
  if (!profile || !wonValueAed) return 0;
  return profile.commissionType === "fixed" ? profile.commissionValue : Math.round((wonValueAed * profile.commissionValue) / 100);
}

const WHOLE = new Intl.NumberFormat("en-US"), LONG_AGO = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });
export function aed(n: number | null | undefined) {
  if (n == null) return "—";
  return `AED ${WHOLE.format(n)}`;
}

export function timeAgo(d: Date, now = new Date()) {
  const s = Math.round((now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} d ago`;
  return LONG_AGO.format(d);
}

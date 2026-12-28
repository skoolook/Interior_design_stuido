/** Automations a studio puts together itself. No database, so it can be unit-tested. */
import type { LeadChannel, LeadStage, ProjectType, Role } from "@/db/schema";
import { CHANNEL_LABEL, PROJECT_TYPE_LABEL, STAGE_LABEL, aed } from "./leads";
import { ROLE_LABELS } from "./roles";
import type { Lang, Say } from "./say";

export const WHEN = {
  lead_new: { label: "A new lead comes in", short: "a new lead comes in" },
  stage: { label: "A lead reaches a step", short: "a lead reaches", stage: true },
  stuck: { label: "A lead stays on a step too long", short: "a lead stays on", stage: true, days: "Days on that step" },
  visit: { label: "A site visit is booked", short: "a site visit is booked" },
  opened: { label: "The client opens the quotation or 3D room", short: "the client opens the quotation or 3D room" },
  paid: { label: "The client pays an invoice", short: "the client pays an invoice" },
  ending: { label: "A job is close to its last day", short: "a job ends", days: "Days before the end" },
  job_done: { label: "The work on site is finished", short: "the work on site is finished" },
  happy: { label: "A client gives 4 or 5 stars", short: "a client gives 4 or 5 stars" },
} satisfies Record<string, { label: string; short: string; stage?: true; days?: string }>;
export type When = keyof typeof WHEN;
export const WHEN_KEYS = Object.keys(WHEN) as When[];
export const whenInfo = (w: When): { label: string; short: string; stage?: true; days?: string } => WHEN[w];

export const DO = { task: "Give a task", call: "Ask for a call", tell: "Send a notice", give: "Hand the lead to" } as const;
export type Do = keyof typeof DO;

export type Trigger = { when: When; stage?: LeadStage; days?: number };
export type Only = { types?: ProjectType[]; channel?: LeadChannel; fromAed?: number };
/** `who` is "sales" for the lead's own salesperson, a role, or one person's id. */
export type OwnStep = { do: Do; who: string; text: string; days: number };
export type OwnRule = { name: string; trigger: Trigger; only: Only; steps: OwnStep[] };

export const MAX_STEPS = 5;
export const MAX_RULES = 30;
export const TEAM_ROLES = (Object.keys(ROLE_LABELS) as Role[]).filter((r) => r !== "partner");

type Fits = { projectType: ProjectType; channel: string; budgetMinAed: number | null; budgetMaxAed: number | null; wonValueAed: number | null };
export function fits(only: Only, l: Fits) {
  if (only.types?.length && !only.types.includes(l.projectType)) return false;
  if (only.channel && only.channel !== l.channel) return false;
  return !only.fromAed || (l.wonValueAed ?? l.budgetMaxAed ?? l.budgetMinAed ?? 0) >= only.fromAed;
}
export const say = (text: string, v: { client: string; job: string }) => text.replace(/\{(client|job)\}/g, (_, k: "client" | "job") => v[k]).slice(0, 200);

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const list = (a: string[]) => (a.length < 2 ? (a[0] ?? "") : `${a.slice(0, -1).join(", ")} or ${a.at(-1)}`);
export const whoText = (who: string, people: { id: string; name: string }[]) =>
  who === "sales" ? "the lead's salesperson" : who in ROLE_LABELS ? `the ${ROLE_LABELS[who as Role].split(" / ")[0].toLowerCase()}` : (people.find((p) => p.id === who)?.name ?? "a manager");

const A_JOB: Record<ProjectType, string> = { villa: "a villa", apartment: "an apartment", office: "an office", retail: "a shop", f_and_b: "a restaurant or café", hospitality: "a hotel", other: "another kind of project" };
const plainly = (text: string) => { const t = text.replace(/\{client\}/g, "the client").replace(/\{job\}/g, "the job"); return t.charAt(0).toUpperCase() + t.slice(1); };

/** The rule as one would say it. */
export function sentence(r: Pick<OwnRule, "trigger" | "only" | "steps">, people: { id: string; name: string }[]) {
  const t = r.trigger;
  const when = t.when === "stage" ? `When a lead reaches ${STAGE_LABEL[t.stage!]}`
    : t.when === "stuck" ? `When a lead has been on ${STAGE_LABEL[t.stage!]} for ${days(t.days!)}`
    : t.when === "ending" ? `${days(t.days!)} before a job ends`
    : `When ${whenInfo(t.when).short}`;
  const only = [
    r.only.types?.length && `it is ${list(r.only.types.map((x) => A_JOB[x]))}`,
    r.only.channel && `it came by ${CHANNEL_LABEL[r.only.channel].replace(/^[A-Z](?!hats|nsta)/, (c) => c.toLowerCase())}`,
    r.only.fromAed && `it is worth ${aed(r.only.fromAed)} or more`,
  ].filter(Boolean).join(" and ");
  const steps = r.steps.map((s) => {
    const who = whoText(s.who, people);
    const due = s.days ? `, due in ${days(s.days)}` : ", due the same day";
    return s.do === "give" ? `hand the lead to ${who}` : s.do === "tell" ? `tell ${who} “${plainly(s.text)}”` : `${s.do === "call" ? "ask" : "give"} ${who} ${s.do === "call" ? "to call" : "a task"}: “${plainly(s.text)}”${due}`;
  });
  return `${when}${only ? `, if ${only}` : ""}: ${steps.join("; then ")}.`;
}

/** The same in the language of whoever reads it. What people typed stays as typed. */
export function sentenceIn(r: Pick<OwnRule, "trigger" | "only" | "steps">, people: { id: string; name: string }[], t: Say, lang: Lang) {
  if (lang === "en") return sentence(r, people);
  const d = r.trigger, or = (a: string[]) => a.join(t(" or "));
  const when = d.when === "stage" ? t("When a lead reaches {stage}", { stage: t(STAGE_LABEL[d.stage!]) })
    : d.when === "stuck" ? t("When a lead has been on {stage} for this many days: {n}", { stage: t(STAGE_LABEL[d.stage!]), n: d.days! })
    : d.when === "ending" ? t("Before a job ends, by this many days: {n}", { n: d.days! })
    : t(`When ${whenInfo(d.when).short}`);
  const only = [
    r.only.types?.length && t("the project is {kinds}", { kinds: or(r.only.types.map((x) => t(PROJECT_TYPE_LABEL[x]))) }),
    r.only.channel && t("it came by {way}", { way: t(CHANNEL_LABEL[r.only.channel]) }),
    r.only.fromAed && t("it is worth {money} or more", { money: aed(r.only.fromAed) }),
  ].filter(Boolean).join(t(" and "));
  const steps = r.steps.map((s) => {
    const who = s.who === "sales" ? t("The lead's salesperson") : s.who in ROLE_LABELS ? t(ROLE_LABELS[s.who as Role]) : (people.find((p) => p.id === s.who)?.name ?? t("a manager"));
    const text = plainlyIn(s.text, t), due = s.days ? t("due in days: {n}", { n: s.days }) : t("due the same day");
    return s.do === "give" ? t("hand the lead to {who}", { who }) : s.do === "tell" ? t("tell {who} “{text}”", { who, text }) : t(s.do === "call" ? "ask {who} to call: “{text}”, {due}" : "give {who} a task: “{text}”, {due}", { who, text, due });
  });
  return `${when}${only ? t(", if {only}", { only }) : ""}: ${steps.join(t("; then "))}.`;
}
/** A ready step has its own words in Arabic, a typed one only gets its two blanks filled. */
const plainlyIn = (text: string, t: Say) => t(text, { client: t("the client"), job: t("the job") });

/** Ready ones to start from. */
export const RECIPES: { key: string; why: string; rule: OwnRule }[] = [
  { key: "vip", why: "The biggest enquiries deserve a word from the owner.", rule: { name: "Large villas: tell the owner", trigger: { when: "lead_new" }, only: { types: ["villa"], fromAed: 1_000_000 }, steps: [{ do: "tell", who: "owner", text: "{client} asked about a large villa", days: 0 }, { do: "call", who: "sales", text: "Call {client} now, and offer a visit this week", days: 0 }] } },
  { key: "rules", why: "Malls refuse work without their papers. Ask on day one.", rule: { name: "Ask for the mall's rules", trigger: { when: "stage", stage: "survey" }, only: { types: ["retail", "f_and_b"] }, steps: [{ do: "task", who: "designer", text: "Get the mall's fit-out rules for {job}", days: 1 }, { do: "task", who: "project_manager", text: "Ask about working hours and access for {job}", days: 2 }] } },
  { key: "stuck", why: "Clients who hear nothing for a week start looking elsewhere.", rule: { name: "Design takes too long", trigger: { when: "stuck", stage: "design", days: 7 }, only: {}, steps: [{ do: "tell", who: "sales_manager", text: "{job} has been in design for a week", days: 0 }, { do: "call", who: "sales", text: "Tell {client} when the design will be ready", days: 0 }] } },
  { key: "start", why: "The first payment is the green light for everyone.", rule: { name: "Paid, so we start", trigger: { when: "paid" }, only: {}, steps: [{ do: "tell", who: "project_manager", text: "{client} has paid. You can go ahead with {job}", days: 0 }, { do: "call", who: "sales", text: "Thank {client} for the payment", days: 0 }] } },
  { key: "clean", why: "Cleaners and photographers are booked weeks ahead.", rule: { name: "Get ready for the handover", trigger: { when: "ending", days: 14 }, only: {}, steps: [{ do: "task", who: "project_manager", text: "Book the deep cleaning for {job}", days: 3 }, { do: "task", who: "sales_coordinator", text: "Book the photographer for {job}", days: 5 }] } },
  { key: "photos", why: "Happy clients say yes to photos in the first week.", rule: { name: "Ask happy clients for photos", trigger: { when: "happy" }, only: {}, steps: [{ do: "call", who: "sales", text: "Ask {client} if we may take photos of the finished space", days: 2 }] } },
  { key: "insta", why: "People who write on Instagram want pictures first.", rule: { name: "Instagram leads get pictures", trigger: { when: "lead_new" }, only: { channel: "instagram" }, steps: [{ do: "task", who: "sales", text: "Send {client} three finished projects like theirs", days: 0 }] } },
  { key: "samples", why: "Something to touch closes more deals than one more email.", rule: { name: "Samples before the quotation", trigger: { when: "stage", stage: "design" }, only: {}, steps: [{ do: "task", who: "designer", text: "Put a sample box together for {job}", days: 3 }] } },
];

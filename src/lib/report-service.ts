import "server-only";
import { and, asc, desc, eq, gte, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { clientPayments, clients, expenses, leads, products, siteChanges, siteReports, snags, suppliers, users, type Role } from "@/db/schema";
import type { StudioContext } from "./auth";
import { toCollect } from "./client-money";
import { AREAS } from "./coach";
import { companyOf } from "./coach-service";
import { billedToClients } from "./credit-service";
import { spentBills } from "./expense-service";
import { KINDS, isKind } from "./expenses";
import { ideasOf } from "./idea-service";
import { ownLeads } from "./lead-data";
import { CHANNEL_LABEL, PROJECT_TYPE_LABEL, SALES_DESK, STAGE_LABEL } from "./leads";
import { vatByQuarter } from "./ledger";
import { gotOf, leftNet, leftOf, owedOf } from "./owing";
import { ITEM_STAGE_LABEL, PO_STATUS_LABEL, TRADE_LABEL, addDays, money, today } from "./procurement";
import { listInvoices, listOrders, runningSchedule } from "./procurement-data";
import { auditBills } from "./procurement-service";
import { QUOTE_STATUS_LABEL } from "./quotes";
import { can } from "./roles";
import { CHANGE_SAYS, CREW, SNAG_SAYS, crewText, headcount } from "./site";
import { listJobs, listQuotes } from "./studio-data";
import { onHand } from "./studio-service";
import { writeXlsx, type Cell, type Col, type OutSheet } from "./xlsx-write";

/** The registers a fit-out firm keeps in Excel, made from what is in Fitwise now. Everyone gets what they may see. */

type Report = { key: string; name: string; hint: string; for: (role: Role) => boolean; cols: (ctx: StudioContext) => Col[]; rows: (ctx: StudioContext, get: Shared) => Promise<Cell[][]> };
const owner = alias(users, "report_owner");
const cash = (role: Role) => can(role, "manage_money"), costs = (role: Role) => can(role, "view_costs"), site = (role: Role) => can(role, "view_procurement");
const T = (h: string, w?: number): Col => ({ h, w }), M = (h: string, sum = true): Col => ({ h, k: "money", sum }), D = (h: string): Col => ({ h, k: "day" }), N = (h: string, sum = false): Col => ({ h, k: "num", sum });
const dayOf = (d: Date | null | undefined) => (d ? today(d) : null);
const STATE = { done: "Finished", late: "Late", risk: "At risk", ok: "On track" };

/** Asked for once, however many sheets use it. */
function sharedOf(ctx: StudioContext) {
  const once = <X,>(f: () => Promise<X>) => { let p: Promise<X> | undefined; return () => (p ??= f()); };
  const s = ctx.studio.id;
  return {
    jobs: once(() => listJobs(ctx)),
    paid: once(() => db.select().from(clientPayments).where(eq(clientPayments.studioId, s))),
    bills: once(() => listInvoices(s)),
  };
}
type Shared = ReturnType<typeof sharedOf>;

export const REPORTS: Report[] = [
  {
    key: "enquiries", name: "Enquiries", hint: "Every lead, its stage and who follows it up", for: (r) => SALES_DESK.includes(r),
    cols: () => [D("Date"), T("Client"), T("Company"), T("Phone"), T("Email"), T("Project"), T("Type"), T("Location"), { h: "Area (sq ft)", k: "num" }, M("Budget (AED)"), T("Stage"), T("Salesperson"), T("Came from"), D("Site visit"), D("Decides on"), T("Why lost")],
    rows: async (ctx) => (await db.select({ l: leads, c: clients, who: owner.name }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).leftJoin(owner, eq(owner.id, leads.ownerId))
      .where(and(eq(leads.studioId, ctx.studio.id), can(ctx.role, "view_all_leads") ? undefined : ownLeads({ userId: ctx.user.id, covers: ctx.covers }))).orderBy(desc(leads.createdAt)))
      .map(({ l, c, who }) => [today(l.createdAt), c.name, c.company, c.phone, c.email, l.title, PROJECT_TYPE_LABEL[l.projectType], [l.building, l.community].filter(Boolean).join(", "), l.areaSqft, (l.budgetMaxAed ?? l.budgetMinAed) == null ? null : (l.budgetMaxAed ?? l.budgetMinAed)! * 100, STAGE_LABEL[l.stage], who, CHANNEL_LABEL[l.channel], dayOf(l.visitAt), l.closeOn, l.lostReason]),
  },
  {
    key: "quotations", name: "Quotations", hint: "Numbers, values, and what each one waits for", for: (r) => can(r, "view_catalogue") && r !== "surveyor",
    cols: () => [T("Quotation"), N("Revision"), D("Made on"), T("Client"), T("Project"), T("Status"), T("Salesperson"), T("Estimator"), D("Sent"), D("Opened"), D("Valid until"), M("Before VAT (AED)"), M("VAT (AED)"), M("Total (AED)")],
    rows: async (ctx) => (await listQuotes(ctx, { all: true })).map((q) => {
      const v = q.totals.netFils ? q.totals : null;
      return [q.number, q.version, today(q.createdAt), q.client, q.title, QUOTE_STATUS_LABEL[q.status], q.owner, q.estimator, dayOf(q.sentAt), dayOf(q.viewedAt), q.validUntil, v?.netFils, v?.vatFils, v && { f: (r) => `L${r}+M${r}`, v: v.netFils + v.vatFils }];
    }),
  },
  {
    key: "jobs", name: "Jobs", hint: "Progress, finish day, and the money where you may see it", for: (r) => site(r) || SALES_DESK.includes(r),
    cols: (ctx) => [T("Client"), T("Project"), T("Location"), T("Salesperson"), D("Won on"), D("Start"), D("Finish"), { h: "% done", k: "pct" }, { h: "% planned", k: "pct" }, T("Status"), T("Held up by"), ...(cash(ctx.role) ? [M("Contract value (AED)"), M("Invoiced before VAT (AED)"), M("Not invoiced yet (AED)"), M("Invoiced with VAT (AED)"), M("Received with VAT (AED)"), M("To collect (AED)")] : [])],
    rows: async (ctx, get) => {
      const [jobs, paid] = await Promise.all([get.jobs(), cash(ctx.role) ? get.paid() : []]);
      const of = Map.groupBy(paid, (p) => p.leadId);
      return jobs.map((j): Cell[] => {
        const h = j.health, all = of.get(j.id) ?? [], out = all.filter((p) => p.invoicedOn), sum = (x: typeof all, f: (p: (typeof all)[number]) => number) => x.reduce((n, p) => n + f(p), 0);
        const worth = (j.wonValueAed ?? 0) * 100, net = sum(out, leftNet), gross = sum(all.filter((p) => p.invoicedOn || p.paidOn), leftOf), got = sum(all, gotOf), before = sum(all.filter((p) => p.paidOn && !p.invoicedOn), leftNet);
        return [j.client, j.title, j.community, j.owner, dayOf(j.closedAt), h?.startOn, h?.endOn ?? j.handoverDate, h && h.progress, h && h.planned, j.handedOverAt ? "Handed over" : h ? STATE[h.state] : "No programme", h?.blocked.map((b) => b.blocker).join("; "),
          ...(cash(ctx.role) ? [worth, net + before, { f: (r: number) => `L${r}-M${r}`, v: worth - net - before }, gross, got, { f: (r: number) => `O${r}-P${r}`, v: gross - got }] : [])];
      });
    },
  },
  {
    key: "programme", name: "Programme", hint: "Every step of every running job", for: (r) => site(r) || SALES_DESK.includes(r),
    cols: () => [T("Project"), T("Step"), D("Start"), D("Finish"), { h: "% done", k: "pct" }, N("Days late"), T("Held up by")],
    rows: async (_, get) => { const now = today(); return (await get.jobs()).filter((j) => !j.handedOverAt).flatMap((j) => j.steps.map((s): Cell[] => [j.title, s.name, s.startOn, s.dueOn, s.progress, s.progress < 100 && s.dueOn < now ? Math.round((Date.parse(now) - Date.parse(s.dueOn)) / 86_400_000) : null, s.progress < 100 ? s.blocker : null])); },
  },
  {
    key: "materials", name: "Material schedule", hint: "What to order, by when, and what has arrived", for: site,
    cols: (ctx) => [T("Project"), T("Room"), T("Trade"), T("Item"), T("Description"), T("Unit"), N("Needed"), N("Ordered"), N("Delivered"), N("Still to order"), D("Order by"), D("On site by"), T("Status"), ...(costs(ctx.role) ? [M("Budget rate (AED)", false), M("Budget (AED)")] : [])],
    rows: async (ctx) => (await runningSchedule(ctx.studio.id)).map((i): Cell[] => [i.job, i.room, TRADE_LABEL[i.trade], i.name, i.spec, i.unit, i.needed, i.placed, i.delivered, i.unplaced, i.orderByDay, i.requiredOn, ITEM_STAGE_LABEL[i.stage],
      ...(costs(ctx.role) ? [i.budgetRateFils, i.budgetRateFils == null ? null : { f: (r: number) => `G${r}*N${r}`, v: i.needed * i.budgetRateFils }] : [])]),
  },
  {
    key: "orders", name: "Purchase orders", hint: "LPO register: value, delivery and delay", for: costs,
    cols: () => [T("LPO no."), D("Made on"), T("Supplier"), T("Project"), T("Status"), T("Delivered"), D("Expected"), D("Promised"), N("Days late"), M("Before VAT (AED)")],
    rows: async (ctx) => (await listOrders(ctx.studio.id)).map((o) => [o.number, today(o.createdAt), o.supplier, o.job, PO_STATUS_LABEL[o.status], { full: "All", part: "Part", none: "Nothing yet" }[o.delivery], o.expectedOn, o.promisedOn, o.daysLate || null, o.netFils]),
  },
  {
    key: "suppliers", name: "Suppliers", hint: "Contacts, trades, terms and licences", for: costs,
    cols: () => [T("Supplier"), T("Trade"), T("Contact person"), T("Phone"), T("Email"), T("Address"), T("TRN"), T("Payment terms"), N("Lead time (days)"), D("Licence until"), T("Status")],
    rows: async (ctx) => (await db.select().from(suppliers).where(eq(suppliers.studioId, ctx.studio.id)).orderBy(asc(suppliers.name))).map((s) => [s.name, s.trades.map((t) => TRADE_LABEL[t]).join(", "), s.contactName, s.phone, s.email, s.address, s.trn, s.paymentTerms, s.leadTimeDays, s.licenceExpiry, s.status === "blocked" ? "Blocked" : s.status === "active" ? "Active" : "Not in use"]),
  },
  {
    key: "bills", name: "Supplier bills", hint: "What you owe suppliers, and when", for: costs,
    cols: () => [T("Bill no."), D("Bill date"), T("Supplier"), T("LPO no."), T("Project"), D("Due"), T("Status"), M("Before VAT (AED)"), M("VAT (AED)"), M("Total (AED)"), M("Still to pay (AED)")],
    rows: async (_, get) => (await get.bills()).map((b) => [b.invoiceNo, b.invoicedOn, b.supplier, b.poNumber, b.job, b.dueOn, { pending: "To approve", approved: "To pay", paid: "Paid", rejected: "Rejected" }[b.status], b.netFils, b.vatFils, { f: (r) => `H${r}+I${r}`, v: b.netFils + b.vatFils }, { f: (r) => (b.status === "paid" ? "0" : `J${r}`), v: b.status === "paid" ? 0 : b.netFils + b.vatFils }]),
  },
  {
    key: "payments", name: "Client payments", hint: "Every stage: invoiced, received, still to come", for: cash,
    cols: () => [T("Client"), T("Project"), T("Stage"), T("Invoice no."), D("Invoiced"), D("Due"), N("Days late"), M("Before VAT (AED)"), M("VAT (AED)"), M("Total (AED)"), M("Received (AED)"), D("Paid on"), T("Payment ref."), M("Still to come (AED)")],
    rows: async (_, get) => {
      const [jobs, paid] = await Promise.all([get.jobs(), get.paid()]);
      const job = new Map(jobs.map((j) => [j.id, j])), now = today();
      return paid.filter((p) => job.has(p.leadId) && leftNet(p) > 0).sort((a, b) => a.dueOn.localeCompare(b.dueOn)).map((p) => {
        const late = !p.paidOn && p.dueOn < now ? Math.round((Date.parse(now) - Date.parse(p.dueOn)) / 86_400_000) : null, vat = leftOf(p) - leftNet(p);
        return [job.get(p.leadId)!.client, job.get(p.leadId)!.title, p.name, p.invoiceNo, p.invoicedOn, p.dueOn, late, leftNet(p), vat, { f: (r) => `H${r}+I${r}`, v: leftOf(p) }, gotOf(p), p.paidOn, p.paymentRef, { f: (r) => `J${r}-K${r}`, v: owedOf(p) }];
      });
    },
  },
  {
    key: "spending", name: "Petty cash", hint: "Money spent without an order", for: (r) => r !== "partner",
    cols: () => [D("Date"), T("What for"), T("Kind"), T("Project"), T("Paid to"), T("Spent by"), T("Status"), T("Own money"), D("Paid back"), M("Before VAT (AED)"), M("VAT (AED)"), M("Total (AED)")],
    rows: async (ctx) => (await db.select({ e: expenses, job: leads.title, by: owner.name }).from(expenses).leftJoin(leads, eq(leads.id, expenses.leadId)).leftJoin(owner, eq(owner.id, expenses.byId))
      .where(and(eq(expenses.studioId, ctx.studio.id), can(ctx.role, "approve_spend") || cash(ctx.role) ? undefined : eq(expenses.byId, ctx.user.id))).orderBy(desc(expenses.spentOn)))
      .map(({ e, job, by }) => [e.spentOn, e.what, isKind(e.kind) ? KINDS[e.kind] : e.kind, job ?? "Office", e.paidTo, by, { pending: "To approve", approved: "Approved", rejected: "Refused" }[e.status] ?? e.status, e.ownPocket ? "Yes" : "No", e.repaidOn, e.netFils, e.vatFils, { f: (r) => `J${r}+K${r}`, v: e.netFils + e.vatFils }]),
  },
  {
    key: "changes", name: "Variations", hint: "Extra work, and what the client said", for: costs,
    cols: () => [T("Project"), N("No."), T("Change"), T("Status"), D("Sent"), D("Answered"), N("Extra days"), M("Price before VAT (AED)"), M("Cost (AED)"), M("Difference (AED)")],
    rows: async (ctx) => (await db.select({ c: siteChanges, job: leads.title }).from(siteChanges).innerJoin(leads, eq(leads.id, siteChanges.leadId)).where(eq(siteChanges.studioId, ctx.studio.id)).orderBy(asc(leads.title), asc(siteChanges.no)))
      .map(({ c, job }) => [job, c.no, c.title, CHANGE_SAYS[c.status], dayOf(c.sentAt), dayOf(c.decidedAt), c.extraDays || null, c.netFils, c.costFils, { f: (r) => `H${r}-I${r}`, v: c.netFils - c.costFils }]),
  },
  {
    key: "site", name: "Site diary", hint: "People on site and work done, the last 90 days", for: site,
    cols: () => [D("Date"), T("Project"), N("People", true), T("Trades"), T("Work done"), T("Held up by"), T("Written by")],
    rows: async (ctx) => (await db.select({ r: siteReports, job: leads.title, by: owner.name }).from(siteReports).innerJoin(leads, eq(leads.id, siteReports.leadId)).leftJoin(owner, eq(owner.id, siteReports.authorId)).where(and(eq(siteReports.studioId, ctx.studio.id), gte(siteReports.day, addDays(today(), -90)))).orderBy(desc(siteReports.day)))
      .map(({ r, job, by }) => [r.day, job, headcount(r.crew), crewText(r.crew), r.done, r.heldUp, by]),
  },
  {
    key: "snags", name: "Snag list", hint: "What still has to be put right, and by whom", for: site,
    cols: () => [T("Project"), N("No."), T("Place"), T("Snag"), T("Trade"), T("For"), D("Due"), T("Status"), D("Found"), D("Closed")],
    rows: async (ctx) => (await db.select({ s: snags, job: leads.title, who: owner.name }).from(snags).innerJoin(leads, eq(leads.id, snags.leadId)).leftJoin(owner, eq(owner.id, snags.assigneeId)).where(eq(snags.studioId, ctx.studio.id)).orderBy(asc(leads.title), asc(snags.no)))
      .map(({ s, job, who }) => [job, s.no, s.place, s.title, s.trade && CREW[s.trade], who, s.dueOn, SNAG_SAYS[s.status], today(s.createdAt), dayOf(s.closedAt)]),
  },
  {
    key: "stock", name: "Stock", hint: "What is in the store, and what runs low", for: (r) => can(r, "view_catalogue"),
    cols: (ctx) => [T("Code"), T("Item"), T("Brand"), T("Trade"), T("Unit"), N("In stock"), N("Order again at"), T("Runs low"), ...(costs(ctx.role) ? [M("Cost (AED)", false), M("Value (AED)")] : [])],
    rows: async (ctx) => {
      const rows = await db.select().from(products).where(and(eq(products.studioId, ctx.studio.id), products.active, isNotNull(products.reorderAt))).orderBy(asc(products.name));
      const have = await onHand(db, rows.map((r) => r.id));
      return rows.map((p): Cell[] => { const n = have.get(p.id)!; return [p.code, p.name, p.brand, TRADE_LABEL[p.trade], p.unit, n, p.reorderAt, p.reorderAt! > 0 && n <= p.reorderAt! ? "Yes" : null, ...(costs(ctx.role) ? [p.costFils, { f: (r: number) => `F${r}*I${r}`, v: n * p.costFils }] : [])]; });
    },
  },
  {
    key: "vat", name: "VAT", hint: "Each quarter: charged, paid, and the difference", for: cash,
    cols: () => [T("Quarter"), M("Sales before VAT (AED)"), M("VAT on sales (AED)"), M("Purchases before VAT (AED)"), M("VAT on purchases (AED)"), M("VAT to pay (AED)")],
    rows: async (ctx) => {
      const [out, bills, spent] = await Promise.all([billedToClients(ctx.studio.id), auditBills(db, ctx.studio.id), spentBills(ctx.studio.id)]);
      return vatByQuarter(out, [...bills, ...spent]).map((q) => [q.quarter, q.outNetFils, q.outVatFils, q.inNetFils, q.inVatFils, { f: (r) => `C${r}-E${r}`, v: q.dueFils }]);
    },
  },
];
export const reportsFor = (role: Role) => REPORTS.filter((r) => r.for(role)).map(({ key, name, hint }) => ({ key, name, hint }));

// What to decide -----------------------------------------------------------------------

export type Decision = { key: string; say: string; why: string; worthFils: number | null; days: number | null; who: string | null; area: string; href: string };
/** The most pressing first. A manager gets the whole company, everyone else what waits for them. */
export async function decisionsOf(ctx: StudioContext, get = sharedOf(ctx)): Promise<Decision[]> {
  const [list, gap] = await Promise.all([
    can(ctx.role, "manage_team")
      ? companyOf(ctx).then((c) => c.all.map((m): Decision => ({ key: m.key, say: m.task, why: m.why, worthFils: m.worthFils, days: m.days || null, who: m.who, area: AREAS[m.area], href: m.href })))
      : ideasOf(ctx).then((all) => all.map((i): Decision => ({ key: i.key, say: i.say, why: i.why, worthFils: null, days: null, who: null, area: i.yes, href: i.href }))),
    cash(ctx.role) ? cashAhead(ctx.studio.id, get) : null,
  ]);
  return [...(gap && gap.shortFils > 0 ? [{ key: "cash", say: `Find ${money(gap.shortFils)} for the next 30 days`, why: `${money(gap.outFils)} goes to suppliers and ${money(gap.inFils)} is due from clients${gap.lateFils ? `, ${money(gap.lateFils)} of it late already` : ""}`, worthFils: gap.shortFils, days: null, who: null, area: AREAS.cash, href: "/accounts" }] : []), ...list].slice(0, 60);
}
/** Clients' payments and suppliers' bills that fall due in 30 days, late ones included. */
export async function cashAhead(studioId: string, get?: Shared) {
  const [{ rows }, bills] = await Promise.all([toCollect(studioId), get ? get.bills() : listInvoices(studioId)]);
  const now = today(), till = addDays(now, 30), due = rows.filter((r) => r.dueOn <= till);
  const inFils = due.reduce((n, r) => n + r.grossFils, 0), lateFils = due.filter((r) => r.dueOn < now).reduce((n, r) => n + r.grossFils, 0);
  const outFils = bills.filter((b) => b.status !== "paid" && (!b.dueOn || b.dueOn <= till)).reduce((n, b) => n + b.netFils + b.vatFils, 0);
  return { inFils, lateFils, outFils, shortFils: outFils - inFils };
}

// The file -----------------------------------------------------------------------------

/** One report, or everything this person may see: the decisions first, then the list of sheets. Null when it isn't theirs. */
export async function reportFile(ctx: StudioContext, key: string | null): Promise<{ name: string; file: Buffer } | null> {
  const mine = REPORTS.filter((r) => r.for(ctx.role) && (!key || r.key === key));
  if (!mine.length) return null;
  const get = sharedOf(ctx);
  const [sheets, decide] = await Promise.all([
    Promise.all(mine.map(async (r): Promise<OutSheet> => ({ name: r.name, title: r.name, cols: r.cols(ctx), rows: await r.rows(ctx, get) }))),
    key ? null : decisionsOf(ctx, get),
  ]);
  const now = new Date(), when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }).format(now);
  if (decide)
    sheets.unshift(
      { name: "Decide", title: "What to decide now", cols: [N("No."), T("What to do", 52), T("Why", 60), M("At stake (AED)", false), N("Days waiting"), T("Who", 20), T("Area", 12)], rows: decide.map((d, n) => [n + 1, d.say, d.why, d.worthFils, d.days, d.who, d.area]) },
      { name: "Contents", title: "All sheets", cols: [T("Sheet", 24), T("What it shows", 56), N("Rows")], rows: sheets.map((s, n) => [s.name, mine[n].hint, s.rows.length]), opens: (n) => mine[n].name },
    );
  const slug = ctx.studio.name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "studio";
  return { name: `${slug}-${key ?? "reports"}-${today(now)}.xlsx`, file: writeXlsx(sheets, `${ctx.studio.name}, ${when}`) };
}

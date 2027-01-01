import type { PayStatus } from "@/lib/pay";
import type { Label, PaidKind } from "@/lib/bank";
import type { QuestionKind, QuestionStatus } from "@/lib/questions";
import type { CauseKey, DelayStatus } from "@/lib/terms";
import type { BoqNote } from "@/lib/boq";
import type { DraftNote } from "@/lib/estimate";
import type { GateKind, PassItem, PassStatus } from "@/lib/gate";
import type { TruckKey } from "@/lib/logistics";
import type { DesignKind } from "@/lib/approvals";
import type { DesignOption } from "@/lib/design-options";
import type { PlanStep } from "@/lib/funnel";
import type { AllyKind } from "@/lib/allies";
import type { Only, OwnStep, Trigger } from "@/lib/own-rules";
import type { Handover } from "@/lib/lifecycle";
import type { Level } from "@/lib/levels";
import type { ListingStatus, OrderStatus, PayBy, ShopStatus } from "@/lib/marketplace";
import type { Segment } from "@/lib/segments";
import type { MakingRates, RoomData } from "@/lib/cabinet";
import type { Availability, MaterialKind, Pattern } from "@/lib/materials";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { Weights } from "../lib/vendor-rating";
import type { BillTo } from "../lib/billing";
import type { Briefing, Paper, SitePeople, WorkKey } from "../lib/safety";
import type { ChangeStatus, Crew, CrewKey, SnagStatus } from "../lib/site";

export const roleEnum = pgEnum("role", [
  "owner",
  "sales_manager",
  "salesperson",
  "surveyor",
  "designer",
  "estimator",
  "project_manager",
  "partner",
  "sales_coordinator",
  "buyer",
  "accountant",
]);

export const studioKindEnum = pgEnum("studio_kind", ["studio", "freelance"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  /** Counts up when every other sign-in has to end. A session with an older number is over. */
  sessionNo: integer("session_no").notNull().default(0),
  /** SHA-256 of the code that lets someone back in who forgot their password. */
  recoveryHash: text("recovery_hash"),
  /** The secret of their authenticator app, sealed. It only counts once `twoStepAt` is set. */
  twoStepSecret: text("two_step_secret"),
  twoStepAt: timestamp("two_step_at", { withTimezone: true }),
  /** The last code that was used, so none works twice. */
  twoStepUsed: integer("two_step_used").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const studios = pgTable("studios", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: studioKindEnum("kind").notNull().default("studio"),
  brandColor: text("brand_color").notNull().default("#ab4727"),
  logoUrl: text("logo_url"),
  /** UAE tax registration number and address, printed on purchase orders. */
  trn: text("trn"),
  address: text("address"),
  minMarginPct: integer("min_margin_pct").notNull().default(20),
  paymentTerms: text("payment_terms").notNull().default("40% advance, 40% on progress, 20% on handover"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

const day = (name: string) => date(name, { mode: "string" });

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    /** The last days the assistant said good morning and looked back. */
    briefedOn: day("briefed_on"),
    wrappedOn: day("wrapped_on"),
    /** Sales to win each month, before VAT. For people who sell. */
    monthlyTargetAed: integer("monthly_target_aed"),
    /** Commission on what they sell, in hundredths of a percent, earned as the client pays. */
    commissionBps: integer("commission_bps").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("memberships_user_studio").on(t.userId, t.studioId), index("memberships_studio").on(t.studioId)],
);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: roleEnum("role").notNull(),
  token: text("token").notNull().unique(),
  invitedById: uuid("invited_by_id").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Role = (typeof roleEnum.enumValues)[number];
export type User = typeof users.$inferSelect;
export type Studio = typeof studios.$inferSelect;

// ---------------------------------------------------------------------------
// Week 2: leads, clients, activity log, partners
// ---------------------------------------------------------------------------

export const leadStageEnum = pgEnum("lead_stage", [
  "new",
  "qualified",
  "survey",
  "design",
  "quoted",
  "negotiation",
  "won",
  "lost",
]);

export const leadSourceEnum = pgEnum("lead_source", ["self", "partner"]);

export const leadChannelEnum = pgEnum("lead_channel", [
  "website",
  "whatsapp",
  "instagram",
  "phone",
  "walk_in",
  "referral",
  "repeat_client",
  "other",
]);

export const projectTypeEnum = pgEnum("project_type", [
  "villa",
  "apartment",
  "office",
  "retail",
  "f_and_b",
  "hospitality",
  "other",
]);

export const scopeEnum = pgEnum("scope", ["full_fit_out", "renovation", "joinery", "furniture", "design_only"]);

export const activityTypeEnum = pgEnum("activity_type", [
  "note",
  "call",
  "whatsapp",
  "email",
  "meeting",
  "site_visit",
  "stage_change",
  "assignment",
  "system",
]);

export const commissionTypeEnum = pgEnum("commission_type", ["percent", "fixed"]);

export const studioSettings = pgTable("studio_settings", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
  speedToLeadMinutes: integer("speed_to_lead_minutes").notNull().default(15),
  roundRobinCursor: integer("round_robin_cursor").notNull().default(0),
  /** Purchase orders above this net value (AED) need a manager's approval. */
  poApprovalLimitAed: integer("po_approval_limit_aed").notNull().default(10_000),
  /** Above these the owner has to say yes: orders by their net value, quotations by theirs. Null = one manager is enough. */
  ownerOrderAed: integer("owner_order_aed"),
  ownerQuoteAed: integer("owner_quote_aed"),
  /** Who says the owner's yes while the owner is away, up to and including a day. */
  standInId: uuid("stand_in_id").references(() => users.id, { onDelete: "set null" }),
  standInUntil: day("stand_in_until"),
  /** What an hour in the studio's own workshop costs, with machines and rent. Null = not set yet. */
  workshopRateFils: integer("workshop_rate_fils"),
  /** Awards made with fewer supplier quotes than this need a written reason. */
  minQuotes: integer("min_quotes").notNull().default(3),
  /** How much each thing counts in a supplier's score. Null = the usual shares. */
  vendorWeights: jsonb("vendor_weights").$type<Weights>(),
  /** Bills up to this total (AED, incl. VAT) that pass every check are approved without a person. 0 = off. */
  autoApproveBillsAed: integer("auto_approve_bills_aed").notNull().default(0),
  /** Codes in the studio's own chart of accounts, used in the journal. */
  codeMaterials: text("code_materials").notNull().default("5000"),
  codeInputVat: text("code_input_vat").notNull().default("1300"),
  codePayables: text("code_payables").notNull().default("2000"),
  codeBank: text("code_bank").notNull().default("1000"),
  codeCosts: text("code_costs").notNull().default("5100"),
  /** SHA-256 of the key that accounting software uses to read the accounts feed. */
  accountsKeyHash: text("accounts_key_hash").unique(),
  /** The month the financial year starts, January = 1. */
  taxYearStart: integer("tax_year_start").notNull().default(1),
  /** The address of the public enquiry page. Null = switched off. */
  enquiryToken: text("enquiry_token").unique(),
  /** The referral programme for clients: what they get, and what their friend gets. */
  friendRewardAed: integer("friend_reward_aed").notNull().default(0),
  friendGift: text("friend_gift"),
  /** When someone last downloaded a copy of everything. */
  backedUpAt: timestamp("backed_up_at", { withTimezone: true }),
  /** When clients can book a site visit: days of the week from Sunday = 0, and hours in Dubai. */
  visitDays: integer("visit_days").array().notNull().default([1, 2, 3, 4, 5, 6]),
  visitFrom: integer("visit_from").notNull().default(9),
  visitTo: integer("visit_to").notNull().default(18),
  /** Fitwise gives out each morning's most important moves by itself. */
  giveOut: boolean("give_out").notNull().default(false),
  /** Everyone is asked for a weekly report on Friday morning. */
  weeklyReports: boolean("weekly_reports").notNull().default(false),
  /** Whoever approves, sees money or manages people has to use two-step sign-in. */
  needTwoStep: boolean("need_two_step").notNull().default(false),
  /** Questions that Fitwise can't answer by itself go to Claude, a service outside of it. */
  useClaude: boolean("use_claude").notNull().default(false),
  /** Which papers each kind of thing needs, where it differs from how it comes, and who signed the list. */
  buyPapers: jsonb("buy_papers").$type<Record<string, ("approval" | "test")[]>>(),
  buyPapersBy: text("buy_papers_by"),
  buyPapersAt: timestamp("buy_papers_at", { withTimezone: true }),
});

/** What Claude cost on a day, in millionths of a US dollar: one row for everything, and one a studio. */
export const assistantUse = pgTable("assistant_use", { day: day("day").notNull(), key: text("key").notNull(), micro: bigint("micro", { mode: "number" }).notNull().default(0), calls: integer("calls").notNull().default(0) }, (t) => [primaryKey({ columns: [t.day, t.key] })]);


export const partnerProfiles = pgTable(
  "partner_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: uuid("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    company: text("company"),
    commissionType: commissionTypeEnum("commission_type").notNull().default("percent"),
    /** Percent (e.g. 5 = 5%) or a fixed amount in AED. */
    commissionValue: integer("commission_value").notNull().default(5),
  },
  (t) => [uniqueIndex("partner_profiles_studio_user").on(t.studioId, t.userId)],
);

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  company: text("company"),
  /** Who invoices are made out to. */
  billTo: jsonb("bill_to").$type<BillTo>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("clients_studio").on(t.studioId)]);

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  source: leadSourceEnum("source").notNull().default("self"),
  channel: leadChannelEnum("channel").notNull().default("other"),
  partnerUserId: uuid("partner_user_id").references(() => users.id, { onDelete: "set null" }),
  projectType: projectTypeEnum("project_type").notNull(),
  /** Kind of customer, when the team chose one. Otherwise worked out from the job. */
  segment: text("segment").$type<Segment>(),
  scope: scopeEnum("scope").notNull().default("full_fit_out"),
  community: text("community"),
  building: text("building"),
  areaSqft: integer("area_sqft"),
  budgetMinAed: integer("budget_min_aed"),
  budgetMaxAed: integer("budget_max_aed"),
  timelineWeeks: integer("timeline_weeks"),
  notes: text("notes"),
  stage: leadStageEnum("stage").notNull().default("new"),
  stageAt: timestamp("stage_at", { withTimezone: true }).notNull().defaultNow(),
  score: integer("score").notNull().default(0),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }),
  firstContactAt: timestamp("first_contact_at", { withTimezone: true }),
  wonValueAed: integer("won_value_aed"),
  lostReason: text("lost_reason"),
  lostCompetitor: text("lost_competitor"),
  lostCompetitorPriceAed: integer("lost_competitor_price_aed"),
  /** Lets the client book or move the site visit without signing in. */
  visitToken: uuid("visit_token").notNull().unique().defaultRandom(),
  visitAt: timestamp("visit_at", { withTimezone: true }),
  /** The client's page while the job is on site. */
  jobToken: uuid("job_token").notNull().unique().defaultRandom(),
  handedOverAt: timestamp("handed_over_at", { withTimezone: true }),
  handedOverBy: text("handed_over_by"),
  /** Where it stood when it was lost. */
  lostStage: leadStageEnum("lost_stage"),
  /** What brought them in, when it was one of the studio's campaigns. */
  campaignId: uuid("campaign_id").references((): AnyPgColumn => campaigns.id, { onDelete: "set null" }),
  /** The day the client said they will decide. */
  closeOn: date("close_on"),
  /** What sales tells the project team when the job is won. */
  handover: jsonb("handover").$type<Handover>(),
  /** The happy client who sent them. */
  referredById: uuid("referred_by_id").references((): AnyPgColumn => leads.id, { onDelete: "set null" }),
  /** The building manager, broker or other partner who sent them. */
  allyId: uuid("ally_id").references((): AnyPgColumn => allies.id, { onDelete: "set null" }),
  /** Answers to the questions for this kind of customer. */
  answers: jsonb("answers").$type<Record<string, string>>().notNull().default({}),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [index("leads_studio_stage").on(t.studioId, t.stage), index("leads_client").on(t.clientId)]);

export const activities = pgTable("activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  type: activityTypeEnum("type").notNull(),
  body: text("body").notNull(),
  /** Visible to the referring partner on their portal. */
  partnerVisible: boolean("partner_visible").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("activities_lead").on(t.leadId, t.createdAt), index("activities_studio").on(t.studioId, t.createdAt)]);

export type Lead = typeof leads.$inferSelect;
export type LeadStage = (typeof leadStageEnum.enumValues)[number];
export type LeadChannel = (typeof leadChannelEnum.enumValues)[number];
export type ProjectType = (typeof projectTypeEnum.enumValues)[number];
export type ActivityType = (typeof activityTypeEnum.enumValues)[number];

// ---------------------------------------------------------------------------
// Sign-in throttling
// ---------------------------------------------------------------------------

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** SHA-256 of the email or IP, so failed attempts don't store personal data. */
    keyHash: text("key_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_attempts_key").on(t.keyHash, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Procurement and supply chain
//
// Money is stored in fils (1 AED = 100 fils) as whole numbers, so totals never
// pick up floating-point errors. All rates and budgets exclude VAT.
// ---------------------------------------------------------------------------

export const tradeEnum = pgEnum("trade", [
  "demolition",
  "partitions",
  "ceilings",
  "flooring",
  "joinery",
  "painting",
  "mep",
  "lighting",
  "sanitary",
  "stone_tile",
  "glass_metal",
  "furniture",
  "soft_furnishings",
  "appliances",
  "other",
]);

export const supplierStatusEnum = pgEnum("supplier_status", ["active", "on_hold", "blocked"]);
export const rfqStatusEnum = pgEnum("rfq_status", ["open", "awarded", "cancelled"]);
export const quoteStatusEnum = pgEnum("quote_status", ["invited", "quoted", "declined"]);
export const poStatusEnum = pgEnum("po_status", [
  "draft",
  "pending_approval",
  "approved",
  "sent",
  "acknowledged",
  "closed",
  "cancelled",
]);
export const poProgressEnum = pgEnum("po_progress", [
  "not_started",
  "in_production",
  "ready",
  "shipped",
  "customs",
  "out_for_delivery",
]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["pending", "approved", "paid", "rejected"]);
export const docKindEnum = pgEnum("doc_kind", ["rfq", "po", "grn", "qt", "inv", "cn", "trip", "gp"]);

const fils = (name: string) => bigint(name, { mode: "number" });
const qty = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const studioRef = () =>
  uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" });

/** Gap-free document numbers per studio (PO-0001, RFQ-0001, GRN-0001). */
export const docCounters = pgTable(
  "doc_counters",
  {
    studioId: studioRef(),
    kind: docKindEnum("kind").notNull(),
    last: integer("last").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.studioId, t.kind] })],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    name: text("name").notNull(),
    trades: tradeEnum("trades").array().notNull().default([]),
    status: supplierStatusEnum("status").notNull().default("active"),
    contactName: text("contact_name"),
    email: text("email"),
    phone: text("phone"),
    address: text("address"),
    country: text("country").notNull().default("UAE"),
    /** A supplier without a TRN is not VAT registered, so its orders carry no VAT. */
    trn: text("trn"),
    licenceNo: text("licence_no"),
    licenceExpiry: day("licence_expiry"),
    leadTimeDays: integer("lead_time_days"),
    /** The studio fetches from them. Otherwise they deliver. */
    collect: boolean("collect").notNull().default(false),
    paymentTerms: text("payment_terms"),
    advancePct: integer("advance_pct").notNull().default(0),
    notes: text("notes"),
    /** The private address where they keep their products and stock up to date. Null = switched off. */
    token: text("token").unique(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    /** The last time they added or confirmed something. */
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    /** The language Fitwise writes to them in. */
    lang: text("lang").$type<"en" | "ar">().notNull().default("en"),
    /** They agreed to get WhatsApp messages that Fitwise sends by itself. */
    whatsapp: boolean("whatsapp").notNull().default(false),
    /** Decided by a person: always asked first, or never. Null = the record decides. */
    prefer: boolean("prefer"),
    preferWhy: text("prefer_why"),
    preferBy: text("prefer_by"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("suppliers_studio_name").on(t.studioId, sql`lower(${t.name})`),
    check("suppliers_advance", sql`${t.advancePct} between 0 and 100`),
  ],
);

/** A supplier's score as it was: one row when it changes. */
export const supplierRatings = pgTable(
  "supplier_ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
    day: day("day").notNull(),
    points: integer("points").notNull(),
    tier: text("tier").notNull(),
  },
  (t) => [uniqueIndex("supplier_ratings_day").on(t.supplierId, t.day)],
);

/** Procurement set-up for a won lead. The lead is the project. */
export const procurementProjects = pgTable(
  "procurement_projects",
  {
    leadId: uuid("lead_id")
      .primaryKey()
      .references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    budgetFils: fils("budget_fils").notNull().default(0),
    /** Labour, subcontractors, permits and site costs, for the margin forecast. */
    otherCostsFils: fils("other_costs_fils").notNull().default(0),
    siteAddress: text("site_address"),
    siteContact: text("site_contact"),
    siteContactPhone: text("site_contact_phone"),
    deliveryNotes: text("delivery_notes"),
    handoverDate: day("handover_date"),
    createdAt: createdAt(),
  },
  (t) => [index("procurement_projects_studio").on(t.studioId)],
);

const projectRef = () =>
  uuid("lead_id")
    .notNull()
    .references(() => procurementProjects.leadId, { onDelete: "cascade" });

/** The material schedule: everything the job needs to buy. */
export const procurementItems = pgTable(
  "procurement_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    /** The catalogue product it is. Then the store is looked at before anything is bought. */
    productId: uuid("product_id").references((): AnyPgColumn => products.id, { onDelete: "set null" }),
    room: text("room"),
    trade: tradeEnum("trade").notNull().default("other"),
    name: text("name").notNull(),
    spec: text("spec"),
    unit: text("unit").notNull(),
    quantity: qty("quantity").notNull(),
    wastagePct: integer("wastage_pct").notNull().default(0),
    budgetRateFils: fils("budget_rate_fils"),
    requiredOn: day("required_on"),
    leadTimeDays: integer("lead_time_days"),
    /** Details that someone said don't matter for this one, see lib/buy-check. */
    skips: text("skips").array().notNull().default([]),
    /** One piece made first, to see it, of this other item. What was learnt from it goes to that item. */
    mockupOf: uuid("mockup_of").references((): AnyPgColumn => procurementItems.id, { onDelete: "cascade" }),
    mockupNote: text("mockup_note"),
    mockupDoneAt: timestamp("mockup_done_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("procurement_items_studio").on(t.studioId),
    index("procurement_items_mockup").on(t.mockupOf),
    index("procurement_items_product").on(t.productId),
    index("procurement_items_lead").on(t.leadId),
    check("procurement_items_qty", sql`${t.quantity} > 0`),
    check("procurement_items_wastage", sql`${t.wastagePct} between 0 and 100`),
  ],
);

/** A thing on a job's list that the studio makes in its own workshop instead of buying it. */
export const builds = pgTable(
  "builds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    itemId: uuid("item_id").notNull().references(() => procurementItems.id, { onDelete: "cascade" }),
    quantity: qty("quantity").notNull(),
    stage: text("stage").$type<"to_make" | "making" | "made" | "out" | "stopped">().notNull().default("to_make"),
    dueOn: day("due_on").notNull(),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    /** The plan: hours at the rate of that day, and what is taken from the store. */
    plannedMinutes: integer("planned_minutes").notNull(),
    rateFils: integer("rate_fils").notNull(),
    plannedMaterialsFils: fils("planned_materials_fils").notNull().default(0),
    note: text("note"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    madeAt: timestamp("made_at", { withTimezone: true }),
    checkedById: uuid("checked_by_id").references(() => users.id, { onDelete: "set null" }),
    outAt: timestamp("out_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("builds_studio").on(t.studioId, t.stage),
    index("builds_lead").on(t.leadId),
    index("builds_item").on(t.itemId),
    check("builds_values", sql`${t.quantity} > 0 and ${t.plannedMinutes} > 0 and ${t.rateFils} > 0 and ${t.plannedMaterialsFils} >= 0 and ${t.stage} in ('to_make', 'making', 'made', 'out', 'stopped')`),
  ],
);
/** Who worked on it, how long, and what an hour cost that day. */
export const buildHours = pgTable(
  "build_hours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    buildId: uuid("build_id").notNull().references(() => builds.id, { onDelete: "cascade" }),
    who: text("who").notNull(),
    day: day("day").notNull(),
    minutes: integer("minutes").notNull(),
    rateFils: integer("rate_fils").notNull(),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("build_hours_build").on(t.buildId), index("build_hours_day").on(t.studioId, t.day), check("build_hours_values", sql`${t.minutes} between 1 and 1440 and ${t.rateFils} >= 0`)],
);

/** What was changed on the list of things to buy, and how far buying was by then. */
export const itemChanges = pgTable(
  "item_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    itemId: uuid("item_id").notNull().references(() => procurementItems.id, { onDelete: "cascade" }),
    stage: text("stage").$type<"planned" | "asked" | "ordered">().notNull(),
    was: text("was").notNull(),
    now: text("now").notNull(),
    why: text("why"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    byName: text("by_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("item_changes_studio").on(t.studioId, t.createdAt), index("item_changes_lead").on(t.leadId), index("item_changes_item").on(t.itemId)],
);

/** Design, estimation and procurement each say that the list is right before anything is bought. */
export const scheduleSigns = pgTable(
  "schedule_signs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    side: text("side").$type<"design" | "estimation" | "buying">().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    byName: text("by_name").notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("schedule_signs_one").on(t.leadId, t.side)],
);

export const rfqs = pgTable(
  "rfqs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    number: text("number").notNull(),
    title: text("title").notNull(),
    dueOn: day("due_on").notNull(),
    notes: text("notes"),
    status: rfqStatusEnum("status").notNull().default("open"),
    awardReason: text("award_reason"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("rfqs_studio_number").on(t.studioId, t.number), index("rfqs_lead").on(t.leadId)],
);

export const rfqItems = pgTable(
  "rfq_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => procurementItems.id, { onDelete: "cascade" }),
    /** Copied when the RFQ is raised, so every supplier prices the same thing. */
    name: text("name").notNull(),
    spec: text("spec"),
    unit: text("unit").notNull(),
    quantity: qty("quantity").notNull(),
    /** What the list doesn't say, so each supplier is asked to write it: keys of lib/buy-check. */
    asks: text("asks").array().notNull().default([]),
  },
  (t) => [uniqueIndex("rfq_items_unique").on(t.rfqId, t.itemId), index("rfq_items_item").on(t.itemId)],
);

/** One supplier's place on an RFQ, and their quote once it arrives. */
export const rfqQuotes = pgTable(
  "rfq_quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    status: quoteStatusEnum("status").notNull().default("invited"),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    deliveryFils: fils("delivery_fils").notNull().default(0),
    leadTimeDays: integer("lead_time_days"),
    validUntil: day("valid_until"),
    paymentTerms: text("payment_terms"),
    note: text("note"),
    /** Days to pay that the studio asked for, and what they said. */
    termsDays: integer("terms_days"),
    termsAskedAt: timestamp("terms_asked_at", { withTimezone: true }),
    termsYes: boolean("terms_yes"),
  },
  (t) => [uniqueIndex("rfq_quotes_unique").on(t.rfqId, t.supplierId), index("rfq_quotes_supplier").on(t.supplierId)],
);

export const rfqQuoteLines = pgTable(
  "rfq_quote_lines",
  {
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => rfqQuotes.id, { onDelete: "cascade" }),
    rfqItemId: uuid("rfq_item_id")
      .notNull()
      .references(() => rfqItems.id, { onDelete: "cascade" }),
    rateFils: fils("rate_fils").notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.quoteId, t.rfqItemId] }), check("rfq_quote_lines_rate", sql`${t.rateFils} > 0`)],
);

/** A better price the studio asked for, one line of one quote at a time. */
export const rfqAsks = pgTable(
  "rfq_asks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quoteId: uuid("quote_id").notNull().references(() => rfqQuotes.id, { onDelete: "cascade" }),
    rfqItemId: uuid("rfq_item_id").notNull().references(() => rfqItems.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    /** Their price when it was asked, the one asked for, and what they answered. */
    rateFils: fils("rate_fils").notNull(),
    targetFils: fils("target_fils").notNull(),
    answerFils: fils("answer_fils"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    askedById: uuid("asked_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("rfq_asks_round").on(t.quoteId, t.rfqItemId, t.round), check("rfq_asks_target", sql`${t.targetFils} > 0 and ${t.targetFils} < ${t.rateFils}`)],
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: projectRef(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    rfqId: uuid("rfq_id").references(() => rfqs.id, { onDelete: "set null" }),
    number: text("number").notNull(),
    status: poStatusEnum("status").notNull().default("draft"),
    progress: poProgressEnum("progress").notNull().default("not_started"),
    token: text("token").notNull().unique(),
    subtotalFils: fils("subtotal_fils").notNull().default(0),
    discountFils: fils("discount_fils").notNull().default(0),
    deliveryFils: fils("delivery_fils").notNull().default(0),
    vatPct: integer("vat_pct").notNull().default(5),
    netFils: fils("net_fils").notNull().default(0),
    vatFils: fils("vat_fils").notNull().default(0),
    totalFils: fils("total_fils").notNull().default(0),
    advancePct: integer("advance_pct").notNull().default(0),
    paymentTerms: text("payment_terms"),
    deliveryAddress: text("delivery_address"),
    notes: text("notes"),
    /** The date the studio ordered for. Supplier punctuality is measured on it. */
    expectedOn: day("expected_on"),
    /** The supplier's latest promise. */
    promisedOn: day("promised_on"),
    approvalReasons: text("approval_reasons").array().notNull().default([]),
    /** Large enough to need the owner's yes. A manager may look at it first. */
    ownerSays: boolean("owner_says").notNull().default(false),
    checkedById: uuid("checked_by_id").references(() => users.id, { onDelete: "set null" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedById: uuid("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    approvedById: uuid("approved_by_id").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedBy: text("acknowledged_by"),
    closeReason: text("close_reason"),
    /** Why this supplier, when nobody else was asked. */
    singleReason: text("single_reason"),
    /** The supplier checked the lines and something isn't right. Cleared by an answer. */
    query: text("query"),
    queryAt: timestamp("query_at", { withTimezone: true }),
    queryAnswer: text("query_answer"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("purchase_orders_studio_number").on(t.studioId, t.number),
    index("purchase_orders_lead").on(t.leadId),
    index("purchase_orders_supplier").on(t.supplierId),
    index("purchase_orders_studio_status").on(t.studioId, t.status),
    check("purchase_orders_net", sql`${t.netFils} >= 0`),
  ],
);

export const poLines = pgTable(
  "po_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => procurementItems.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    spec: text("spec"),
    unit: text("unit").notNull(),
    quantity: qty("quantity").notNull(),
    rateFils: fils("rate_fils").notNull().default(0),
    /** What the supplier wrote about it with their price. It is part of what was ordered. */
    confirmed: text("confirmed"),
  },
  (t) => [
    uniqueIndex("po_lines_unique").on(t.poId, t.itemId),
    index("po_lines_item").on(t.itemId),
    check("po_lines_qty", sql`${t.quantity} > 0`),
    check("po_lines_rate", sql`${t.rateFils} >= 0`),
  ],
);

export type SupplyKind = "price" | "better" | "confirm" | "advance" | "halfway" | "ready" | "driver" | "tomorrow" | "late" | "pickup" | "place" | "own" | "ask" | "papers" | "list";
/**
 * What has to be said to a supplier, in the order it comes up. The key keeps one from being said twice.
 * Fitwise writes it; a person sends it with one tap, or it goes by itself where WhatsApp is connected.
 */
/** The people who sell for a supplier, beside the main contact on the supplier itself. */
export const supplierPeople = pgTable(
  "supplier_people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    /** What this person sells. Empty means everything. */
    trades: tradeEnum("trades").array().notNull().default([]),
    lang: text("lang").$type<"en" | "ar">().notNull().default("en"),
    /** They agreed to messages that Fitwise sends by itself. */
    whatsapp: boolean("whatsapp").notNull().default(false),
    /** Left out until this day: on leave. */
    awayUntil: day("away_until"),
    createdAt: createdAt(),
  },
  (t) => [index("supplier_people_supplier").on(t.supplierId)],
);

export const supplierMessages = pgTable(
  "supplier_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").references(() => rfqQuotes.id, { onDelete: "cascade" }),
    /** Which of their people. Null is the main contact. */
    personId: uuid("person_id").references(() => supplierPeople.id, { onDelete: "set null" }),
    key: text("key").notNull(),
    kind: text("kind").$type<SupplyKind>().notNull(),
    /** A message to send, or a call to make once messages go unanswered. */
    way: text("way").$type<"write" | "call">().notNull(),
    state: text("state").$type<"ready" | "sending" | "sent" | "failed" | "done">().notNull().default("ready"),
    /** Sent by Fitwise itself. */
    auto: boolean("auto").notNull().default(false),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentById: uuid("sent_by_id").references(() => users.id, { onDelete: "set null" }),
    /** WhatsApp's own number for it. */
    waId: text("wa_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** What came of a call, or why it couldn't be sent. */
    note: text("note"),
    /** A person's own question, in their words. */
    body: text("body"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("supplier_messages_key").on(t.studioId, t.key), index("supplier_messages_supplier").on(t.supplierId, t.createdAt), index("supplier_messages_wa").on(t.waId), index("supplier_messages_po").on(t.poId)],
);
/** What suppliers write back on WhatsApp. A person says what it means before anything changes. */
export const supplierReplies = pgTable(
  "supplier_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").references(() => rfqQuotes.id, { onDelete: "cascade" }),
    /** Which of their people. Null is the main contact. */
    personId: uuid("person_id").references(() => supplierPeople.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    /** A quotation they sent as a PDF or a photo. */
    fileName: text("file_name"),
    fileType: text("file_type"),
    file: bytea("file"),
    waId: text("wa_id").unique(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("supplier_replies_open").on(t.studioId, t.createdAt)],
);

/** What happens to goods that aren't what the client approved: sent back, the client is asked, or the client took them. */
export type InsteadOutcome = "back" | "asked" | "taken";

/** Goods received notes. */
export const receipts = pgTable(
  "receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    receivedOn: day("received_on").notNull(),
    deliveryNoteNo: text("delivery_note_no"),
    note: text("note"),
    receivedById: uuid("received_by_id").references(() => users.id, { onDelete: "set null" }),
    /** It went to the studio's own store and waits there for its job. It isn't free stock. */
    inStore: boolean("in_store").notNull().default(false),
    /** The day the last of it went on to site. */
    sentOn: day("sent_on"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("receipts_studio_number").on(t.studioId, t.number), index("receipts_po").on(t.poId), index("receipts_held").on(t.studioId).where(sql`${t.inStore} and ${t.sentOn} is null`)],
);

export const receiptLines = pgTable(
  "receipt_lines",
  {
    receiptId: uuid("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    poLineId: uuid("po_line_id")
      .notNull()
      .references(() => poLines.id, { onDelete: "cascade" }),
    accepted: qty("accepted").notNull().default(0),
    rejected: qty("rejected").notNull().default(0),
    /** Of what was accepted into the store: how much has gone on to site. */
    sent: qty("sent").notNull().default(0),
    rejectReason: text("reject_reason"),
    /** The code read off the box. */
    code: text("code"),
    /** What came in place of the material the client approved. It is set aside until someone decides. */
    instead: text("instead"),
    outcome: text("outcome").$type<InsteadOutcome>(),
    settledOn: day("settled_on"),
    /** The client is asked whether they take it. */
    questionId: uuid("question_id").references((): AnyPgColumn => jobQuestions.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.receiptId, t.poLineId] }),
    index("receipt_lines_po_line").on(t.poLineId),
    index("receipt_lines_question").on(t.questionId),
    check("receipt_lines_outcome", sql`${t.outcome} is null or (${t.instead} is not null and ${t.outcome} in ('back', 'asked', 'taken'))`),
    check("receipt_lines_qty", sql`${t.accepted} >= 0 and ${t.rejected} >= 0`),
  ],
);

export const supplierInvoices = pgTable(
  "supplier_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    invoiceNo: text("invoice_no").notNull(),
    invoicedOn: day("invoiced_on").notNull(),
    dueOn: day("due_on"),
    netFils: fils("net_fils").notNull(),
    vatFils: fils("vat_fils").notNull(),
    status: invoiceStatusEnum("status").notNull().default("pending"),
    /** Why it was approved despite a failed match, or why it was rejected. */
    decisionReason: text("decision_reason"),
    decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    paidOn: day("paid_on"),
    paymentRef: text("payment_ref"),
    /** Audit findings a manager has looked at, word for word. A finding that changes comes back. */
    auditCleared: text("audit_cleared").array().notNull().default(sql`'{}'::text[]`),
    auditNote: text("audit_note"),
    auditedById: uuid("audited_by_id").references(() => users.id, { onDelete: "set null" }),
    auditedAt: timestamp("audited_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    // Stops the same invoice being entered (and paid) twice. A rejected one can be re-entered.
    uniqueIndex("supplier_invoices_unique")
      .on(t.supplierId, sql`lower(${t.invoiceNo})`)
      .where(sql`${t.status} <> 'rejected'`),
    index("supplier_invoices_po").on(t.poId),
    index("supplier_invoices_studio_status").on(t.studioId, t.status),
    check("supplier_invoices_amounts", sql`${t.netFils} > 0 and ${t.vatFils} >= 0`),
  ],
);

/** Audit trail. Rows are only ever inserted. */
export const procurementEvents = pgTable(
  "procurement_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    rfqId: uuid("rfq_id").references(() => rfqs.id, { onDelete: "cascade" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Kept as text so the trail still reads correctly after someone leaves. */
    actor: text("actor").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("procurement_events_studio").on(t.studioId, t.createdAt),
    index("procurement_events_lead").on(t.leadId, t.createdAt),
    index("procurement_events_po").on(t.poId, t.createdAt),
  ],
);

export const fileKindEnum = pgEnum("file_kind", ["delivery_note", "photo", "supplier_quote", "invoice", "other"]);


/**
 * Delivery notes, photos and invoices. Kept in the database (5 MB each) so there
 * is nothing else to host or back up. Move `data` to a bucket if it grows large,
 * and never select it when listing.
 */
export const poFiles = pgTable(
  "po_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    poId: uuid("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    kind: fileKindEnum("kind").notNull(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    /** A photo taken when this delivery was checked in. */
    receiptId: uuid("receipt_id").references(() => receipts.id, { onDelete: "set null" }),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("po_files_studio").on(t.studioId), index("po_files_po").on(t.poId), index("po_files_receipt").on(t.receiptId)],
);

export type FileKind = (typeof fileKindEnum.enumValues)[number];
export type Supplier = typeof suppliers.$inferSelect;
export type ProcurementProject = typeof procurementProjects.$inferSelect;
export type ProcurementItem = typeof procurementItems.$inferSelect;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;
export type SupplierInvoice = typeof supplierInvoices.$inferSelect;
export type PoStatus = (typeof poStatusEnum.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];
export type PoProgress = (typeof poProgressEnum.enumValues)[number];

// ---------------------------------------------------------------------------
// Products, rates and stock
// ---------------------------------------------------------------------------

/** Everything the studio can quote: furniture, finishes, joinery, labour. Built to hold millions of rows. */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    /** Unique in a studio, so importing the same catalogue again updates it. */
    code: text("code").notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    spec: text("spec"),
    trade: tradeEnum("trade").notNull().default("furniture"),
    /** Labour and services: quoted, but never bought or stocked. */
    labour: boolean("labour").notNull().default(false),
    unit: text("unit").notNull(),
    costFils: fils("cost_fils").notNull(),
    priceFils: fils("price_fils").notNull(),
    widthMm: integer("width_mm"),
    depthMm: integer("depth_mm"),
    heightMm: integer("height_mm"),
    imageUrl: text("image_url"),
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    /** Warn when stock falls to this. Null means the product isn't kept in stock. */
    reorderAt: qty("reorder_at"),
    /** How many come in one pack, and the least they sell, both in the product's unit. */
    packSize: qty("pack_size"),
    minQty: qty("min_qty"),
    /** The shelf was counted, and the supplier was asked for more. */
    countedAt: timestamp("counted_at", { withTimezone: true }),
    askedOn: day("asked_on"),
    /** The studio's own grouping, such as "Reception tables". */
    category: text("category"),
    /** Told to customers in the experience centre. */
    description: text("description"),
    /** How it is drawn, see lib/shapes. */
    shape: text("shape"),
    /** Shown to customers in the experience centre. */
    showcase: boolean("showcase").notNull().default(false),
    /** The studio's standard choice of its category at one price level. */
    standard: text("standard").$type<Level>(),
    active: boolean("active").notNull().default(true),
    /** Added by the supplier and waiting for the studio. Not active until then. */
    pending: boolean("pending").notNull().default(false),
    /** What the supplier last said they have. */
    supplierStatus: text("supplier_status").$type<Availability>(),
    supplierQty: qty("supplier_qty"),
    supplierDays: integer("supplier_days"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    /** The price they typed themselves. An estimate or an old order never stands here. */
    supplierPriceFils: fils("supplier_price_fils"),
    /** They promised not to charge more than that price until this day. */
    priceUntil: day("price_until"),
    /** A special price they put forward themselves, and the last day of it. */
    offerFils: fils("offer_fils"),
    offerUntil: day("offer_until"),
    /** Taken from the marketplace. Its stock and cost follow the shop. */
    listingId: uuid("listing_id").references((): AnyPgColumn => listings.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    search: text("search").generatedAlwaysAs(sql`lower(name || ' ' || code || ' ' || coalesce(brand, '') || ' ' || coalesce(category, ''))`),
  },
  (t) => [
    uniqueIndex("products_code").on(t.studioId, t.code),
    index("products_name").on(t.studioId, t.name, t.id),
    index("products_price").on(t.studioId, t.priceFils, t.name),
    index("products_trade").on(t.studioId, t.trade, t.name),
    index("products_showcase").on(t.studioId, t.category, t.name),
    uniqueIndex("products_standard").on(t.studioId, t.category, t.standard).where(sql`${t.standard} is not null`),
    index("products_stocked").on(t.studioId).where(sql`${t.reorderAt} is not null`),
    index("products_supplier").on(t.supplierId, t.name),
    index("products_listing").on(t.listingId).where(sql`${t.listingId} is not null`),
    index("products_search").using("gin", sql`${t.search} gin_trgm_ops`),
    check("products_amounts", sql`${t.costFils} >= 0 and ${t.priceFils} >= 0`),
  ],
);

/** Stock in and out. What is on hand is the sum, so nothing is ever overwritten. */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** Positive in, negative out. */
    quantity: qty("quantity").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    /** Taken for this thing on a job's schedule, so it isn't bought as well. */
    itemId: uuid("item_id").references(() => procurementItems.id, { onDelete: "set null" }),
    /** Used for this piece in the workshop. */
    buildId: uuid("build_id").references((): AnyPgColumn => builds.id, { onDelete: "set null" }),
    /** What one cost at that moment, for the job's own costs. */
    costFils: fils("cost_fils"),
    note: text("note"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("stock_moves_product").on(t.productId), index("stock_moves_build").on(t.buildId), index("stock_moves_studio").on(t.studioId, t.createdAt), index("stock_moves_lead").on(t.leadId), index("stock_moves_item").on(t.itemId)],
);

// ---------------------------------------------------------------------------
// Quotations to clients
// ---------------------------------------------------------------------------

export const quotationStatusEnum = pgEnum("quotation_status", [
  "requested",
  "pricing",
  "review",
  "ready",
  "sent",
  "accepted",
  "declined",
  "superseded",
]);

export const quotations = pgTable(
  "quotations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    version: integer("version").notNull().default(1),
    status: quotationStatusEnum("status").notNull().default("requested"),
    /** What the client wants, written by sales for the estimator. */
    brief: text("brief"),
    neededOn: day("needed_on"),
    validUntil: day("valid_until"),
    discountPct: integer("discount_pct").notNull().default(0),
    /** A reduction agreed with the client, on top of the discount. */
    offFils: fils("off_fils").notNull().default(0),
    /** Kept back for surprises on site, as a share of the cost. Never shown to the client. */
    riskPct: integer("risk_pct").notNull().default(0),
    vatPct: integer("vat_pct").notNull().default(5),
    paymentTerms: text("payment_terms"),
    /** How the client's page reads: its language, opening words, what isn't included and how long the work takes. */
    lang: text("lang").$type<"en" | "ar">().notNull().default("en"),
    intro: text("intro"),
    exclusions: text("exclusions"),
    weeks: integer("weeks"),
    /** How the first draft was made and what is still open. Only for people who price. */
    draft: jsonb("draft").$type<DraftNote>(),
    /** What the pre-filled list was worked out from. Only for people who price. */
    boq: jsonb("boq").$type<BoqNote>(),
    /** Shown to the client. */
    notes: text("notes"),
    estimatorId: uuid("estimator_id").references(() => users.id, { onDelete: "set null" }),
    requestedById: uuid("requested_by_id").references(() => users.id, { onDelete: "set null" }),
    submittedById: uuid("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Large enough to need the owner's yes before it goes out. */
    ownerSays: boolean("owner_says").notNull().default(false),
    approvedById: uuid("approved_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Why a manager sent it back, or why the client said no. */
    reason: text("reason"),
    token: text("token").notNull().unique(),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("quotations_number").on(t.studioId, t.number, t.version),
    index("quotations_lead").on(t.leadId),
    index("quotations_status").on(t.studioId, t.status),
    check("quotations_discount", sql`${t.discountPct} between 0 and 100`),
  ],
);

export const quotationLines = pgTable(
  "quotation_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => quotations.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    room: text("room"),
    /** The row of the pre-filled list it came from, so making the list again replaces it. */
    boqKey: text("boq_key"),
    name: text("name").notNull(),
    spec: text("spec"),
    trade: tradeEnum("trade").notNull().default("other"),
    labour: boolean("labour").notNull().default(false),
    /** Offered as an extra and left out of the total. */
    optional: boolean("optional").notNull().default(false),
    /** An extra that the client added when they accepted. */
    chosen: boolean("chosen").notNull().default(false),
    unit: text("unit").notNull(),
    quantity: qty("quantity").notNull(),
    costFils: fils("cost_fils").notNull(),
    priceFils: fils("price_fils").notNull(),
  },
  (t) => [
    index("quotation_lines_quotation").on(t.quotationId, t.position),
    index("quotation_lines_product").on(t.productId),
    check("quotation_lines_amounts", sql`${t.quantity} > 0 and ${t.costFils} >= 0 and ${t.priceFils} >= 0`),
  ],
);

/** What the client and the studio say about a quotation, and the prices they propose to each other. */
export const quoteMessages = pgTable(
  "quote_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    quotationId: uuid("quotation_id")
      .notNull()
      .references(() => quotations.id, { onDelete: "cascade" }),
    /** Null when the client wrote it. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    fromClient: boolean("from_client").notNull(),
    name: text("name").notNull(),
    /** The line it is about, in words, so it survives a new version. */
    about: text("about"),
    body: text("body"),
    /** A proposed total before VAT. */
    offerFils: fils("offer_fils"),
    /** The total on the page when the offer was made. */
    fromFils: fils("from_fils"),
    /** open: waiting. manager: needs approval first. agreed, refused, replaced: settled. */
    offer: text("offer").$type<"open" | "manager" | "agreed" | "refused" | "replaced">(),
    createdAt: createdAt(),
  },
  (t) => [index("quote_messages_quote").on(t.quotationId, t.createdAt), index("quote_messages_studio").on(t.studioId), check("quote_messages_offer", sql`(${t.offerFils} is null) = (${t.offer} is null) and (${t.offerFils} is null or ${t.offerFils} > 0)`)],
);

// ---------------------------------------------------------------------------
// Site survey and design options
// ---------------------------------------------------------------------------

export const surveys = pgTable(
  "surveys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .unique()
      .references(() => leads.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, string>>().notNull().default({}),
    note: text("note"),
    surveyorId: uuid("surveyor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneById: uuid("done_by_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("surveys_studio").on(t.studioId)],
);

/** One measured room. Every size is read twice, in mm. */
export const surveyRooms = pgTable(
  "survey_rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    w: integer("w"),
    d: integer("d"),
    h: integer("h"),
    w2: integer("w2"),
    d2: integer("d2"),
    h2: integer("h2"),
    doors: integer("doors"),
    windows: integer("windows"),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("survey_rooms_survey").on(t.surveyId, t.position)],
);

export const surveyPhotos = pgTable(
  "survey_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    roomId: uuid("room_id").references(() => surveyRooms.id, { onDelete: "cascade" }),
    /** Which required picture this is. */
    slot: text("slot").notNull(),
    contentType: text("content_type").notNull(),
    data: bytea("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("survey_photos_slot").on(t.surveyId, sql`coalesce(${t.roomId}, '00000000-0000-0000-0000-000000000000'::uuid)`, t.slot), index("survey_photos_room").on(t.roomId), index("survey_photos_studio").on(t.studioId)],
);

/** The two or three designs a client chooses between, one row a lead. */
export const designSets = pgTable(
  "design_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .unique()
      .references(() => leads.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    /** What furniture and finishes may cost. Null when the client's budget isn't known. */
    targetFils: fils("target_fils"),
    options: jsonb("options").$type<DesignOption[]>().notNull(),
    note: text("note"),
    sharedAt: timestamp("shared_at", { withTimezone: true }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    chosen: text("chosen"),
    chosenAt: timestamp("chosen_at", { withTimezone: true }),
    chosenBy: text("chosen_by"),
    /** What the client wrote with their answer. */
    comment: text("comment"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Kept to the millisecond, because it tells the client's page which version it shows. */
    madeAt: timestamp("made_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [index("design_sets_studio").on(t.studioId)],
);

// ---------------------------------------------------------------------------
// Tasks, site programme and notifications
// ---------------------------------------------------------------------------

export const taskKindEnum = pgEnum("task_kind", ["task", "follow_up"]);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    quotationId: uuid("quotation_id").references(() => quotations.id, { onDelete: "cascade" }),
    kind: taskKindEnum("kind").notNull().default("task"),
    title: text("title").notNull(),
    note: text("note"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    dueOn: day("due_on"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    /** The minute to ring, and when that was done. */
    remindAt: timestamp("remind_at", { withTimezone: true }),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    /** How often the assistant asked for it on behalf of whoever gave it, and when last. */
    chased: integer("chased").notNull().default(0),
    chasedOn: day("chased_on"),
    /** Which automation made it, and for what. One task per key, so nothing is ever made twice. */
    autoKey: text("auto_key"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tasks_auto").on(t.studioId, t.autoKey), index("tasks_assignee").on(t.studioId, t.assigneeId, t.doneAt), index("tasks_lead").on(t.leadId), index("tasks_quotation").on(t.quotationId)],
);

/** Someone's week in their own words, with the numbers as they were when it was sent. */
export const weeklyReports = pgTable(
  "weekly_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** The Monday it began. */
    weekOn: day("week_on").notNull(),
    facts: jsonb("facts").$type<{ done: number; late: number; open: number; wonAed: number | null; list: string[] }>().notNull(),
    held: text("held"),
    next: text("next"),
    /** What the owner or manager answered. */
    reply: text("reply"),
    repliedById: uuid("replied_by_id").references(() => users.id, { onDelete: "set null" }),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("weekly_reports_once").on(t.studioId, t.userId, t.weekOn)],
);

/** Phones and computers that ring for someone. A browser belongs to whoever signed in on it last. */
export const pushDevices = pgTable(
  "push_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** The language this phone or computer is read in. */
    lang: text("lang").$type<"en" | "ar">().notNull().default("en"),
    createdAt: createdAt(),
  },
  (t) => [index("push_devices_user").on(t.userId)],
);

/** How a studio runs a department. Without a row its own people do the work, and Fitwise asks before every step. */
export const deptRules = pgTable(
  "department_rules",
  {
    studioId: studioRef(),
    dept: text("dept").notNull(),
    /** Its work goes to others: to one person, or to whoever is free. */
    closed: boolean("is_closed").notNull().default(false),
    coverId: uuid("cover_id").references(() => users.id, { onDelete: "set null" }),
    /** Fitwise does the routine steps without asking. */
    auto: boolean("is_auto").notNull().default(false),
    setById: uuid("set_by_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.studioId, t.dept] })],
);

/** Routine steps that were done, by Fitwise alone or after someone's yes. The key holds the facts, so nothing is ever done twice. */
export const autoRuns = pgTable(
  "auto_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    dept: text("dept").notNull(),
    key: text("key").notNull(),
    say: text("say").notNull(),
    href: text("href").notNull(),
    /** Who said yes. Empty: Fitwise did it by itself. */
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    /** Why it couldn't. A person is asked instead. */
    problem: text("problem"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auto_runs_key").on(t.studioId, t.key), index("auto_runs_time").on(t.studioId, t.createdAt)],
);

/** What a studio changed about an automation. Those without a row run as they come. */
export const automations = pgTable(
  "automations",
  { studioId: studioRef(), key: text("key").notNull(), on: boolean("is_on").notNull(), days: integer("days") },
  (t) => [primaryKey({ columns: [t.studioId, t.key] })],
);

/** The studio's own wording of the ready messages. Those without a row read as they come. */
export const messageTexts = pgTable(
  "message_texts",
  { studioId: studioRef(), key: text("key").notNull(), lang: text("lang").notNull(), body: text("body").notNull() },
  (t) => [primaryKey({ columns: [t.studioId, t.key, t.lang] })],
);

/** The stages a client pays a job in. */
export const clientPayments = pgTable(
  "client_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    netFils: fils("net_fils").notNull(),
    vatFils: fils("vat_fils").notNull(),
    dueOn: day("due_on").notNull(),
    invoiceNo: text("invoice_no"),
    invoicedOn: day("invoiced_on"),
    token: text("token").notNull().unique(),
    paidOn: day("paid_on"),
    paymentRef: text("payment_ref"),
    /** What the client keeps back out of this stage. The amounts above are without it. */
    heldFils: fils("held_fils").notNull().default(0),
    /** The kept money itself: 1 falls due at the handover, 2 when the defects period ends. */
    hold: integer("hold"),
    /** The billing details as they were when the invoice was made. */
    billTo: jsonb("bill_to").$type<BillTo>(),
    /** Taken off again by credit notes. The invoice itself never changes. */
    creditNetFils: fils("credit_net_fils").notNull().default(0),
    creditVatFils: fils("credit_vat_fils").notNull().default(0),
    /** Came in as parts, each in client_receipts. The last payment closes the invoice and isn't counted here. */
    receivedFils: fils("received_fils").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("client_payments_lead").on(t.leadId, t.position),
    index("client_payments_open").on(t.studioId, t.dueOn),
    uniqueIndex("client_payments_invoice").on(t.studioId, t.invoiceNo),
    check("client_payments_amounts", sql`${t.netFils} > 0 and ${t.vatFils} >= 0`),
    check("client_payments_credit", sql`${t.creditNetFils} between 0 and ${t.netFils} and ${t.creditVatFils} between 0 and ${t.vatFils}`),
  ],
);

/** What the contract of a job says about time and about money kept back. */
export const jobTerms = pgTable(
  "job_terms",
  {
    leadId: uuid("lead_id")
      .primaryKey()
      .references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    finishOn: day("finish_on"),
    noticeDays: integer("notice_days").notNull().default(28),
    penaltyFils: fils("penalty_fils").notNull().default(0),
    penaltyCapPct: integer("penalty_cap_pct").notNull().default(10),
    retentionBps: integer("retention_bps").notNull().default(0),
    defectsMonths: integer("defects_months").notNull().default(12),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("job_terms_values", sql`${t.noticeDays} between 1 and 365 and ${t.penaltyFils} >= 0 and ${t.penaltyCapPct} between 0 and 100 and ${t.retentionBps} between 0 and 2000 and ${t.defectsMonths} between 0 and 60`)],
);

/** The closing figures of a job as the client saw them, and what they said. */
export const finalAccounts = pgTable(
  "final_accounts",
  {
    leadId: uuid("lead_id")
      .primaryKey()
      .references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    /** With VAT. */
    totalFils: fils("total_fils").notNull(),
    status: text("status").$type<"sent" | "agreed" | "disputed">().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, precision: 3 }).notNull(),
    sentById: uuid("sent_by_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by"),
  },
  (t) => [index("final_accounts_studio").on(t.studioId, t.status), check("final_accounts_status", sql`${t.status} in ('sent', 'agreed', 'disputed')`)],
);

/** What held a job up, from which day to which, and what the client said to it. */
export const jobDelays = pgTable(
  "job_delays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    no: integer("no").notNull(),
    cause: text("cause").$type<CauseKey>().notNull(),
    what: text("what").notNull(),
    startedOn: day("started_on").notNull(),
    endedOn: day("ended_on"),
    status: text("status").$type<DelayStatus>().notNull().default("noted"),
    /** The days asked for, and in the end the days given. */
    days: integer("days"),
    /** The day the client was first told. It never moves. */
    noticeOn: day("notice_on"),
    /** Kept to the millisecond, because it tells the client's page which version it shows. */
    sentAt: timestamp("sent_at", { withTimezone: true, precision: 3 }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by"),
    note: text("note"),
    /** Noted by Fitwise itself: what it saw. It ends the delay when that is settled. */
    autoKey: text("auto_key"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("job_delays_no").on(t.leadId, t.no),
    uniqueIndex("job_delays_auto").on(t.leadId, t.autoKey),
    index("job_delays_studio").on(t.studioId, t.status),
    check("job_delays_values", sql`(${t.endedOn} is null or ${t.endedOn} >= ${t.startedOn}) and (${t.days} is null or ${t.days} between 1 and 730) and ${t.status} in ('noted', 'sent', 'agreed', 'discuss', 'dropped')`),
  ],
);

/** The programme of a won job. */
export const milestones = pgTable(
  "milestones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startOn: day("start_on").notNull(),
    dueOn: day("due_on").notNull(),
    progress: integer("progress").notNull().default(0),
    /** What is holding it up, in the words of the person on site. */
    blocker: text("blocker"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("milestones_lead").on(t.leadId, t.startOn),
    index("milestones_studio").on(t.studioId),
    check("milestones_values", sql`${t.progress} between 0 and 100 and ${t.dueOn} >= ${t.startOn}`),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    detail: text("detail"),
    href: text("href").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** A reminder at a time someone chose rings at any hour. The rest waits for the morning. */
    urgent: boolean("is_urgent").notNull().default(false),
    /** Handed to the person's devices. */
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user").on(t.userId, t.studioId, t.createdAt), index("notifications_studio").on(t.studioId)],
);

export type QuotationStatus = (typeof quotationStatusEnum.enumValues)[number];
export type Trade = (typeof tradeEnum.enumValues)[number];

/** Boards, laminates, stone, floors, paint and fabric from vendor catalogues, with what can be had today. */
export const materials = pgTable(
  "materials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    vendor: text("vendor").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    kind: text("kind").$type<MaterialKind>().notNull(),
    pattern: text("pattern").$type<Pattern>().notNull().default("plain"),
    /** Main colour, #rrggbb. Used in 3D until there is a photo. */
    colour: text("colour").notNull(),
    photo: text("photo"),
    /** Sheet size in mm, for boards and laminates. */
    sheetL: integer("sheet_l"),
    sheetW: integer("sheet_w"),
    /** Per sheet for boards, laminates and veneers, otherwise per square metre. */
    costFils: fils("cost_fils").notNull(),
    /** What this finish adds to the price of ready-made furniture, in percent. */
    upliftPct: integer("uplift_pct").notNull().default(0),
    status: text("status").$type<Availability>().notNull().default("available"),
    leadDays: integer("lead_days"),
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    /** Square metres the supplier has, as they last said. */
    supplierQty: qty("supplier_qty"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    supplierPriceFils: fils("supplier_price_fils"),
    pending: boolean("pending").notNull().default(false),
    active: boolean("active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("materials_code").on(t.studioId, t.vendor, t.code), index("materials_supplier").on(t.supplierId)],
);

/** "Do you have this?", asked of a supplier from a room. Their answer is kept on the product or material itself. */
export const supplierQuestions = pgTable(
  "supplier_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
    materialId: uuid("material_id").references(() => materials.id, { onDelete: "cascade" }),
    quantity: qty("quantity").notNull(),
    /** Please keep the price until this day. */
    holdUntil: day("hold_until"),
    askedById: uuid("asked_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Where the person who asked goes when the answer comes. */
    href: text("href").notNull(),
    createdAt: createdAt(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    index("supplier_questions_open").on(t.supplierId, t.createdAt).where(sql`${t.answeredAt} is null`),
    index("supplier_questions_studio").on(t.studioId, t.createdAt),
    index("supplier_questions_product").on(t.productId),
    index("supplier_questions_material").on(t.materialId),
    check("supplier_questions_one", sql`num_nonnulls(${t.productId}, ${t.materialId}) = 1`),
  ],
);

/** Photos of products and materials, made small in the browser. The random id is the address, so customers can see them. */
export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
    materialId: uuid("material_id").references(() => materials.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    data: bytea("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("photos_studio").on(t.studioId), index("photos_product").on(t.productId, t.createdAt), index("photos_material").on(t.materialId)],
);

/** One page a day from site: who was there, what was done, what stood in the way. */
export const siteReports = pgTable(
  "site_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    day: day("day").notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    crew: jsonb("crew").$type<Crew>().notNull(),
    done: text("done").notNull(),
    heldUp: text("held_up"),
    /** What was done, and the photos, show on the client's page. Never who was there or what stood in the way. */
    shared: boolean("shared").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("site_reports_day").on(t.leadId, t.day), index("site_reports_studio").on(t.studioId)],
);

/** Things to put right before the client moves in, and after. */
export const snags = pgTable(
  "snags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    no: integer("no").notNull(),
    place: text("place").notNull(),
    title: text("title").notNull(),
    trade: text("trade").$type<CrewKey>(),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    dueOn: day("due_on"),
    status: text("status").$type<SnagStatus>().notNull().default("open"),
    /** What still has to be done, when it was sent back. */
    note: text("note"),
    /** Where it is on a floor plan: of a 3D space or of an uploaded drawing, in ten-thousandths from the top left. */
    roomId: uuid("room_id").references((): AnyPgColumn => rooms.id, { onDelete: "set null" }),
    fileId: uuid("file_id").references((): AnyPgColumn => designFiles.id, { onDelete: "set null" }),
    pinX: integer("pin_x"),
    pinY: integer("pin_y"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Name of the client who reported it. */
    byClient: text("by_client"),
    createdAt: createdAt(),
    fixedAt: timestamp("fixed_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("snags_no").on(t.leadId, t.no), index("snags_studio").on(t.studioId, t.status), check("snags_status", sql`${t.status} in ('open', 'fixed', 'closed')`)],
);

/** Changes to a job under way, approved by the client before the work is done. */
export const siteChanges = pgTable(
  "site_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    no: integer("no").notNull(),
    title: text("title").notNull(),
    reason: text("reason"),
    netFils: fils("net_fils").notNull(),
    vatFils: fils("vat_fils").notNull().default(0),
    costFils: fils("cost_fils").notNull().default(0),
    extraDays: integer("extra_days").notNull().default(0),
    status: text("status").$type<ChangeStatus>().notNull().default("draft"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    /** Kept to the millisecond, because it tells the client's page which version it shows. */
    sentAt: timestamp("sent_at", { withTimezone: true, precision: 3 }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by"),
    note: text("note"),
  },
  (t) => [
    uniqueIndex("site_changes_no").on(t.leadId, t.no),
    index("site_changes_studio").on(t.studioId, t.status),
    check("site_changes_values", sql`(${t.netFils} >= 0 and ${t.vatFils} >= 0 and ${t.costFils} >= 0 or ${t.netFils} < 0 and ${t.vatFils} <= 0 and ${t.costFils} <= 0) and ${t.extraDays} >= 0 and ${t.status} in ('draft', 'sent', 'approved', 'declined')`),
  ],
);

/** Numbers of forms that arrived from a phone with a bad signal, so none is saved twice. */
export const sentForms = pgTable("sent_forms", { id: uuid("id").primaryKey(), studioId: studioRef(), createdAt: createdAt() }, (t) => [index("sent_forms_studio").on(t.studioId, t.createdAt)]);

/** Something the client has to answer, or a material they have to approve, by a certain day. */
export const jobQuestions = pgTable(
  "job_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    no: integer("no").notNull(),
    kind: text("kind").$type<QuestionKind>().notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    /** Nothing with this on it is ordered before the client's yes. */
    itemId: uuid("item_id").references((): AnyPgColumn => procurementItems.id, { onDelete: "set null" }),
    dueOn: day("due_on").notNull(),
    status: text("status").$type<QuestionStatus>().notNull().default("sent"),
    sentAt: timestamp("sent_at", { withTimezone: true, precision: 3 }).notNull(),
    answer: text("answer"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by"),
    /** What the item on the list said when the client approved it. A later change to it shows. */
    approvedAs: text("approved_as"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("job_questions_no").on(t.leadId, t.no),
    index("job_questions_studio").on(t.studioId, t.status),
    index("job_questions_item").on(t.itemId),
    check("job_questions_values", sql`${t.kind} in ('question', 'material') and ${t.status} in ('sent', 'answered', 'approved', 'declined', 'withdrawn')`),
  ],
);

export const sitePhotos = pgTable(
  "site_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    reportId: uuid("report_id").references(() => siteReports.id, { onDelete: "cascade" }),
    snagId: uuid("snag_id").references(() => snags.id, { onDelete: "cascade" }),
    questionId: uuid("question_id").references(() => jobQuestions.id, { onDelete: "cascade" }),
    /** Taken once the snag was fixed. */
    after: boolean("after").notNull().default(false),
    contentType: text("content_type").notNull(),
    data: bytea("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("site_photos_lead").on(t.leadId, t.createdAt), index("site_photos_report").on(t.reportId), index("site_photos_snag").on(t.snagId), index("site_photos_question").on(t.questionId), index("site_photos_studio").on(t.studioId)],
);

/** Rooms in the experience centre. Cut list, drawings and price are all worked out from `data`. */
export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    /** The quotation made from it. */
    quotationId: uuid("quotation_id").references(() => quotations.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<RoomData>().notNull(),
    rates: jsonb("rates").$type<MakingRates>().notNull(),
    /** What the client wants to spend on this room. For the team only. */
    budgetFils: fils("budget_fils"),
    /** Address the client opens. It works once `sharedAt` is set. */
    token: text("token").notNull().unique(),
    sharedAt: timestamp("shared_at", { withTimezone: true }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    chosenAt: timestamp("chosen_at", { withTimezone: true }),
    chosenBy: text("chosen_by"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rooms_studio").on(t.studioId, t.updatedAt), index("rooms_quotation").on(t.quotationId), index("rooms_lead").on(t.leadId)],
);

export const approvalStatusEnum = pgEnum("approval_status", ["todo", "preparing", "submitted", "changes", "approved", "not_needed"]);

/** Permits a job needs: fire and life safety, municipality, landlord and so on. */
export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    /** "start" is needed before work begins, "handover" before the client moves in. */
    stage: text("stage").$type<"start" | "handover">().notNull(),
    name: text("name").notNull(),
    authority: text("authority").notNull(),
    status: approvalStatusEnum("status").notNull().default("todo"),
    /** The papers to gather. */
    docs: jsonb("docs").$type<{ name: string; done: boolean }[]>().notNull().default([]),
    reference: text("reference"),
    submittedOn: day("submitted_on"),
    approvedOn: day("approved_on"),
    expiresOn: day("expires_on"),
    note: text("note"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("approvals_lead").on(t.leadId, t.position), index("approvals_studio").on(t.studioId)],
);

/** 3D models, drawings and certificates of a job or a product. Never select `data` when listing. */
export const designFiles = pgTable(
  "design_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
    approvalId: uuid("approval_id").references(() => approvals.id, { onDelete: "set null" }),
    kind: text("kind").$type<DesignKind>().notNull(),
    name: text("name").notNull(),
    /** Uploading the same name again makes the next revision. */
    revision: integer("revision").notNull().default(1),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Sent in by the supplier of the product. */
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    /** The last day a certificate is valid. */
    expiresOn: day("expires_on"),
    createdAt: createdAt(),
  },
  (t) => [
    index("design_files_lead").on(t.leadId, t.createdAt),
    index("design_files_product").on(t.productId),
    index("design_files_studio").on(t.studioId),
    index("design_files_approval").on(t.approvalId),
    check("design_files_owner", sql`(${t.leadId} is null) <> (${t.productId} is null)`),
  ],
);
export type Approval = typeof approvals.$inferSelect;

/** A paper that was asked of the supplier of a product. It goes when the paper comes. */
export const paperAsks = pgTable("paper_asks", {
  studioId: studioRef(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  kind: text("kind").$type<DesignKind>().notNull(),
  askedById: uuid("asked_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.productId, t.kind] }), index("paper_asks_studio").on(t.studioId)]);

export type SubmittalStatus = "draft" | "sent" | "approved" | "noted" | "resubmit" | "rejected";
/** A material sent to the consultant, the developer or the authority for approval before it is bought. */
export const submittals = pgTable(
  "submittals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").references(() => procurementItems.id, { onDelete: "set null" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    /** What the schedule said when it was sent, so a later change of the material is noticed. */
    itemSaid: text("item_said"),
    number: integer("number").notNull(),
    revision: integer("revision").notNull().default(0),
    name: text("name").notNull(),
    spec: text("spec"),
    maker: text("maker"),
    /** Where it goes: the rooms or the floor. */
    place: text("place"),
    sentTo: text("sent_to"),
    /** Clause of the specification or line of the bill of quantities. */
    reference: text("reference"),
    /** How it differs from what was specified. Null = it doesn't. */
    differs: text("differs"),
    sample: boolean("sample").notNull().default(false),
    status: text("status").$type<SubmittalStatus>().notNull().default("draft"),
    sentOn: day("sent_on"),
    answeredOn: day("answered_on"),
    answer: text("answer"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("submittals_number").on(t.leadId, t.number), index("submittals_studio").on(t.studioId, t.status), index("submittals_product").on(t.productId),
    uniqueIndex("submittals_item").on(t.itemId),
    check("submittals_status", sql`${t.status} in ('draft', 'sent', 'approved', 'noted', 'resubmit', 'rejected')`),
  ],
);

// ---------------------------------------------------------------------------
// Marketplace: shops, their products, and orders from anyone
// ---------------------------------------------------------------------------

/** A seller. Sample shops belong to the demo and never mix with real ones. */
export const shops = pgTable(
  "shops",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    about: text("about"),
    brandColor: text("brand_color").notNull().default("#1d1d1f"),
    contactName: text("contact_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    licenceNo: text("licence_no").notNull(),
    licenceExpiry: day("licence_expiry").notNull(),
    /** Without one the shop charges no VAT. */
    trn: text("trn"),
    /** Emirates and countries it delivers to, see lib/marketplace. */
    areas: text("areas").array().notNull(),
    payBy: text("pay_by").array().$type<PayBy[]>().notNull(),
    bankDetails: text("bank_details"),
    deliveryFils: fils("delivery_fils").notNull().default(0),
    /** Orders from this amount are delivered free. */
    freeFromFils: fils("free_from_fils"),
    minOrderFils: fils("min_order_fils").notNull().default(0),
    returnsNote: text("returns_note"),
    status: text("status").$type<ShopStatus>().notNull().default("pending"),
    statusNote: text("status_note"),
    /** What the marketplace keeps of each sale, in hundredths of a percent. */
    commissionBp: integer("commission_bp").notNull().default(1000),
    sample: boolean("sample").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("shops_owner").on(t.ownerId),
    index("shops_live").on(t.sample, t.status),
    check("shops_values", sql`${t.commissionBp} between 0 and 5000 and ${t.deliveryFils} >= 0 and ${t.minOrderFils} >= 0`),
  ],
);

/** A shop that fills itself from what its owner already supplies to a studio, at a public price they set. */
export const shopFeeds = pgTable(
  "shop_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id").notNull().unique().references(() => suppliers.id, { onDelete: "cascade" }),
    /** Added to the price they give the studio. */
    upliftPct: integer("uplift_pct").notNull(),
    leadDays: integer("lead_days").notNull(),
    pouredAt: timestamp("poured_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("shop_feeds_shop").on(t.shopId), check("shop_feeds_uplift", sql`${t.upliftPct} between 0 and 500`)],
);

/** One product in one shop. Prices include VAT, as shoppers must see them. */
export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    category: text("category").notNull(),
    spec: text("spec"),
    description: text("description"),
    unit: text("unit").notNull(),
    priceFils: fils("price_fils").notNull(),
    widthMm: integer("width_mm"),
    depthMm: integer("depth_mm"),
    heightMm: integer("height_mm"),
    shape: text("shape"),
    imageUrl: text("image_url"),
    /** Ready to deliver. Null means made or ordered on request, within leadDays. */
    stock: qty("stock"),
    leadDays: integer("lead_days").notNull().default(3),
    minQty: qty("min_qty").notNull().default(1),
    status: text("status").$type<ListingStatus>().notNull().default("live"),
    statusNote: text("status_note"),
    sold: integer("sold").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    search: text("search").generatedAlwaysAs(sql`lower(name || ' ' || code || ' ' || coalesce(brand, '') || ' ' || category)`),
  },
  (t) => [
    uniqueIndex("listings_code").on(t.shopId, t.code),
    index("listings_category").on(t.category, t.priceFils).where(sql`${t.status} = 'live'`),
    index("listings_search").using("gin", sql`${t.search} gin_trgm_ops`),
    check("listings_values", sql`${t.priceFils} > 0 and (${t.stock} is null or ${t.stock} >= 0) and ${t.minQty} > 0`),
  ],
);

/** Every price a product has had, so that nobody has to believe "best price". */
export const listingPrices = pgTable(
  "listing_prices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    fils: fils("fils").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("listing_prices_listing").on(t.listingId, t.at)],
);

export const listingPhotos = pgTable(
  "listing_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    data: bytea("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("listing_photos_listing").on(t.listingId, t.createdAt)],
);

/**
 * One order to one shop. A basket with three shops makes three orders that share
 * a private address. Amounts and commission are fixed when it is placed.
 */
export const marketOrders = pgTable(
  "market_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: integer("number").generatedAlwaysAsIdentity({ startWith: 1001 }).unique(),
    shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
    /** Made in the buyer's browser, so pressing twice places one order. */
    basketId: uuid("basket_id").notNull(),
    /** The buyer's private address for the whole basket. */
    token: text("token").notNull(),
    buyerId: uuid("buyer_id").references(() => users.id, { onDelete: "set null" }),
    studioId: uuid("studio_id").references(() => studios.id, { onDelete: "set null" }),
    buyerName: text("buyer_name").notNull(),
    buyerPhone: text("buyer_phone").notNull(),
    buyerEmail: text("buyer_email"),
    buyerTrn: text("buyer_trn"),
    area: text("area").notNull(),
    address: text("address").notNull(),
    note: text("note"),
    payBy: text("pay_by").$type<PayBy>().notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("placed"),
    statusNote: text("status_note"),
    promisedOn: day("promised_on"),
    itemsFils: fils("items_fils").notNull(),
    deliveryFils: fils("delivery_fils").notNull(),
    totalFils: fils("total_fils").notNull(),
    /** The part of the total that is VAT. */
    vatFils: fils("vat_fils").notNull(),
    commissionFils: fils("commission_fils").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("market_orders_basket").on(t.basketId, t.shopId),
    index("market_orders_token").on(t.token),
    index("market_orders_shop").on(t.shopId, t.status, t.createdAt),
    index("market_orders_buyer").on(t.buyerId, t.createdAt),
    check("market_orders_total", sql`${t.totalFils} = ${t.itemsFils} + ${t.deliveryFils}`),
  ],
);

export const marketOrderLines = pgTable(
  "market_order_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => marketOrders.id, { onDelete: "cascade" }),
    listingId: uuid("listing_id").references(() => listings.id, { onDelete: "set null" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    quantity: qty("quantity").notNull(),
    priceFils: fils("price_fils").notNull(),
    /** Taken off the shelf for this order, so a cancelled one gives back exactly that. */
    reserved: boolean("reserved").notNull().default(false),
  },
  (t) => [index("market_order_lines_order").on(t.orderId), index("market_order_lines_listing").on(t.listingId), check("market_order_lines_qty", sql`${t.quantity} > 0`)],
);

/** What happened on an order, and what buyer and shop wrote to each other. */
export const marketEvents = pgTable(
  "market_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => marketOrders.id, { onDelete: "cascade" }),
    by: text("by").$type<"buyer" | "shop" | "market">().notNull(),
    message: boolean("message").notNull().default(false),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("market_events_order").on(t.orderId, t.createdAt)],
);

/** One review for each delivered order, so only buyers can write one. */
export const marketReviews = pgTable(
  "market_reviews",
  {
    orderId: uuid("order_id").primaryKey().references(() => marketOrders.id, { onDelete: "cascade" }),
    shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
    stars: integer("stars").notNull(),
    body: text("body"),
    reply: text("reply"),
    hidden: boolean("hidden").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("market_reviews_shop").on(t.shopId, t.createdAt), check("market_reviews_stars", sql`${t.stars} between 1 and 5`)],
);

/** Commission a shop has paid to the marketplace. */
export const commissionPayments = pgTable(
  "commission_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
    amountFils: fils("amount_fils").notNull(),
    note: text("note"),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("commission_payments_shop").on(t.shopId), check("commission_payments_amount", sql`${t.amountFils} > 0`)],
);

export type Shop = typeof shops.$inferSelect;
export type Listing = typeof listings.$inferSelect;
export type MarketOrder = typeof marketOrders.$inferSelect;

// ---------------------------------------------------------------------------
// Finding customers
// ---------------------------------------------------------------------------

/** Something that brings in customers, with a page of its own for one kind of customer. */
export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    name: text("name").notNull(),
    segment: text("segment").$type<Segment>().notNull(),
    channel: leadChannelEnum("channel").notNull(),
    costAed: integer("cost_aed").notNull().default(0),
    token: text("token").notNull().unique(),
    active: boolean("active").notNull().default(true),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("campaigns_studio").on(t.studioId), check("campaigns_cost", sql`${t.costAed} >= 0`)],
);

/** People who may become customers. Once they ask for something, they are a lead. */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    name: text("name").notNull(),
    company: text("company"),
    phone: text("phone"),
    /** The last nine digits, so one person isn't kept twice however the number is written. */
    phoneKey: text("phone_key"),
    email: text("email"),
    segment: text("segment").$type<Segment>(),
    community: text("community"),
    source: text("source").notNull(),
    /** They said the studio may contact them. */
    agreed: boolean("agreed").notNull().default(false),
    /** 'lead' = asked for something, 'no' = never contact again. */
    status: text("status").$type<"new" | "tried" | "later" | "lead" | "no">().notNull().default("new"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    /** Not before this day. */
    nextOn: date("next_on"),
    lastAt: timestamp("last_at", { withTimezone: true }),
    tries: integer("tries").notNull().default(0),
    note: text("note"),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("contacts_phone").on(t.studioId, t.phoneKey), uniqueIndex("contacts_email").on(t.studioId, t.email), index("contacts_owner").on(t.studioId, t.ownerId, t.status, t.nextOn), index("contacts_lead").on(t.leadId), check("contacts_status", sql`${t.status} in ('new', 'tried', 'later', 'lead', 'no')`)],
);
/** Every try to reach someone, and what they said. */
export const contactCalls = pgTable(
  "contact_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    contactId: uuid("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    result: text("result").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("contact_calls_contact").on(t.contactId), index("contact_calls_user").on(t.studioId, t.userId, t.createdAt)],
);

/** What a salesperson should reach in a month. An empty segment is everything together. */
export const salesTargets = pgTable(
  "sales_targets",
  {
    studioId: studioRef(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** YYYY-MM */
    month: text("month").notNull(),
    segment: text("segment").notNull().default(""),
    wonAed: integer("won_aed"),
    talks: integer("talks"),
    quotes: integer("quotes"),
  },
  (t) => [primaryKey({ columns: [t.studioId, t.userId, t.month, t.segment] }), check("sales_targets_month", sql`${t.month} ~ '^[0-9]{4}-[0-9]{2}$'`)],
);

/** The studio's own follow-up plan for a kind of customer. Without a row, the usual one is used. */
export const followPlans = pgTable("follow_plans", { studioId: studioRef(), segment: text("segment").$type<Segment>().notNull(), steps: jsonb("steps").$type<PlanStep[]>().notNull() }, (t) => [primaryKey({ columns: [t.studioId, t.segment] })]);

/** What the client said after the handover. The token goes into the link they give to friends. */
export const clientReviews = pgTable(
  "client_reviews",
  {
    leadId: uuid("lead_id").primaryKey().references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    stars: integer("stars").notNull(),
    body: text("body"),
    name: text("name").notNull(),
    /** They allowed the studio to show it to others. */
    mayShow: boolean("may_show").notNull().default(false),
    token: uuid("token").notNull().unique().defaultRandom(),
    createdAt: createdAt(),
  },
  (t) => [index("client_reviews_studio").on(t.studioId, t.createdAt), check("client_reviews_stars", sql`${t.stars} between 1 and 5`)],
);

/** Companies that send customers: building managers, developers, brokers, malls, and clients who bring more. */
export const allies = pgTable(
  "allies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    kind: text("kind").$type<AllyKind>().notNull(),
    name: text("name").notNull(),
    person: text("person"),
    phone: text("phone"),
    email: text("email"),
    /** Buildings and communities they look after. A lead from there is recognised. */
    places: jsonb("places").$type<string[]>().notNull().default([]),
    status: text("status").$type<"idea" | "talking" | "active" | "paused">().notNull().default("idea"),
    /** For each signed job: hundredths of a percent of it, or whole dirhams. */
    rewardBps: integer("reward_bps").notNull().default(0),
    rewardAed: integer("reward_aed").notNull().default(0),
    /** On their list of approved contractors until this day. */
    listedUntil: date("listed_until"),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    nextOn: date("next_on"),
    note: text("note"),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [index("allies_studio").on(t.studioId), check("allies_reward", sql`${t.rewardBps} between 0 and 2000 and ${t.rewardAed} >= 0`)],
);
/** What is owed to whoever sent a customer that signed. */
export const rewards = pgTable(
  "rewards",
  {
    leadId: uuid("lead_id").primaryKey().references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    allyId: uuid("ally_id").references(() => allies.id, { onDelete: "set null" }),
    /** The past client who sent them. */
    friendId: uuid("friend_id").references(() => leads.id, { onDelete: "set null" }),
    toName: text("to_name").notNull(),
    amountFils: fils("amount_fils").notNull(),
    paidOn: date("paid_on"),
    paidRef: text("paid_ref"),
    createdAt: createdAt(),
  },
  (t) => [index("rewards_studio").on(t.studioId), check("rewards_amount", sql`${t.amountFils} > 0`)],
);

export type Ally = typeof allies.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;

/** Automations the studio makes itself: when this happens, only for these leads, do these steps. */
export const ownRules = pgTable(
  "own_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    name: text("name").notNull(),
    trigger: jsonb("trigger").$type<Trigger>().notNull(),
    only: jsonb("only").$type<Only>().notNull(),
    steps: jsonb("steps").$type<OwnStep[]>().notNull(),
    /** Learned from one person's habit: it works for them alone. Null is for the whole studio. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** The habit it came from, so that it isn't offered again. */
    habit: text("habit"),
    /** How often in a row its task wasn't needed. After the second it switches itself off. */
    misses: integer("misses").notNull().default(0),
    on: boolean("is_on").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("own_rules_studio").on(t.studioId)],
);
/** Each time one ran. The same thing on the same lead never runs twice. */
export const ownRuns = pgTable(
  "own_runs",
  {
    studioId: studioRef(),
    ruleId: uuid("rule_id").notNull().references(() => ownRules.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    occasion: text("occasion").notNull(),
    at: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.leadId, t.occasion] }), index("own_runs_lead").on(t.leadId), index("own_runs_studio").on(t.studioId, t.at)],
);

/** A task that comes back every day, week or month, for one person. */
export const repeats = pgTable(
  "repeats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    every: text("every").$type<"day" | "week" | "month">().notNull(),
    nextOn: day("next_on").notNull(),
    habit: text("habit"),
    misses: integer("misses").notNull().default(0),
    on: boolean("is_on").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("repeats_due").on(t.studioId, t.nextOn)],
);
/** Habits someone doesn't want taken over. */
export const habitsOff = pgTable("habits_off", { studioId: studioRef(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), key: text("key").notNull(), createdAt: createdAt() }, (t) => [primaryKey({ columns: [t.studioId, t.userId, t.key] })]);

/** What people in a studio write to each other. */
export const notes = pgTable(
  "team_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    fromId: uuid("from_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    toId: uuid("to_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("team_messages_to").on(t.toId, t.studioId, t.createdAt), index("team_messages_from").on(t.fromId, t.studioId, t.createdAt)],
);

// Moving things and getting them through a gate ------------------------------------------------------------

/** Where trucks start, where the workshop is, and whether complete gate passes go out by themselves. */
export const moveRules = pgTable("move_rules", {
  studioId: uuid("studio_id").primaryKey().references(() => studios.id, { onDelete: "cascade" }),
  yard: text("yard"),
  factory: text("factory"),
  autoPass: boolean("auto_pass").notNull().default(false),
});
export const trucks = pgTable(
  "trucks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    kind: text("kind").$type<TruckKey>().notNull(),
    plate: text("plate").notNull(),
    driverName: text("driver_name"),
    driverPhone: text("driver_phone"),
    driverIdNo: text("driver_id_no"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("trucks_plate").on(t.studioId, t.plate)],
);
export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    number: text("number").notNull(),
    day: day("day").notNull(),
    kind: text("kind").$type<TruckKey>().notNull(),
    /** Empty: a truck has to be hired. */
    truckId: uuid("truck_id").references(() => trucks.id, { onDelete: "set null" }),
    /** Someone has settled the day and the truck, so the planner leaves this trip alone. */
    fixed: boolean("fixed").notNull().default(false),
    /** The hired truck. */
    plate: text("plate"),
    driverName: text("driver_name"),
    driverPhone: text("driver_phone"),
    driverIdNo: text("driver_id_no"),
    km: integer("km").notNull().default(0),
    savedKm: integer("saved_km").notNull().default(0),
    /** The driver's page. */
    token: text("token").notNull().unique(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("trips_day").on(t.studioId, t.day), uniqueIndex("trips_number").on(t.studioId, t.number)],
);
/** One load from one place to another: an order to fetch, something to take back, finished joinery, or goods from the store. */
export const hauls = pgTable(
  "hauls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id").references(() => trips.id, { onDelete: "set null" }),
    key: text("key").notNull(),
    what: text("what").$type<"order" | "back" | "made" | "store" | "own">().notNull(),
    title: text("title").notNull(),
    items: jsonb("items").$type<PassItem[]>().notNull().default([]),
    fromName: text("from_name").notNull(),
    fromAddress: text("from_address"),
    fromPhone: text("from_phone"),
    toName: text("to_name").notNull(),
    toAddress: text("to_address"),
    toPhone: text("to_phone"),
    /** Which end is the job's site. */
    site: text("site").$type<"from" | "to" | null>(),
    kg: integer("kg").notNull().default(0),
    /** Tenths of a cubic metre. */
    dm: integer("volume_tenths").notNull().default(0),
    cm: integer("longest_cm").notNull().default(0),
    sure: boolean("sure").notNull().default(true),
    readyOn: day("ready_on").notNull(),
    byOn: day("by_on"),
    /** The time agreed for loading, "09:00". Goes when the day changes by itself. */
    time: text("time"),
    pickedAt: timestamp("picked_at", { withTimezone: true }),
    droppedAt: timestamp("dropped_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("hauls_key").on(t.studioId, t.key), index("hauls_trip").on(t.tripId), index("hauls_po").on(t.poId)],
);
/** Who lets things into a job's site, and what they want to see. */
export const gateRules = pgTable(
  "gate_rules",
  {
    leadId: uuid("lead_id").primaryKey().references(() => leads.id, { onDelete: "cascade" }),
    studioId: studioRef(),
    /** False: no pass is needed there. */
    on: boolean("is_on").notNull().default(true),
    kind: text("kind").$type<GateKind>().notNull(),
    host: text("host"),
    hostEmail: text("host_email"),
    unit: text("unit"),
    hours: text("hours"),
  },
  (t) => [index("gate_rules_studio").on(t.studioId)],
);
/** Copies that go with a request, and the gate's own blank form. Personal ones can be removed at any time. */
export const gatePapers = pgTable(
  "gate_papers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    kind: text("kind").$type<"company" | "person" | "vehicle" | "form">().notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    expiresOn: day("expires_on"),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    /** Boxes in a form that can be filled. */
    boxes: integer("boxes").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("gate_papers_studio").on(t.studioId, t.kind)],
);
export const gatePasses = pgTable(
  "gate_passes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id").references(() => trips.id, { onDelete: "set null" }),
    key: text("key").notNull(),
    number: text("number").notNull(),
    direction: text("direction").$type<"in" | "out">().notNull(),
    status: text("status").$type<PassStatus>().notNull().default("draft"),
    reason: text("reason").notNull(),
    day: day("day").notNull(),
    /** Tools that go in and must come out again by this day. */
    backOn: day("back_on"),
    items: jsonb("items").$type<PassItem[]>().notNull().default([]),
    driverName: text("driver_name"),
    driverPhone: text("driver_phone"),
    driverIdNo: text("driver_id_no"),
    plate: text("plate"),
    truck: text("truck"),
    /** Why it has to be asked for again. */
    note: text("note"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentTo: text("sent_to"),
    /** The number the gate gave. */
    ref: text("ref"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("gate_passes_key").on(t.studioId, t.key), index("gate_passes_day").on(t.studioId, t.day), index("gate_passes_lead").on(t.leadId)],
);

/** Which of the studio's own rates it uses for a row of the pre-filled bill of quantities. */
export const boqRates = pgTable(
  "boq_rates",
  {
    studioId: uuid("studio_id").notNull().references(() => studios.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.studioId, t.key] }), index("boq_rates_product").on(t.productId)],
);

/** A one-time link to choose a new password, made by a manager for someone in their team. */
export const passwordLinks = pgTable(
  "password_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("password_links_user").on(t.userId)],
);

/** Who is paid every month. Someone without a sign-in, like a fitter, can be here too. */
export const payPeople = pgTable("pay_people", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  /** Their sign-in, so they can open their own payslips. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  job: text("job"),
  joinedOn: day("joined_on").notNull(),
  leftOn: day("left_on"),
  basicFils: fils("basic_fils").notNull(),
  allowanceFils: fils("allowance_fils").notNull().default(0),
  hoursPerDay: integer("hours_per_day").notNull().default(8),
  createdAt: createdAt(),
}, (t) => [index("pay_people_studio").on(t.studioId), uniqueIndex("pay_people_user").on(t.studioId, t.userId)]);

/** The salaries of one month. Prepared, approved by the owner, then paid. */
export const payRuns = pgTable("pay_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  month: text("month").notNull(),
  status: text("status").$type<PayStatus>().notNull().default("draft"),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  paidOn: day("paid_on"),
  ref: text("ref"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("pay_runs_month").on(t.studioId, t.month)]);

/** One salary of one month, with the figures it was worked out from. */
export const payLines = pgTable("pay_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  runId: uuid("run_id").notNull().references(() => payRuns.id, { onDelete: "cascade" }),
  personId: uuid("person_id").notNull().references(() => payPeople.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  job: text("job"),
  basicFils: fils("basic_fils").notNull(),
  allowanceFils: fils("allowance_fils").notNull(),
  days: integer("days").notNull(),
  monthDays: integer("month_days").notNull(),
  hoursPerDay: integer("hours_per_day").notNull(),
  unpaidHalves: integer("unpaid_halves").notNull().default(0),
  /** Days without pay that the time off list holds for this month. */
  offDays: integer("off_days").notNull().default(0),
  overtimeMinutes: integer("overtime_minutes").notNull().default(0),
  commissionFils: fils("commission_fils").notNull().default(0),
  extraFils: fils("extra_fils").notNull().default(0),
  lessFils: fils("less_fils").notNull().default(0),
  note: text("note"),
  netFils: fils("net_fils").notNull(),
}, (t) => [uniqueIndex("pay_lines_person").on(t.runId, t.personId), index("pay_lines_studio").on(t.studioId)]);

/** What the owner or the accountant entered for one financial year, for the corporate tax estimate. */
export const taxYears = pgTable("tax_years", {
  studioId: studioRef(),
  startsOn: day("starts_on").notNull(),
  /** Rent, licences and other costs that aren't in Fitwise. */
  otherFils: fils("other_fils").notNull().default(0),
  relief: boolean("relief").notNull().default(false),
  filedOn: day("filed_on"),
}, (t) => [primaryKey({ columns: [t.studioId, t.startsOn] })]);

/** Money spent without a purchase order: a taxi, a box of screws, two extra men for a day. */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    /** Empty: for the office, not for a job. */
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    byId: uuid("by_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    what: text("what").notNull(),
    paidTo: text("paid_to"),
    spentOn: day("spent_on").notNull(),
    netFils: fils("net_fils").notNull(),
    vatFils: fils("vat_fils").notNull().default(0),
    /** Paid by the person, so the studio owes it to them. */
    ownPocket: boolean("own_pocket").notNull().default(false),
    status: text("status").notNull().default("pending"),
    decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason"),
    repaidOn: day("repaid_on"),
    receiptType: text("receipt_type"),
    receipt: bytea("receipt"),
    createdAt: createdAt(),
  },
  (t) => [
    index("expenses_studio").on(t.studioId, t.spentOn),
    index("expenses_lead").on(t.leadId),
    index("expenses_by").on(t.byId),
    check("expenses_values", sql`${t.netFils} > 0 and ${t.vatFils} >= 0 and ${t.status} in ('pending', 'approved', 'rejected')`),
  ],
);

/** Days someone isn't there. No reason is asked or kept: it is nobody's business in here. */
export const timeOff = pgTable(
  "time_off",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    fromOn: day("from_on").notNull(),
    toOn: day("to_on").notNull(),
    status: text("status").notNull().default("asked"),
    /** Who does their work meanwhile. */
    coverId: uuid("cover_id").references(() => users.id, { onDelete: "set null" }),
    /** Taken off the salary. Only the person, managers and the accountant see it. */
    unpaid: boolean("unpaid").notNull().default(false),
    decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Why the answer was no. */
    reply: text("reply"),
    createdAt: createdAt(),
  },
  (t) => [
    index("time_off_studio").on(t.studioId, t.toOn),
    index("time_off_user").on(t.userId),
    check("time_off_values", sql`${t.toOn} >= ${t.fromOn} and ${t.status} in ('asked', 'approved', 'declined')`),
  ],
);

/** Takes back part of an invoice, or all of it. Like the invoice, it can't be changed afterwards. */
/** A part of an invoice that the client paid before the rest. */
export const clientReceipts = pgTable("client_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  paymentId: uuid("payment_id").notNull().references(() => clientPayments.id, { onDelete: "cascade" }),
  fils: fils("fils").notNull(),
  receivedOn: day("received_on").notNull(),
  ref: text("ref").notNull(),
  createdAt: createdAt(),
}, (t) => [index("client_receipts_payment").on(t.paymentId), index("client_receipts_day").on(t.studioId, t.receivedOn)]);

export const creditNotes = pgTable(
  "credit_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studioId: studioRef(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id").notNull().references(() => clientPayments.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    netFils: fils("net_fils").notNull(),
    vatFils: fils("vat_fils").notNull(),
    reason: text("reason").notNull(),
    madeOn: day("made_on").notNull(),
    madeById: uuid("made_by_id").references(() => users.id, { onDelete: "set null" }),
    token: text("token").notNull().unique(),
    /** The invoice was paid already, so this goes back to the client. */
    refund: boolean("refund").notNull().default(false),
    refundedOn: day("refunded_on"),
    refundRef: text("refund_ref"),
  },
  (t) => [
    index("credit_notes_payment").on(t.paymentId),
    index("credit_notes_lead").on(t.leadId),
    uniqueIndex("credit_notes_number").on(t.studioId, t.number),
    check("credit_notes_amounts", sql`${t.netFils} > 0 and ${t.vatFils} >= 0`),
  ],
);

/** One line of a bank statement, and what it paid. */
export const bankLines = pgTable("bank_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  day: day("day").notNull(),
  text: text("text").notNull(),
  /** Money in is above zero, money out below. */
  fils: fils("fils").notNull(),
  /** Its fingerprint, so that a statement read twice counts once. */
  key: text("key").notNull(),
  /** A name for what isn't a paper here, such as a bank charge. What it paid is in bank_ties. */
  label: text("label").$type<Label>(),
  doneBy: text("done_by"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("bank_lines_key").on(t.studioId, t.key),
  index("bank_lines_day").on(t.studioId, t.day),
  check("bank_lines_fils", sql`${t.fils} <> 0`),
]);
/** What a line paid. One transfer can pay several papers, and each paper is paid by one line. */
export const bankTies = pgTable("bank_ties", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  lineId: uuid("line_id").notNull().references(() => bankLines.id, { onDelete: "cascade" }),
  paidKind: text("paid_kind").$type<PaidKind>().notNull(),
  paidId: uuid("paid_id").notNull(),
}, (t) => [uniqueIndex("bank_ties_paid").on(t.studioId, t.paidKind, t.paidId), index("bank_ties_line").on(t.lineId)]);

/** The safety papers of a job, behind one link for the building. */
export const safetyPacks = pgTable("safety_packs", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  leadId: uuid("lead_id").notNull().unique().references(() => leads.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  people: jsonb("people").$type<SitePeople>().notNull(),
  createdAt: createdAt(),
}, (t) => [index("safety_packs_studio").on(t.studioId)]);

/** One kind of work: how it is done and what could go wrong. Any change needs a new approval. */
export const safetyPapers = pgTable("safety_papers", {
  id: uuid("id").primaryKey().defaultRandom(),
  studioId: studioRef(),
  packId: uuid("pack_id").notNull().references(() => safetyPacks.id, { onDelete: "cascade" }),
  work: text("work").$type<WorkKey>().notNull(),
  body: jsonb("body").$type<Paper>().notNull(),
  /** Goes up with every change, so nobody approves what they haven't seen. */
  rev: integer("rev").notNull().default(1),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  /** The name as it stood then, also after the person has left. */
  approvedBy: text("approved_by"),
  briefings: jsonb("briefings").$type<Briefing[]>().notNull().default([]),
}, (t) => [uniqueIndex("safety_papers_work").on(t.packId, t.work), index("safety_papers_studio").on(t.studioId)]);

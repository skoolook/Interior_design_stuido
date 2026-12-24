import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", [
  "owner",
  "sales_manager",
  "salesperson",
  "surveyor",
  "designer",
  "estimator",
  "project_manager",
  "partner",
]);

export const studioKindEnum = pgEnum("studio_kind", ["studio", "freelance"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const studios = pgTable("studios", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  kind: studioKindEnum("kind").notNull().default("studio"),
  brandColor: text("brand_color").notNull().default("#1d1d1f"),
  logoUrl: text("logo_url"),
  /** UAE tax registration number and address, printed on purchase orders. */
  trn: text("trn"),
  address: text("address"),
  minMarginPct: integer("min_margin_pct").notNull().default(20),
  paymentTerms: text("payment_terms").notNull().default("40% advance, 40% on progress, 20% on handover"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("memberships_user_studio").on(t.userId, t.studioId)],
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
  /** Awards made with fewer supplier quotes than this need a written reason. */
  minQuotes: integer("min_quotes").notNull().default(3),
  /** Bills up to this total (AED, incl. VAT) that pass every check are approved without a person. 0 = off. */
  autoApproveBillsAed: integer("auto_approve_bills_aed").notNull().default(0),
  /** Codes in the studio's own chart of accounts, used in the journal. */
  codeMaterials: text("code_materials").notNull().default("5000"),
  codeInputVat: text("code_input_vat").notNull().default("1300"),
  codePayables: text("code_payables").notNull().default("2000"),
  codeBank: text("code_bank").notNull().default("1000"),
  /** SHA-256 of the key that accounting software uses to read the accounts feed. */
  accountsKeyHash: text("accounts_key_hash").unique(),
});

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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
  scope: scopeEnum("scope").notNull().default("full_fit_out"),
  community: text("community"),
  building: text("building"),
  areaSqft: integer("area_sqft"),
  budgetMinAed: integer("budget_min_aed"),
  budgetMaxAed: integer("budget_max_aed"),
  timelineWeeks: integer("timeline_weeks"),
  notes: text("notes"),
  stage: leadStageEnum("stage").notNull().default("new"),
  score: integer("score").notNull().default(0),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }),
  firstContactAt: timestamp("first_contact_at", { withTimezone: true }),
  wonValueAed: integer("won_value_aed"),
  lostReason: text("lost_reason"),
  lostCompetitor: text("lost_competitor"),
  lostCompetitorPriceAed: integer("lost_competitor_price_aed"),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [index("leads_studio_stage").on(t.studioId, t.stage)]);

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
}, (t) => [index("activities_lead").on(t.leadId, t.createdAt)]);

export type Lead = typeof leads.$inferSelect;
export type LeadStage = (typeof leadStageEnum.enumValues)[number];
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
export const docKindEnum = pgEnum("doc_kind", ["rfq", "po", "grn"]);

const fils = (name: string) => bigint(name, { mode: "number" });
const qty = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });
const day = (name: string) => date(name, { mode: "string" });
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
    paymentTerms: text("payment_terms"),
    advancePct: integer("advance_pct").notNull().default(0),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("suppliers_studio_name").on(t.studioId, sql`lower(${t.name})`),
    check("suppliers_advance", sql`${t.advancePct} between 0 and 100`),
  ],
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
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("procurement_items_lead").on(t.leadId),
    check("procurement_items_qty", sql`${t.quantity} > 0`),
    check("procurement_items_wastage", sql`${t.wastagePct} between 0 and 100`),
  ],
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
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedById: uuid("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    approvedById: uuid("approved_by_id").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedBy: text("acknowledged_by"),
    closeReason: text("close_reason"),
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
  },
  (t) => [
    uniqueIndex("po_lines_unique").on(t.poId, t.itemId),
    index("po_lines_item").on(t.itemId),
    check("po_lines_qty", sql`${t.quantity} > 0`),
    check("po_lines_rate", sql`${t.rateFils} >= 0`),
  ],
);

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
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("receipts_studio_number").on(t.studioId, t.number), index("receipts_po").on(t.poId)],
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
    rejectReason: text("reject_reason"),
  },
  (t) => [
    primaryKey({ columns: [t.receiptId, t.poLineId] }),
    index("receipt_lines_po_line").on(t.poLineId),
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
    index("procurement_events_lead").on(t.leadId, t.createdAt),
    index("procurement_events_po").on(t.poId, t.createdAt),
  ],
);

export const fileKindEnum = pgEnum("file_kind", ["delivery_note", "photo", "supplier_quote", "invoice", "other"]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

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
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("po_files_po").on(t.poId)],
);

export type FileKind = (typeof fileKindEnum.enumValues)[number];
export type Supplier = typeof suppliers.$inferSelect;
export type ProcurementProject = typeof procurementProjects.$inferSelect;
export type ProcurementItem = typeof procurementItems.$inferSelect;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;
export type SupplierInvoice = typeof supplierInvoices.$inferSelect;
export type Trade = (typeof tradeEnum.enumValues)[number];
export type PoStatus = (typeof poStatusEnum.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];
export type PoProgress = (typeof poProgressEnum.enumValues)[number];

import {
  boolean,
  integer,
  pgEnum,
  pgTable,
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
  brandColor: text("brand_color").notNull().default("#0f766e"),
  logoUrl: text("logo_url"),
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
});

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
});

export type Lead = typeof leads.$inferSelect;
export type LeadStage = (typeof leadStageEnum.enumValues)[number];
export type ProjectType = (typeof projectTypeEnum.enumValues)[number];
export type ActivityType = (typeof activityTypeEnum.enumValues)[number];

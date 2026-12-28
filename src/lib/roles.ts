import type { Role } from "@/db/schema";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Studio owner",
  sales_manager: "Sales manager",
  salesperson: "Salesperson",
  surveyor: "Surveyor / site staff",
  designer: "Designer",
  estimator: "Estimator",
  project_manager: "Project manager",
  partner: "Partner (lead referrer)",
  sales_coordinator: "Sales coordinator",
  buyer: "Procurement officer",
  accountant: "Accountant",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Everything in the studio: team, branding, margins and discount approvals.",
  sales_manager: "All leads and pipeline, assigns leads, approves quotations and purchase orders.",
  salesperson: "Own leads, qualification calls, site surveys, proposals and negotiation.",
  surveyor: "Site surveys and re-measures, and checks in deliveries on site.",
  designer: "Reviews and edits design options, layouts and materials.",
  estimator: "Reviews bills of quantities, rates and quotations; runs supplier quotes and orders.",
  project_manager: "Runs assigned jobs end to end; for freelance project managers working with the studio.",
  partner: "Submits leads and sees only their own leads and commission.",
  sales_coordinator: "Shares out leads, keeps quotations moving between sales, design and estimation, and sends them. No costs.",
  buyer: "Supplier quotes, purchase orders, deliveries and stock.",
  accountant: "Client invoices and payments, supplier bills, VAT and exports. Pays what a manager approved.",
};

export const ASSIGNABLE_ROLES: Role[] = [
  "owner",
  "sales_manager",
  "sales_coordinator",
  "salesperson",
  "designer",
  "estimator",
  "buyer",
  "project_manager",
  "surveyor",
  "accountant",
  "partner",
];

export type Permission =
  | "manage_team"
  | "manage_settings"
  | "view_all_leads"
  | "view_procurement"
  | "view_costs"
  | "manage_procurement"
  | "receive_goods"
  | "approve_spend"
  | "view_all_quotes"
  | "price_quotes"
  | "view_catalogue"
  | "manage_catalogue"
  | "manage_money"
  | "view_pay";

const PERMISSIONS: Record<Permission, Role[]> = {
  manage_team: ["owner", "sales_manager"],
  manage_settings: ["owner"],
  view_all_leads: ["owner", "sales_manager", "sales_coordinator"],
  view_procurement: ["owner", "sales_manager", "estimator", "buyer", "project_manager", "designer", "surveyor", "accountant"],
  // Site staff receive goods but don't see what the studio paid.
  view_costs: ["owner", "sales_manager", "estimator", "buyer", "project_manager", "designer", "accountant"],
  manage_procurement: ["owner", "sales_manager", "estimator", "buyer", "project_manager"],
  receive_goods: ["owner", "sales_manager", "buyer", "project_manager", "surveyor"],
  approve_spend: ["owner", "sales_manager"],
  // A salesperson sees the quotations on their own leads, without costs.
  view_all_quotes: ["owner", "sales_manager", "sales_coordinator", "estimator", "buyer", "project_manager", "designer", "accountant"],
  price_quotes: ["owner", "sales_manager", "estimator"],
  view_catalogue: ["owner", "sales_manager", "sales_coordinator", "salesperson", "estimator", "buyer", "project_manager", "designer", "accountant"],
  manage_catalogue: ["owner", "sales_manager", "estimator", "buyer", "project_manager"],
  // Records money in and out. Deciding to spend it stays with approve_spend.
  manage_money: ["owner", "sales_manager", "accountant"],
  // What each person earns. Only an owner says yes to it.
  view_pay: ["owner", "accountant"],
};

export function can(role: Role, permission: Permission) {
  return PERMISSIONS[permission].includes(role);
}

/** A sales manager can invite anyone except owners. */
export function canAssignRole(actor: Role, target: Role) {
  if (actor === "owner") return true;
  if (actor === "sales_manager") return target !== "owner";
  return false;
}

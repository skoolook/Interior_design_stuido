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
};

export const ASSIGNABLE_ROLES: Role[] = [
  "owner",
  "sales_manager",
  "salesperson",
  "surveyor",
  "designer",
  "estimator",
  "project_manager",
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
  | "manage_catalogue";

const PERMISSIONS: Record<Permission, Role[]> = {
  manage_team: ["owner", "sales_manager"],
  manage_settings: ["owner"],
  view_all_leads: ["owner", "sales_manager"],
  view_procurement: ["owner", "sales_manager", "estimator", "project_manager", "designer", "surveyor"],
  // Site staff receive goods but don't see what the studio paid.
  view_costs: ["owner", "sales_manager", "estimator", "project_manager", "designer"],
  manage_procurement: ["owner", "sales_manager", "estimator", "project_manager"],
  receive_goods: ["owner", "sales_manager", "project_manager", "surveyor"],
  approve_spend: ["owner", "sales_manager"],
  // A salesperson sees the quotations on their own leads, without costs.
  view_all_quotes: ["owner", "sales_manager", "estimator", "project_manager", "designer"],
  price_quotes: ["owner", "sales_manager", "estimator"],
  view_catalogue: ["owner", "sales_manager", "salesperson", "estimator", "project_manager", "designer"],
  manage_catalogue: ["owner", "sales_manager", "estimator", "project_manager"],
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

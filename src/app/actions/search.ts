"use server";

import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, purchaseOrders, suppliers } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { visibleLeads } from "@/lib/lead-data";
import { STAGE_LABEL } from "@/lib/leads";
import { PO_STATUS_LABEL } from "@/lib/procurement";
import { can } from "@/lib/roles";

export type SearchHit = { kind: string; title: string; detail: string; href: string };

/** Finds leads, orders and suppliers the signed-in person is allowed to see. */
export async function search(query: string): Promise<SearchHit[]> {
  const ctx = await requireStudio();
  const text = typeof query === "string" ? query.trim().slice(0, 80) : "";
  if (text.length < 2 || ctx.role === "partner") return [];
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const studioId = ctx.studio.id;
  const [leadRows, orderRows, supplierRows] = await Promise.all([
    db
      .select({ id: leads.id, title: leads.title, client: clients.name, stage: leads.stage })
      .from(leads)
      .innerJoin(clients, eq(clients.id, leads.clientId))
      .where(and(visibleLeads(ctx), or(ilike(leads.title, like), ilike(clients.name, like), ilike(leads.community, like))))
      .orderBy(desc(leads.updatedAt))
      .limit(6),
    can(ctx.role, "view_procurement")
      ? db
          .select({ id: purchaseOrders.id, number: purchaseOrders.number, supplier: suppliers.name, status: purchaseOrders.status })
          .from(purchaseOrders)
          .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
          .where(and(eq(purchaseOrders.studioId, studioId), or(ilike(purchaseOrders.number, like), ilike(suppliers.name, like))))
          .orderBy(desc(purchaseOrders.createdAt))
          .limit(6)
      : [],
    can(ctx.role, "view_costs")
      ? db
          .select({ id: suppliers.id, name: suppliers.name, contact: suppliers.contactName })
          .from(suppliers)
          .where(and(eq(suppliers.studioId, studioId), ilike(suppliers.name, like)))
          .limit(4)
      : [],
  ]);
  return [
    ...leadRows.map((l) => ({ kind: "Lead", title: l.title, detail: STAGE_LABEL[l.stage], href: `/leads/${l.id}` })),
    ...orderRows.map((o) => ({ kind: "Order", title: `${o.number}, ${o.supplier}`, detail: PO_STATUS_LABEL[o.status], href: `/procurement/orders/${o.id}` })),
    ...supplierRows.map((s) => ({ kind: "Supplier", title: s.name, detail: s.contact ?? "", href: `/procurement/suppliers/${s.id}` })),
  ];
}

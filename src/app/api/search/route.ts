import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, purchaseOrders, suppliers } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { visibleLeads } from "@/lib/lead-data";
import { STAGE_LABEL } from "@/lib/leads";
import { PO_STATUS_LABEL, moneyShort } from "@/lib/procurement";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { findProducts, listQuotes } from "@/lib/studio-data";
import { actorOf } from "@/lib/procurement-data";
import { listRooms } from "@/lib/room-service";
import { can } from "@/lib/roles";
import type { SearchHit } from "@/app/(app)/search";

/**
 * Finds leads, orders and suppliers the signed-in person is allowed to see. A
 * plain request and not a server action: actions wait for each other, so a slow
 * save would hold the search up.
 */
export async function GET(req: Request) {
  const ctx = await requireStudio();
  return Response.json(await find(ctx, (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80)), { headers: { "Cache-Control": "private, no-store" } });
}

async function find(ctx: Awaited<ReturnType<typeof requireStudio>>, text: string): Promise<SearchHit[]> {
  if (text.length < 2 || ctx.role === "partner") return [];
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const studioId = ctx.studio.id;
  const [leadRows, orderRows, supplierRows, quoteRows, productRows, roomRows] = await Promise.all([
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
    listQuotes(ctx),
    can(ctx.role, "view_catalogue") ? findProducts(studioId, { q: text, limit: 5 }) : { rows: [] },
    can(ctx.role, "view_catalogue") ? listRooms(actorOf(ctx)) : [],
  ]);
  return [
    ...leadRows.map((l) => ({ kind: "Lead", title: l.title, detail: STAGE_LABEL[l.stage], href: `/leads/${l.id}` })),
    ...orderRows.map((o) => ({ kind: "Order", title: `${o.number}, ${o.supplier}`, detail: PO_STATUS_LABEL[o.status], href: `/procurement/orders/${o.id}` })),
    ...quoteRows
      .filter((q) => `${q.number} ${q.client} ${q.title}`.toLowerCase().includes(text.toLowerCase()))
      .slice(0, 5)
      .map((q) => ({ kind: "Quote", title: `${q.number}, ${q.client}`, detail: QUOTE_STATUS_LABEL[q.status], href: `/quotes/${q.id}` })),
    ...roomRows
      .filter((r) => `${r.name} ${r.lead ?? ""}`.toLowerCase().includes(text.toLowerCase()))
      .slice(0, 4)
      .map((r) => ({ kind: "3D room", title: r.name, detail: r.lead ?? "No client yet", href: `/experience/rooms/${r.id}` })),
    ...productRows.rows.map((p) => ({ kind: "Product", title: p.name, detail: moneyShort(p.priceFils), href: `/catalogue/${p.id}` })),
    ...supplierRows.map((s) => ({ kind: "Supplier", title: s.name, detail: s.contact ?? "", href: `/procurement/suppliers/${s.id}` })),
  ];
}

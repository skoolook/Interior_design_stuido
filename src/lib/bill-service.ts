/** Bills that suppliers send themselves. */
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { memberships, supplierInvoices, type InvoiceStatus } from "@/db/schema";
import { billableNet, dayText, money } from "./procurement";
import { acceptedValue, billByToken } from "./procurement-service";
import { notify } from "./studio-service";

export async function sendBill(...x: Parameters<typeof billByToken>) {
  const r = await billByToken(...x);
  if (!r.passed)
    await db.transaction(async (tx) => {
      const people = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, r.studioId), inArray(memberships.role, ["accountant", "owner"])));
      const books = people.filter((p) => p.role === "accountant");
      await notify(tx, r.studioId, (books.length ? books : people).map((p) => p.id), null, { title: `Bill from ${r.supplier}`, detail: `${x[1].invoiceNo} for ${money(x[1].netFils + x[1].vatFils)} on ${r.number}`, href: `/procurement/orders/${r.poId}#invoices` });
    });
  return r.passed ? "Thank you. Your bill matches the order and is accepted for payment." : "Thank you. We have your bill. You can see here when it is accepted and paid.";
}

const SAYS: Record<InvoiceStatus, string> = { pending: "Being checked", approved: "Accepted, waiting for payment", paid: "Paid", rejected: "Not accepted. Please call us." };
type Po = { id: string; netFils: number; subtotalFils: number; advancePct: number; vatPct: number };
/** What a supplier sees of their own bills, and what is left to bill. Reasons and names stay with the studio. */
export async function billsFor(po: Po) {
  const [rows, accepted] = await Promise.all([
    db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, po.id)).orderBy(desc(supplierInvoices.createdAt)),
    acceptedValue(db, [po.id]),
  ]);
  const billed = rows.filter((b) => b.status !== "rejected").reduce((n, b) => n + b.netFils, 0);
  const left = Math.max(0, po.netFils - billed);
  const now = Math.max(0, billableNet(po, accepted.get(po.id) ?? 0) - billed);
  return {
    left, now, vat: Math.round(((now || left) * po.vatPct) / 100),
    rows: rows.map((b) => ({ id: b.id, no: b.invoiceNo, on: b.invoicedOn, totalFils: b.netFils + b.vatFils, state: b.status, says: b.status === "paid" && b.paidOn ? `Paid on ${dayText(b.paidOn)}` : b.status === "approved" && b.dueOn ? `Accepted, to be paid by ${dayText(b.dueOn)}` : SAYS[b.status] })),
  };
}

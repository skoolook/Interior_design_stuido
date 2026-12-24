import { db } from "@/db";
import { getJournal, readPeriod } from "@/lib/accounts-data";
import { requireStudio } from "@/lib/auth";
import { today, toCsv } from "@/lib/procurement";
import { auditBills } from "@/lib/procurement-service";
import { can } from "@/lib/roles";

const aed = (fils: number) => fils / 100;

export async function GET(request: Request) {
  const ctx = await requireStudio();
  if (!can(ctx.role, "approve_spend")) return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const type = params.get("type");
  const period = readPeriod(params);
  if (!period) return new Response("Check the dates", { status: 400 });

  let rows: (string | number | null)[][];
  if (type === "journal") {
    rows = [
      ["Date", "Entry", "Account code", "Account", "Contact", "Reference", "Job", "Debit (AED)", "Credit (AED)"],
      ...(await getJournal(ctx.studio.id, period)).map((l) => [
        l.date, l.entry, l.code, l.account, l.contact, l.reference, l.job, aed(l.debitFils), aed(l.creditFils),
      ]),
    ];
  } else if (type === "bills" || type === "audit") {
    // The audit report covers everything unless dates are given.
    const all = await auditBills(db, ctx.studio.id);
    const bills = type === "audit" && !params.has("from") ? all : all.filter((b) => b.invoicedOn >= period.from && b.invoicedOn <= period.to);
    rows =
      type === "bills"
        ? [
            ["Supplier", "Supplier TRN", "Bill no.", "Bill date", "Due date", "Order", "Job", "Status", "Before VAT (AED)", "VAT (AED)", "Total (AED)", "Paid on", "Payment ref"],
            ...bills.map((b) => [
              b.supplier, b.supplierTrn, b.invoiceNo, b.invoicedOn, b.dueOn, b.poNumber, b.job, b.status,
              aed(b.netFils), aed(b.vatFils), aed(b.netFils + b.vatFils), b.paidOn, b.paymentRef,
            ]),
          ]
        : [
            ["Supplier", "Bill no.", "Bill date", "Order", "Total (AED)", "Status", "Result", "Open findings", "Signed-off findings", "Review note"],
            ...bills.map((b) => [
              b.supplier, b.invoiceNo, b.invoicedOn, b.poNumber, aed(b.netFils + b.vatFils), b.status,
              b.findings.some((f) => f.level !== "low") ? "Needs review" : "Passed",
              b.findings.map((f) => f.text).join("; "), b.cleared.map((f) => f.text).join("; "), b.auditNote,
            ]),
          ];
  } else return new Response("Not found", { status: 404 });

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fitwise-${type}-${today()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

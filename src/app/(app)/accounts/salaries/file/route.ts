import { requireStudio } from "@/lib/auth";
import { hoursText } from "@/lib/pay";
import { salariesOf } from "@/lib/pay-service";
import { toCsv } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";

/** The approved salaries of a month, for the bank or the exchange house. */
export async function GET(req: Request) {
  const ctx = await requireStudio();
  const id = new URL(req.url).searchParams.get("run") ?? "";
  const run = can(ctx.role, "view_pay") ? (await salariesOf(actorOf(ctx), id)).run : null;
  if (!run || run.id !== id || run.status === "draft") return new Response("Not found", { status: 404 });
  const aed = (fils: number) => fils / 100;
  const csv = toCsv([
    ["Name", "Job", "Basic and allowances (AED)", "Unpaid days", "Less for unpaid days (AED)", "Extra hours", "For extra hours (AED)", "Commission (AED)", "Extra (AED)", "Deduction (AED)", "To pay (AED)", "Note"],
    ...run.lines.map((l) => [l.name, l.job, aed(l.earnedFils), l.unpaidHalves / 2, aed(l.unpaidFils), Number(hoursText(l.overtimeMinutes)), aed(l.overtimeFils), aed(l.commissionFils), aed(l.extraFils), aed(l.lessFils), aed(l.netFils), l.note]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="salaries-${run.month}.csv"`, "Cache-Control": "private, no-store" } });
}

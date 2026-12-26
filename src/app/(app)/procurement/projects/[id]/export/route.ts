import { requireStudio } from "@/lib/auth";
import { ITEM_STAGE_LABEL, TRADE_LABEL, lineTotal, toCsv } from "@/lib/procurement";
import { getProject, getSchedule } from "@/lib/procurement-data";
import { can } from "@/lib/roles";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStudio();
  const project = can(ctx.role, "view_costs") ? await getProject(ctx.studio.id, (await params).id) : null;
  if (!project?.setup) return new Response("Not found", { status: 404 });
  const rows = await getSchedule(project.leadId);
  const aed = (fils: number | null) => (fils == null ? null : fils / 100);
  const csv = toCsv([
    ["Item", "Specification", "Trade", "Room", "Unit", "Quantity", "Wastage %", "To buy in total", "Placed with suppliers", "On site", "Still to place", "Budget rate (AED)", "Budget (AED)", "Needed on site", "Order by", "Status"],
    ...rows.map((r) => [
      r.name, r.spec, TRADE_LABEL[r.trade], r.room, r.unit, r.quantity, r.wastagePct, r.needed, r.placed, r.delivered, r.unplaced,
      aed(r.budgetRateFils), r.budgetRateFils == null ? null : aed(lineTotal(r.needed, r.budgetRateFils)),
      r.requiredOn, r.orderByDay, ITEM_STAGE_LABEL[r.stage],
    ]),
  ]);
  const name = project.title.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "job";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="schedule-${name}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

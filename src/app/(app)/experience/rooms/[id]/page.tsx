import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { roomAction } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import { SALES_DESK } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { categories, getRoom, roomView, standIns } from "@/lib/room-service";
import { levelFor, segmentInfo, segmentOf } from "@/lib/segments";
import { usedMaterials, usedProducts } from "@/lib/cabinet";
import { saidOf } from "@/lib/supplier-link";
import { designLeads } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { RoomStudio } from "@/components/room/studio";
import { Alert, Card, Field, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { linkClass } from "../../../procurement/parts";

export const metadata: Metadata = { title: "3D room" };

export default async function RoomPage({ params }: PageProps<"/experience/rooms/[id]">) {
  const ctx = await requirePermission("view_catalogue");
  const row = await getRoom(actorOf(ctx), (await params).id);
  if (!row) notFound();
  const { room, lead } = row;
  const costs = can(ctx.role, "view_costs");
  const [view, cats, leads, alts] = await Promise.all([roomView(room, costs), categories(ctx.studio.id, true), designLeads(ctx), standIns(ctx.studio.id, room.data.items.flatMap((i) => i.productId ?? []), costs)]);
  const said = await saidOf(ctx.studio.id, [...usedMaterials(room.data), ...usedProducts(room.data)]);
  const who = lead && segmentInfo(segmentOf(lead));
  const quotes = SALES_DESK.includes(ctx.role) || can(ctx.role, "price_quotes");
  const speaks = await tongue(), { t, around, ago, back } = speaks;
  return (
    <div {...around}>
      <div className="flex flex-wrap items-center justify-between gap-3"><Link href="/experience" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Experience centre")}</Link>{!room.chosenAt && <Link href={`/experience/sets?room=${room.id}`} className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100">{t("Add a ready set")}</Link>}</div>
      <div className="mt-3">
        {room.chosenAt && <div className="mb-4"><Alert kind="ok">{t("{a} chose this room {when}. It is kept as they saw it.", { a: room.chosenBy!, when: ago(room.chosenAt) })}</Alert></div>}
        <RoomStudio key={room.chosenAt ? "chosen" : "open"} view={view} data={room.data} name={room.name} categories={cats} alts={alts}
          sale={{ roomId: room.id, budgetFils: room.budgetFils, jobBudgetAed: lead?.budgetMaxAed ?? null, customer: who?.label ?? null, cares: who?.cares ?? null, level: lead ? levelFor(lead) : "mid", looks: who?.looks ?? [], said }}
          save={{ id: room.id, seen: room.updatedAt.toISOString(), locked: !!room.chosenAt, costs, rates: costs && can(ctx.role, "price_quotes"), leadId: room.leadId }} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card className="p-5">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">{t("Client")}</h2>
          {lead && <p className="mb-3 text-sm"><Link href={`/leads/${lead.id}`} className={linkClass}><bdi>{lead.title}</bdi></Link> · <Link href={`/design/${lead.id}`} className={linkClass}>{t("Approvals and files")}</Link></p>}
          <ActionForm action={roomAction} hidden={{ id: room.id }} buttons={[{ label: "Save", intent: "lead", variant: "secondary" }]}>
            <Field label={t("This room is for")}><Select name="leadId" defaultValue={room.leadId ?? ""}><option value="">{t("No client yet")}</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.client}: {l.title}</option>)}</Select></Field>
          </ActionForm>
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 text-lg font-semibold tracking-tight">{t("Share")}</h2>
          <p className="mb-4 text-sm text-neutral-600">{room.sharedAt ? (room.viewedAt ? t("The client opened it {when}.", { when: ago(room.viewedAt) }) : t("Shared. Not opened yet.")) : t("The client gets the room in 3D, can change finishes and furniture, and can say yes.")}</p>
          {room.sharedAt ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2"><CopyLink path={`/room/${room.token}`} label={t("Copy link")} /><CopyLink path={`/room/${room.token}`} share={`https://wa.me/?text=${encodeURIComponent(t("Your room “{a}” in 3D: ", { a: room.name }))}`} label={t("WhatsApp")} /></div>
              <ActionForm action={roomAction} hidden={{ id: room.id }} buttons={[{ label: "Stop sharing", intent: "unshare", variant: "ghost" }]} />
            </div>
          ) : <ActionForm action={roomAction} hidden={{ id: room.id }} buttons={[{ label: "Share with the client", intent: "share" }]} />}
        </Card>
        <Card className="p-5">
          <h2 className="mb-1 text-lg font-semibold tracking-tight">{t("Quotation")}</h2>
          <p className="mb-4 text-sm text-neutral-600">{t(room.quotationId ? "Send it again to replace this room's lines with what is on screen." : "Every item, cabinet and finish becomes a priced line.")}</p>
          {quotes && <ActionForm action={roomAction} hidden={{ id: room.id }} buttons={[{ label: room.quotationId ? "Update the quotation" : "Add to a quotation", intent: "quote" }]} />}
          {room.quotationId && <p className="mt-3 text-sm"><Link href={`/quotes/${room.quotationId}`} className={linkClass}>{t("Open the quotation")}</Link></p>}
        </Card>
      </div>
      <div className="mt-6"><ActionForm action={roomAction} hidden={{ id: room.id }} buttons={[{ label: "Make a copy", intent: "copy", variant: "secondary" }, ...(room.chosenAt ? [] : [{ label: "Delete room", intent: "delete", variant: "danger" as const, confirm: t("Delete “{a}”?", { a: room.name }) }])]} /></div>
    </div>
  );
}

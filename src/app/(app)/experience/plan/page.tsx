import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { requirePermission } from "@/lib/auth";
import { LEVELS, LOOK_KEYS } from "@/lib/levels";
import { briefFor, spaceInfo } from "@/lib/planner";
import { actorOf } from "@/lib/procurement-data";
import { getRoom, plannerKit } from "@/lib/room-service";
import { SEGMENT_KEYS, levelFor, segmentInfo, segmentOf } from "@/lib/segments";
import { designLeads } from "@/lib/studio-data";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { db } from "@/db";
import { leads as leadRows } from "@/db/schema";
import { linkClass } from "../../procurement/parts";
import { Planner } from "./planner";

export const metadata: Metadata = { title: "Plan a space" };

export default async function PlanPage({ searchParams }: PageProps<"/experience/plan">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const isId = /^[0-9a-f-]{36}$/;
  const [kit, leads, again] = await Promise.all([plannerKit(ctx.studio.id), designLeads(ctx), isId.test(one("room")) ? getRoom(actorOf(ctx), one("room")) : null]);
  const leadId = leads.find((l) => l.id === (again?.room.leadId ?? one("lead")))?.id ?? "";
  const [lead] = leadId ? await db.select().from(leadRows).where(eq(leadRows.id, leadId)) : [];
  const segment = SEGMENT_KEYS.find((k) => k === one("for")) ?? (lead ? segmentOf(lead) : "restaurant");
  const who = segmentInfo(segment);
  const first = again?.room.data.brief ?? briefFor(segment, lead?.areaSqft ? lead.areaSqft * 0.0929 : null, one("style"));
  const speaks = await tongue(), { t, around, back } = speaks;
  return (
    <div {...around}>
      <Link href={`/experience?for=${segment}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Experience centre")}</Link>
      <div className="mt-3"><PageHeader title={t("Plan a space")} description={t("Answer with the client beside you. The rooms, partitions and furniture place themselves.")} /></div>
      {kit.pieces.length < 20 ? <Card>{t("The planner furnishes with the ready-made library. Add it in the experience centre first.")} <Link href="/experience" className={linkClass}>{t("Experience centre")}</Link></Card> : (
        <Planner key={`${segment}${leadId}${one("style")}${again?.room.id}`} kit={kit} first={first} look={LOOK_KEYS.find((k) => k === one("look")) ?? who.looks[0]} level={LEVELS.find((l) => l === one("level")) ?? (lead ? levelFor(lead) : who.level)} looks={who.looks}
          leads={leads.map((l) => ({ id: l.id, label: `${l.client}: ${l.title}` }))} leadId={leadId} budgetAed={lead?.budgetMaxAed ?? null} ask={spaceInfo(first.kind) ? who.ask : null} />
      )}
    </div>
  );
}

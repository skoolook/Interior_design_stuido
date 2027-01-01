import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { SALES_DESK } from "@/lib/leads";
import { SPACE_KEYS } from "@/lib/planner";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { listRooms, setKit } from "@/lib/room-service";
import { isSet, setInfo } from "@/lib/sets";
import { designLeads } from "@/lib/studio-data";
import { tongue } from "@/lib/tongue";
import { SetBuilder } from "./builder";

export async function generateMetadata({ params }: PageProps<"/experience/sets/[key]">): Promise<Metadata> {
  const { key } = await params;
  return { title: isSet(key) ? setInfo(key).label : "Ready sets" };
}

export default async function SetPage({ params, searchParams }: PageProps<"/experience/sets/[key]">) {
  const ctx = await requirePermission("view_catalogue");
  const { key } = await params;
  if (!isSet(key)) notFound();
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [kit, leads, rooms] = await Promise.all([setKit(ctx.studio.id), designLeads(ctx), listRooms(actorOf(ctx))]);
  const open = rooms.filter((r) => !r.chosenAt);
  const back = new URLSearchParams({ ...(SPACE_KEYS.some((k) => k === one("for")) && { for: one("for") }), ...(open.some((r) => r.id === one("room")) && { room: one("room") }), ...(leads.some((l) => l.id === one("lead")) && { lead: one("lead") }) }).toString();
  const { t, around, back: arrow } = await tongue();
  return (
    <div {...around}>
      <Link href={`/experience/sets${back && `?${back}`}`} className="text-sm text-neutral-600 hover:text-neutral-900">{arrow} {t("Ready sets")}</Link>
      <SetBuilder set={key} kit={kit} leads={leads.map((l) => ({ id: l.id, label: `${l.client}: ${l.title}` }))} leadId={leads.find((l) => l.id === one("lead"))?.id ?? ""}
        rooms={open.map((r) => ({ id: r.id, label: r.lead ? `${r.name}, ${r.lead}` : r.name }))} roomId={open.find((r) => r.id === one("room"))?.id ?? ""}
        quotes={SALES_DESK.includes(ctx.role) || can(ctx.role, "price_quotes")} />
    </div>
  );
}

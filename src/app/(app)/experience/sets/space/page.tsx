import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { SALES_DESK } from "@/lib/leads";
import { spaceFrom } from "@/lib/planner";
import { can } from "@/lib/roles";
import { spaceKit } from "@/lib/room-service";
import { isSet } from "@/lib/sets";
import { designLeads } from "@/lib/studio-data";
import { tongue } from "@/lib/tongue";
import { SpaceBuilder } from "./builder";

export const metadata: Metadata = { title: "Join sets into a space" };

export default async function SpacePage({ searchParams }: PageProps<"/experience/sets/space">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [kit, leads] = await Promise.all([spaceKit(ctx.studio.id), designLeads(ctx)]);
  const add = one("add");
  const { t, around, back } = await tongue();
  return (
    <div {...around}>
      <Link href="/experience/sets" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Ready sets")}</Link>
      <SpaceBuilder kit={kit} space={spaceFrom(one("for")) ?? "office"} first={isSet(add) ? add : null}
        leads={leads.map((l) => ({ id: l.id, label: `${l.client}: ${l.title}` }))} leadId={leads.find((l) => l.id === one("lead"))?.id ?? ""}
        quotes={SALES_DESK.includes(ctx.role) || can(ctx.role, "price_quotes")} />
    </div>
  );
}

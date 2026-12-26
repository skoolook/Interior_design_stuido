import type { Metadata } from "next";
import { payReward } from "@/app/actions/allies";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { listRewards } from "@/lib/ally-service";
import { requirePermission } from "@/lib/auth";
import { dayText, money, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { Tag } from "../../leads/badges";

export const metadata: Metadata = { title: "Rewards" };

export default async function RewardsPage() {
  const ctx = await requirePermission("manage_money");
  const rows = await listRewards(actorOf(ctx));
  return (
    <>
      <PageHeader title="Rewards" description="For partners and clients who sent someone that signed. Pay them once the new client has paid." />
      {rows.length === 0 && <p className="text-sm text-neutral-600">Nothing yet. A reward appears here on the day a recommended customer signs.</p>}
      <ul className="grid gap-5 lg:grid-cols-2">
        {rows.map(({ r, title, ready }) => (
          <li key={r.leadId}><Card className="h-full">
            <p className="flex items-start justify-between gap-3"><span className="font-semibold">{r.toName}</span><Tag tone={r.paidOn ? "outline" : ready ? "solid" : "amber"}>{r.paidOn ? "Paid" : ready ? "Ready to pay" : "The client hasn't paid yet"}</Tag></p>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{money(r.amountFils)}</p>
            <p className="mt-1 text-sm text-neutral-600">For {title}{r.paidOn && `, paid ${dayText(r.paidOn)}${r.paidRef ? `, ${r.paidRef}` : ""}`}</p>
            {!r.paidOn && ["owner", "accountant"].includes(ctx.role) && <ActionForm action={payReward} hidden={{ leadId: r.leadId }} className="mt-5" buttons={[{ label: "Mark as paid", confirm: ready ? undefined : "The new client hasn't paid anything yet. Mark it as paid anyway?" }]}><div className="grid gap-4 sm:grid-cols-2"><Field label="Paid on"><Input name="paidOn" type="date" max={today()} defaultValue={today()} /></Field><Field label="Reference"><Input name="ref" maxLength={120} /></Field></div></ActionForm>}
          </Card></li>
        ))}
      </ul>
    </>
  );
}

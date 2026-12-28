import type { Metadata } from "next";
import { payReward } from "@/app/actions/allies";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { listRewards } from "@/lib/ally-service";
import { requirePermission } from "@/lib/auth";
import { money, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";

export const metadata: Metadata = { title: "Rewards" };

export default async function RewardsPage() {
  const ctx = await requirePermission("manage_money");
  const speaks = await tongue(), { t, day, around } = speaks;
  const rows = await listRewards(actorOf(ctx));
  return (
    <div {...around}>
      <PageHeader title={t("Rewards")} description={t("For partners and clients who sent someone that signed. Pay them once the new client has paid.")} />
      {rows.length === 0 && <p className="text-sm text-neutral-600">{t("Nothing yet. A reward appears here on the day a recommended customer signs.")}</p>}
      <ul className="grid gap-5 lg:grid-cols-2">
        {rows.map(({ r, title, ready }) => (
          <li key={r.leadId}><Card className="h-full">
            <p className="flex items-start justify-between gap-3"><span className="font-semibold"><bdi>{r.toName}</bdi></span><Tag tone={r.paidOn ? "outline" : ready ? "solid" : "amber"}>{t(r.paidOn ? "Paid" : ready ? "Ready to pay" : "The client hasn't paid yet")}</Tag></p>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{money(r.amountFils)}</p>
            <p className="mt-1 text-sm text-neutral-600">{t("For {title}", { title })}{r.paidOn && <>{t(", ")}{t("paid {day}", { day: day(r.paidOn) })}{r.paidRef && <>{t(", ")}<bdi>{r.paidRef}</bdi></>}</>}</p>
            {!r.paidOn && ["owner", "accountant"].includes(ctx.role) && <ActionForm action={payReward} hidden={{ leadId: r.leadId }} className="mt-5" buttons={[{ label: "Mark as paid", confirm: ready ? undefined : "The new client hasn't paid anything yet. Mark it as paid anyway?" }]}><div className="grid gap-4 sm:grid-cols-2"><Field label={t("Paid on")}><Input name="paidOn" type="date" max={today()} defaultValue={today()} /></Field><Field label={t("Reference")}><Input name="ref" maxLength={120} /></Field></div></ActionForm>}
          </Card></li>
        ))}
      </ul>
    </div>
  );
}

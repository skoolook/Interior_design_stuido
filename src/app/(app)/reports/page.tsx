import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requireStudio, type StudioContext } from "@/lib/auth";
import type { BringKind } from "@/lib/bring";
import { readMore } from "@/lib/made";
import { money, moneyShort } from "@/lib/procurement";
import { cashAhead, decisionsOf, reportsFor } from "@/lib/report-service";
import { can } from "@/lib/roles";
import { Section, Stat, linkClass } from "../procurement/parts";
import { Bring } from "./bring";
import { Files } from "./files";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const kinds: BringKind[] = [...(can(ctx.role, "manage_team") ? (["jobs", "enquiries"] as const) : []), ...(can(ctx.role, "manage_procurement") ? (["suppliers"] as const) : [])];
  const { t, around } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Reports")} description={t("The Excel sheets your firm works with, filled in from today's work.")} />
      <Files reports={reportsFor(ctx.role)}>
        {/* The button is there at once. This is worked out meanwhile. */}
        <Suspense fallback={<Card className="mb-6 text-sm text-neutral-700">{t("Working out what to decide")}</Card>}><Decide ctx={ctx} /></Suspense>
      </Files>
      {kinds.length > 0 && (
        <Card className="mb-6">
          <h2 className="text-xl font-semibold tracking-tight">{t("Bring in your own Excel")}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-700">{t(kinds.includes("jobs") ? "Your enquiry list, running jobs and suppliers, in one file or several. Fitwise then starts the follow-ups, payment stages and programmes by itself." : "Your supplier list, as it is.")}</p>
          <Bring kinds={kinds} vat={!!ctx.studio.trn} />
          {can(ctx.role, "view_catalogue") && <p className="mt-4 text-sm text-neutral-700">{t(can(ctx.role, "manage_money") ? "Price lists and bank statements have their own place:" : "Price lists have their own place:")} <Link className={linkClass} href="/catalogue">{t("Catalogue")}</Link>{can(ctx.role, "manage_money") && <> · <Link className={linkClass} href="/accounts/bank">{t("Bank")}</Link></>}</p>}
        </Card>
      )}
    </div>
  );
}

async function Decide({ ctx }: { ctx: StudioContext }) {
  const [all, cash] = await Promise.all([decisionsOf(ctx), can(ctx.role, "manage_money") ? cashAhead(ctx.studio.id) : null]);
  const speaks = await tongue(), { t, lang } = speaks;
  const rest = cash && cash.inFils - cash.outFils;
  return (
    <>
      {cash && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label={t("Due from clients in 30 days")} value={moneyShort(cash.inFils)} hint={cash.lateFils ? t("{sum} is late already", { sum: moneyShort(cash.lateFils) }) : t("Nothing is late")} />
          <Stat label={t("Due to suppliers in 30 days")} value={moneyShort(cash.outFils)} />
          <Stat label={t(rest! < 0 ? "Short by" : "Left over")} value={moneyShort(Math.abs(rest!))} hint={t("If everyone pays on time")} />
        </div>
      )}
      <Section title={t("What to decide now")} aside={all.length > 6 && <span className="text-sm text-neutral-600">{t("6 of {n}, the rest are in the file", { n: all.length })}</span>}>
        {all.length === 0 ? <p className="p-5 text-sm text-neutral-700">{t("Nothing waits for you.")}</p> : (
          <ol className="divide-y divide-neutral-100">
            {all.slice(0, 6).map((d) => (
              <li key={d.key}>
                <Link href={d.href} className="flex items-start justify-between gap-4 p-5 text-sm hover:bg-neutral-50">
                  <span className="min-w-0"><span className="block break-words text-base font-medium"><bdi>{readMore(speaks, d.say)}</bdi></span><span className="block break-words text-neutral-700"><bdi>{readMore(speaks, d.why)}</bdi></span>{(d.who || d.days) && <span className="block text-neutral-600">{d.who && <bdi>{d.who}</bdi>}{d.who && d.days ? (lang === "ar" ? "، " : ", ") : ""}{d.days ? t(d.days === 1 ? "waiting one day" : "waiting {n} days", { n: d.days }) : ""}</span>}</span>
                  {d.worthFils != null && <span className="shrink-0 text-end font-semibold tabular-nums" title={money(d.worthFils)}>{moneyShort(d.worthFils)}</span>}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}

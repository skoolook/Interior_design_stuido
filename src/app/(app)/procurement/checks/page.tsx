import type { Metadata } from "next";
import Link from "next/link";
import { savePapers } from "@/app/actions/procurement";
import { db } from "@/db";
import { PAPER_LABEL, PARAMS, type Paper } from "@/lib/buy-check";
import { changesOf, isReady, mayPapers, openChecks, openQueries, paperList } from "@/lib/order-check-service";
import { procurementContext } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Changes } from "../changes";
import { Empty, Section, Stat, linkClass } from "../parts";

export const metadata: Metadata = { title: "Order checks" };
const FEW = 40, DAYS = 90;

export default async function ChecksPage() {
  const { ctx, studioId, manage } = await procurementContext("view_costs");
  const speaks = await tongue(), { t, day, qty, list, ago, around } = speaks;
  const [open, changes, queries, papers] = await Promise.all([openChecks(db, studioId, speaks), changesOf(studioId, { days: DAYS }), openQueries(studioId), paperList(studioId)]);
  const notReady = open.filter((r) => !isReady(r)), ready = open.length - notReady.length, sign = mayPapers(ctx.role);
  const jobs = [...Map.groupBy(notReady.slice(0, FEW), (r) => r.leadId).values()];
  return (
    <div {...around}>
      <PageHeader title={t("Order checks")} description={t("What goes wrong in buying mostly starts before the order: a detail nobody wrote down, a quantity that isn't sold, a change nobody heard about. Fitwise looks for it here.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Still to buy")} value={qty(open.length)} />
        <Stat label={t("Ready to be ordered")} value={open.length ? `${Math.round((ready / open.length) * 100)}%` : "100%"} hint={t("{n} of {all}", { n: ready, all: open.length })} />
        <Stat label={t("Suppliers asking")} value={qty(queries.length)} alert={queries.length > 0} />
        <Stat label={t("Changed too late")} value={qty(changes.length)} hint={t("In {n} days, after suppliers knew", { n: DAYS })} />
      </div>

      {queries.length > 0 && (
        <Section title={t("A supplier says something isn't right")}>
          <ul className="divide-y divide-neutral-100">{queries.map((q) => <li key={q.id} className="px-5 py-4 text-sm"><Link className={linkClass} href={`/procurement/orders/${q.id}`}>{q.number}</Link>{t(", ")}<bdi>{q.supplier}</bdi>{t(", ")}{ago(q.at!)}<p className="mt-1"><bdi>{q.query}</bdi></p></li>)}</ul>
        </Section>
      )}

      <Section title={t("Not ready to be ordered")} aside={<span className="text-sm text-neutral-600">{t("What has to be ordered first stands first")}</span>}>
        {!notReady.length ? <Empty>{t("Everything still to buy is written down and fits.")}</Empty> : (
          <div className="divide-y divide-neutral-200">
            {jobs.map((rows) => (
              <div key={rows[0].leadId} className="p-5">
                <h3 className="font-semibold"><Link className={linkClass} href={`/procurement/projects/${rows[0].leadId}`}><bdi>{rows[0].job}</bdi></Link></h3>
                <ul className="mt-3 grid gap-x-8 gap-y-4 lg:grid-cols-2">
                  {rows.map((r) => (
                    <li key={r.id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">{manage ? <Link className={linkClass} href={`/procurement/items/${r.id}`}><bdi>{r.name}</bdi></Link> : <bdi className="font-medium">{r.name}</bdi>}{r.urgency === "late" ? <Tag tone="red">{t("Late")}</Tag> : r.orderByDay && <span className="text-neutral-600">{t("Order by {day}", { day: day(r.orderByDay) })}</span>}</div>
                      <ul className="mt-1 space-y-0.5 text-amber-800">{r.gaps.filter((g) => g.must).map((g) => <li key={g.key}>{g.say}</li>)}</ul>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {notReady.length > FEW && <p className="p-5 text-sm text-neutral-600">{t("and {n} more", { n: notReady.length - FEW })}</p>}
          </div>
        )}
      </Section>

      <Section title={t("Changed after suppliers knew")} aside={<span className="text-sm text-neutral-600">{t("Last {n} days", { n: DAYS })}</span>}>
        {changes.length ? <Changes rows={changes} speaks={speaks} job manage={manage} /> : <Empty>{t("Nothing was changed after suppliers were asked.")}</Empty>}
      </Section>

      <Section id="papers" title={t("What each kind of thing needs")} aside={<span className="text-sm text-neutral-600">{papers.by ? t("Signed by {who}, {when}", { who: papers.by, when: ago(papers.at!) }) : t("Nobody signed it yet")}</span>}>
        <ActionForm action={savePapers} className="p-5" buttons={sign ? [{ label: "Save and sign" }] : []}>
          <p className="mb-4 text-sm text-neutral-600">{t("Fitwise looks for the details by itself. Tick which papers your clients and the authorities ask for.")}</p>
          <ul className="divide-y divide-neutral-100">
            {papers.kinds.map((k) => (
              <li key={k.key} className="grid gap-x-6 gap-y-2 py-3 text-sm sm:grid-cols-[14rem_1fr_auto] sm:items-center">
                <span className="font-medium">{t(k.label)}</span>
                <span className="text-neutral-600">{list(k.needs.map((p) => t(PARAMS[p].label)))}</span>
                <span className="flex flex-wrap gap-x-5 gap-y-1">{(Object.keys(PAPER_LABEL) as Paper[]).map((p) => <label key={p} className="flex min-h-8 items-center gap-2"><input type="checkbox" name="paper" value={`${k.key}:${p}`} defaultChecked={k.papers.includes(p)} disabled={!sign} aria-label={t("{what}: {paper}", { what: t(k.label), paper: t(PAPER_LABEL[p]) })} className="accent-neutral-900" /> {t(PAPER_LABEL[p])}</label>)}</span>
              </li>
            ))}
          </ul>
        </ActionForm>
      </Section>
    </div>
  );
}

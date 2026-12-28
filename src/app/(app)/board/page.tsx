import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { DESKS, daysHeld, isStuck, type Desk } from "@/lib/flow";
import { STAGE_LABEL, aed } from "@/lib/leads";
import { readable } from "@/lib/made";
import { can } from "@/lib/roles";
import { board } from "@/lib/team-data";
import { Card, PageHeader, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";

export const metadata: Metadata = { title: "Live board" };

export default async function BoardPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const rows = await board(ctx);
  const now = new Date();
  const money = can(ctx.role, "view_all_leads") || ctx.role === "salesperson";
  const desks = (Object.keys(DESKS) as Desk[]).map((desk) => {
    const mine = rows.filter((r) => r.move.desk === desk).sort((a, b) => a.move.since.getTime() - b.move.since.getTime());
    return { desk, rows: mine, stuck: mine.filter((r) => isStuck(r.move, now)).length };
  });
  const speaks = await tongue(), { t, around, list } = speaks;
  return (
    <div {...around}>
      <PageHeader title={t("Live board")} description={t("Every lead and job, whose move it is, and for how long. No need to ask around.")} />
      <nav aria-label={t("Desks")} className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {desks.map((d) => (
          <a key={d.desk} href={d.rows.length ? `#${d.desk}` : undefined} className={cx("block rounded-2xl border border-black/5 p-4 shadow-card", d.stuck ? "bg-neutral-900 text-white" : "bg-white", d.rows.length > 0 && "lift")}>
            <span className={cx("block text-sm", d.stuck ? "text-neutral-300" : "text-neutral-600")}>{t(DESKS[d.desk])}</span>
            <span className="mt-1 block text-3xl font-semibold tracking-tight tabular-nums">{d.rows.length}</span>
            <span className={cx("mt-1 block text-xs", d.stuck ? "text-neutral-300" : "text-neutral-600")}>{d.stuck ? t("{n} waiting too long", { n: d.stuck }) : t(d.rows.length ? "Within its time" : "Nothing waiting")}</span>
          </a>
        ))}
      </nav>
      {rows.length === 0 && (
        <Card className="py-14 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">{t("Nothing is moving yet.")}</h2>
          <p className="mt-2 text-neutral-600">{t("Leads and jobs show up here as soon as there are some.")}</p>
        </Card>
      )}
      <div className="space-y-8">
        {desks.filter((d) => d.rows.length).map((d) => (
          <section key={d.desk} id={d.desk} aria-labelledby={`h-${d.desk}`} className="scroll-mt-20">
            <h2 id={`h-${d.desk}`} className="mb-3 text-lg font-semibold tracking-tight">{t(DESKS[d.desk])} <span className="font-normal text-neutral-600">{d.rows.length}</span></h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {d.rows.slice(0, 60).map((r) => {
                const days = daysHeld(r.move, now);
                return (
                  <li key={r.id}>
                    <Link href={r.href} className="lift flex h-full flex-col rounded-2xl border border-black/5 bg-white p-5 shadow-card">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 font-medium">{readable(speaks, r.move.what)}</span>
                        <Tag tone={isStuck(r.move, now) ? "red" : "quiet"}><span className="whitespace-nowrap">{days ? (days === 1 ? t("1 day") : t("{n} days", { n: days })) : t("Today")}</span></Tag>
                      </span>
                      <span className="mt-1 text-sm text-neutral-600" dir="auto">{r.title}</span>
                      <span className="mt-auto flex justify-between gap-3 pt-4 text-xs text-neutral-600">
                        <span className="truncate">{list([t(STAGE_LABEL[r.stage]), r.move.who])}</span>
                        {money && r.valueAed != null && <span className="shrink-0 tabular-nums">{aed(r.valueAed)}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

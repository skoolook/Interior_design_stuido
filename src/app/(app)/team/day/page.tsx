import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { ACTIVITY_LABEL } from "@/lib/leads";
import { readDone, readable } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { addDays, isDay, today } from "@/lib/procurement";
import { ROLE_LABELS, can } from "@/lib/roles";
import { dayReport, type DayRow } from "@/lib/team-data";
import { Card, PageHeader } from "@/components/ui";
import { Empty } from "../../procurement/parts";
import { CopyText } from "./copy";

export const metadata: Metadata = { title: "Daily report" };

const time = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const kind = (type: string) => (type === "work" || type === "system" || type === "stage_change" ? null : ACTIVITY_LABEL[type as keyof typeof ACTIVITY_LABEL]);
/** What someone typed after a call stays as typed. What Fitwise wrote is read in the reader's language. */
const said = (speaks: Tongue, l: DayRow["lines"][number]) => {
  if (!kind(l.type)) return readDone(speaks, l.body);
  const [how] = l.body.split(": "), known = speaks.t(how);
  return known === how ? l.body : known + l.body.slice(how.length);
};
const counts = ({ t }: Tongue, p: DayRow, all = false) => [
  (all || p.calls > 0) && t(p.calls === 1 ? "{n} call or message" : "{n} calls and messages", { n: p.calls }),
  (all || p.visits > 0) && t(p.visits === 1 ? "{n} meeting or visit" : "{n} meetings and visits", { n: p.visits }),
];
const asText = (speaks: Tongue, p: DayRow, on: string) =>
  [
    [p.name, speaks.day(on)].join(speaks.lang === "ar" ? "، " : ", "),
    counts(speaks, p, true).join(speaks.lang === "ar" ? "، " : ", "),
    "",
    ...p.lines.map((l) => `- ${[l.job, said(speaks, l)].filter(Boolean).join(": ")}`),
    ...(p.next.length ? ["", speaks.t("Next:"), ...p.next.map((n) => `- ${readable(speaks, n.title)}`)] : []),
  ].join("\n");

const SHOWN = 6;

function Lines({ rows, links, speaks }: { rows: DayRow["lines"]; links: boolean; speaks: Tongue }) {
  return (
    <ol className="divide-y divide-neutral-100 border-t border-neutral-100 text-sm">
      {rows.map((l) => (
        <li key={l.id} className="grid grid-cols-[3rem_1fr] gap-3 px-5 py-3">
          <span className="tabular-nums text-neutral-600">{time(l.at)}</span>
          <span className="min-w-0">
            {kind(l.type) && <span className="font-medium">{speaks.t(kind(l.type)!)}: </span>}<bdi>{said(speaks, l)}</bdi>
            {l.job && l.leadId && <span className="block text-neutral-600"><bdi>{links ? <Link className="hover:underline" href={`/leads/${l.leadId}`}>{l.job}</Link> : l.job}</bdi></span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function DayPage({ searchParams }: PageProps<"/team/day">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const speaks = await tongue(), { t, list, around, back, lang } = speaks, ahead = lang === "ar" ? "←" : "→";
  const { on } = await searchParams;
  const now = today();
  const day = typeof on === "string" && isDay(on) && on <= now ? on : now;
  const rows = await dayReport(ctx, day);
  const manage = can(ctx.role, "manage_team");
  const seesLeads = ctx.role !== "surveyor";
  const busy = rows.filter((r) => r.lines.length);
  const quiet = rows.filter((r) => !r.lines.length);
  const go = "press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50";
  return (
    <div {...around}>
      <PageHeader
        title={day === now ? t("Today") : speaks.day(day)}
        description={manage ? t("What everyone did, written from what they did in the app. Nobody has to type a report.") : t("Your report writes itself from what you do in the app.")}
        actions={
          <div className="flex gap-2">
            <Link className={go} href={`/team/day?on=${addDays(day, -1)}`}>{back} {t("Day before")}</Link>
            {day < now && <Link className={go} href={`/team/day?on=${addDays(day, 1)}`}>{t("Next day")} {ahead}</Link>}
          </div>
        }
      />
      <div className="space-y-5">
        {busy.map((p) => (
          <Card key={p.id} className="p-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-neutral-900 font-semibold text-white">{p.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold"><bdi>{p.name}</bdi></h2>
                <p className="text-sm text-neutral-600">{list([t(ROLE_LABELS[p.role]), ...counts(speaks, p)])}</p>
              </div>
              <CopyText text={asText(speaks, p, day)} name={p.name} />
            </div>
            <Lines rows={p.lines.slice(-SHOWN)} links={seesLeads} speaks={speaks} />
            {p.lines.length > SHOWN && (
              <details className="border-t border-neutral-100">
                <summary className="px-5 py-3.5 text-sm font-medium">{t("{n} earlier", { n: p.lines.length - SHOWN })}</summary>
                <Lines rows={p.lines.slice(0, -SHOWN).slice(-200)} links={seesLeads} speaks={speaks} />
              </details>
            )}
            {p.next.length > 0 && (
              <details className="border-t border-neutral-100 px-5 py-3.5 text-sm">
                <summary className="font-medium">{t(p.next.length === 1 ? "Next: {n} task" : "Next: {n} tasks", { n: p.next.length })}</summary>
                <ul className="mt-2 list-disc space-y-1 ps-5 text-neutral-700">{p.next.slice(0, 15).map((n, i) => <li key={i}><bdi>{readable(speaks, n.title)}</bdi></li>)}</ul>
              </details>
            )}
          </Card>
        ))}
        {busy.length === 0 && <Card className="p-0"><Empty>{t("Nothing was logged on this day.")}</Empty></Card>}
        {busy.length > 0 && quiet.length > 0 && <p className="text-sm text-neutral-600">{t("Nothing logged: {who}", { who: quiet.map((q) => q.name).join(lang === "ar" ? "، " : ", ") })}</p>}
      </div>
    </div>
  );
}

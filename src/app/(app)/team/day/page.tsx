import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { ACTIVITY_LABEL } from "@/lib/leads";
import { addDays, dayText, isDay, plural, today } from "@/lib/procurement";
import { ROLE_LABELS, can } from "@/lib/roles";
import { dayReport, type DayRow } from "@/lib/team-data";
import { Card, PageHeader } from "@/components/ui";
import { Empty } from "../../procurement/parts";
import { CopyText } from "./copy";

export const metadata: Metadata = { title: "Daily report" };

const time = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const kind = (type: string) => (type === "work" || type === "system" || type === "stage_change" ? null : ACTIVITY_LABEL[type as keyof typeof ACTIVITY_LABEL]);
const asText = (p: DayRow, day: string) =>
  [
    `${p.name}, ${dayText(day)}`,
    `${plural(p.calls, "call or message", "calls and messages")}, ${plural(p.visits, "meeting or visit", "meetings and visits")}`,
    "",
    ...p.lines.map((l) => `- ${[l.job, l.body].filter(Boolean).join(": ")}`),
    ...(p.next.length ? ["", "Next:", ...p.next.map((n) => `- ${n.title}`)] : []),
  ].join("\n");

const SHOWN = 6;

function Lines({ rows, links }: { rows: DayRow["lines"]; links: boolean }) {
  return (
    <ol className="divide-y divide-neutral-100 border-t border-neutral-100 text-sm">
      {rows.map((l) => (
        <li key={l.id} className="grid grid-cols-[3rem_1fr] gap-3 px-5 py-3">
          <span className="tabular-nums text-neutral-600">{time(l.at)}</span>
          <span className="min-w-0">
            {kind(l.type) && <span className="font-medium">{kind(l.type)}: </span>}{l.body}
            {l.job && l.leadId && <span className="block text-neutral-600">{links ? <Link className="hover:underline" href={`/leads/${l.leadId}`}>{l.job}</Link> : l.job}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function DayPage({ searchParams }: PageProps<"/team/day">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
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
    <>
      <PageHeader
        title={day === now ? "Today" : dayText(day)}
        description={manage ? "What everyone did, written from what they did in the app. Nobody has to type a report." : "Your report writes itself from what you do in the app."}
        actions={
          <div className="flex gap-2">
            <Link className={go} href={`/team/day?on=${addDays(day, -1)}`}>← Day before</Link>
            {day < now && <Link className={go} href={`/team/day?on=${addDays(day, 1)}`}>Next day →</Link>}
          </div>
        }
      />
      <div className="space-y-5">
        {busy.map((p) => (
          <Card key={p.id} className="p-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-neutral-900 font-semibold text-white">{p.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{p.name}</h2>
                <p className="text-sm text-neutral-600">{[ROLE_LABELS[p.role], p.calls ? plural(p.calls, "call or message", "calls and messages") : null, p.visits ? plural(p.visits, "meeting or visit", "meetings and visits") : null].filter(Boolean).join(" · ")}</p>
              </div>
              <CopyText text={asText(p, day)} name={p.name} />
            </div>
            <Lines rows={p.lines.slice(-SHOWN)} links={seesLeads} />
            {p.lines.length > SHOWN && (
              <details className="border-t border-neutral-100">
                <summary className="px-5 py-3.5 text-sm font-medium">{p.lines.length - SHOWN} earlier</summary>
                <Lines rows={p.lines.slice(0, -SHOWN).slice(-200)} links={seesLeads} />
              </details>
            )}
            {p.next.length > 0 && (
              <details className="border-t border-neutral-100 px-5 py-3.5 text-sm">
                <summary className="font-medium">Next: {plural(p.next.length, "task")}</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-neutral-700">{p.next.slice(0, 15).map((n, i) => <li key={i}>{n.title}</li>)}</ul>
              </details>
            )}
          </Card>
        ))}
        {busy.length === 0 && <Card className="p-0"><Empty>Nothing was logged on this day.</Empty></Card>}
        {busy.length > 0 && quiet.length > 0 && <p className="text-sm text-neutral-600">Nothing logged: {quiet.map((q) => q.name).join(", ")}</p>}
      </div>
    </>
  );
}

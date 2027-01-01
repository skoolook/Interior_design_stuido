import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { answerWeekly, askWeekly, coachSwitch, sendWeekly } from "@/app/actions/work";
import { requireStudio } from "@/lib/auth";
import { weekReports } from "@/lib/coach-service";
import { getStudioSettings } from "@/lib/lead-data";
import { readable } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { aed } from "@/lib/leads";
import { addDays, isDay, today } from "@/lib/procurement";
import { ROLE_LABELS } from "@/lib/roles";
import { weekOf } from "@/lib/today";
import { ActionForm } from "@/components/action-form";
import { Card, Field, PageHeader, Textarea, cx } from "@/components/ui";
import { Empty } from "../../procurement/parts";

export const metadata: Metadata = { title: "Weekly reports" };
type Facts = { done: number; late: number; open: number; wonAed: number | null; list: string[] };

function Numbers({ f, speaks }: { f: Facts; speaks: Tongue }) {
  const { t } = speaks;
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm [&_dd]:text-2xl [&_dd]:font-semibold [&_dd]:tracking-tight [&_dd]:tabular-nums [&_dt]:text-neutral-600">
        <div><dt>{t("Done")}</dt><dd>{f.done}</dd></div>
        <div><dt>{t("Still open")}</dt><dd>{f.open}</dd></div>
        <div><dt>{t("Late")}</dt><dd className={cx(f.late > 0 && "text-red-700")}>{f.late}</dd></div>
        {f.wonAed != null && <div><dt>{t("Won")}</dt><dd>{aed(f.wonAed)}</dd></div>}
      </dl>
      {f.list.length > 0 && <ul className="mt-4 list-disc space-y-1 ps-5 text-sm text-neutral-700">{f.list.map((x, n) => <li key={n}><bdi>{readable(speaks, x)}</bdi></li>)}</ul>}
    </>
  );
}

export default async function WeekPage({ searchParams }: PageProps<"/team/week">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const speaks = await tongue(), { t, day, ago, around, back, lang } = speaks, ahead = lang === "ar" ? "←" : "→", and = lang === "ar" ? "، " : ", ";
  const { of } = await searchParams;
  const now = weekOf(today())[0];
  const week = typeof of === "string" && isDay(of) && of <= today() ? weekOf(of)[0] : now;
  const [{ boss, rows, mine, sent, missing }, settings] = await Promise.all([weekReports(ctx, week), getStudioSettings(ctx.studio.id)]);
  const go = "press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50";
  const others = boss ? rows.filter((r) => r.userId !== ctx.user.id) : [];
  const when = week === now ? t("This week") : t("Week of {day}", { day: day(week) });
  return (
    <div {...around}>
      <PageHeader
        title={when}
        description={boss ? t("The numbers fill themselves in. Your team adds what held them up, and what comes next.") : t("Your report is filled in from what you did. Add a line and send it.")}
        actions={<><Link className={go} href={`/team/week?of=${addDays(week, -7)}`}>{back} {t("Week before")}</Link>{week < now && <Link className={go} href={`/team/week?of=${addDays(week, 7)}`}>{t("Next week")} {ahead}</Link>}</>}
      />
      {boss && week === now && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-6 sm:p-8">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-xl font-semibold tracking-tight">{settings.weeklyReports ? t("Fitwise asks everyone each Friday") : t("Ask for the reports")}</h2>
            <p className="mt-1 text-neutral-600">{missing.length ? t("Still to come: {who}.", { who: missing.join(and) }) : others.length ? t("{n} sent this week.", { n: others.length }) : t("Nobody has been asked this week.")}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <ActionForm action={askWeekly} buttons={[{ label: "Ask everyone now" }]} />
            <ActionForm key={String(settings.weeklyReports)} action={coachSwitch} hidden={{ what: "weekly" }} buttons={[settings.weeklyReports ? { label: "Stop asking on Fridays", intent: "off", variant: "secondary" } : { label: "Ask every Friday", intent: "on", variant: "secondary" }]} />
          </div>
        </Card>
      )}
      {mine && (
        <Card className="mb-6 p-6 sm:p-8">
          <h2 className="mb-4 text-xl font-semibold tracking-tight">{boss ? t("Your own report") : sent ? t("Sent") : t("Your report")}</h2>
          <Numbers f={mine} speaks={speaks} />
          {sent && <p className="mt-4 text-sm text-neutral-600">{t("Sent {when}. You can change it and send it again.", { when: ago(sent.sentAt) })}</p>}
          {sent?.reply && <p className="mt-3 rounded-2xl bg-neutral-100 px-4 py-3 text-sm"><span className="font-medium">{t("Answer:")} </span><bdi>{sent.reply}</bdi></p>}
          <ActionForm action={sendWeekly} hidden={{ week }} buttons={[{ label: sent ? "Send again" : "Send my report" }]} className="mt-6 border-t border-neutral-200 pt-6">
            <Field label={t("What held you up?")} hint={t("Leave it empty if nothing did. Otherwise your manager hears it right away.")}><Textarea name="held" rows={2} maxLength={1500} defaultValue={sent?.held ?? ""} /></Field>
            <Field label={t("What will you finish next week?")}><Textarea name="next" rows={2} maxLength={1500} defaultValue={sent?.next ?? ""} /></Field>
          </ActionForm>
        </Card>
      )}
      {!mine && !boss && (rows[0] ? <Card className="p-6 sm:p-8"><Numbers f={rows[0].facts} speaks={speaks} /><Words r={rows[0]} t={t} /></Card> : <Card className="p-0"><Empty>{t("You sent no report for this week.")}</Empty></Card>)}
      <div className="space-y-5">
        {others.map((r) => (
          <Card key={r.id} className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold tracking-tight"><bdi>{r.name}</bdi></h2>
            <p className="mb-4 text-sm text-neutral-600">{r.role && `${t(ROLE_LABELS[r.role])}${and}`}{t("sent {when}", { when: ago(r.sentAt) })}</p>
            <Numbers f={r.facts} speaks={speaks} />
            <Words r={r} t={t} />
            {!r.reply && (
              <details className="mt-5 border-t border-neutral-100 pt-4">
                <summary className="text-sm font-medium">{t("Answer")}</summary>
                <ActionForm action={answerWeekly} hidden={{ id: r.id }} buttons={[{ label: "Send" }]} className="mt-3"><Field label={t("To {who}", { who: r.name.split(" ")[0] })}><Textarea name="body" rows={2} maxLength={1000} required /></Field></ActionForm>
              </details>
            )}
          </Card>
        ))}
        {boss && !others.length && <Card className="p-0"><Empty>{week === now ? t("Reports show here as they come in.") : t("No reports for this week.")}</Empty></Card>}
      </div>
    </div>
  );
}

const Words = ({ r, t }: { t: Tongue["t"]; r: { held: string | null; next: string | null; reply: string | null } }) => (
  <dl className="mt-5 space-y-3 text-sm [&_dd]:whitespace-pre-line [&_dt]:font-medium">
    {r.held && <div className="rounded-2xl bg-neutral-100 px-4 py-3"><dt>{t("Held up by")}</dt><dd dir="auto">{r.held}</dd></div>}
    {r.next && <div><dt>{t("Next week")}</dt><dd dir="auto" className="text-neutral-700">{r.next}</dd></div>}
    {r.reply && <div><dt>{t("Your studio answered")}</dt><dd dir="auto" className="text-neutral-700">{r.reply}</dd></div>}
  </dl>
);

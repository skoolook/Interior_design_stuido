import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { askTimeOff, decideTimeOff, endTimeOff } from "@/app/actions/time-off";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { addDays, today } from "@/lib/procurement";
import { ROLE_LABELS, can } from "@/lib/roles";
import { team } from "@/lib/studio-data";
import { lengthOf, type Span } from "@/lib/time-off";
import { listOff, type OffRow } from "@/lib/time-off-service";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { longer } from "@/components/long";
import { Choices, Pick } from "@/components/pick";

export const metadata: Metadata = { title: "Time off" };

const DAYS = 21;

export default async function TimeOffPage({ searchParams }: PageProps<"/team/off">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { t, day, list: facts, around, lang } = await tongue();
  const spanText = (s: Span) => (s.fromOn === s.toOn ? day(s.fromOn) : t("{a} to {b}", { a: day(s.fromOn), b: day(s.toOn) }));
  const and = lang === "ar" ? "، " : ", ";
  const [rows, people] = await Promise.all([listOff(ctx), team(ctx.studio.id)]);
  const D = today(), me = ctx.user.id, manage = can(ctx.role, "manage_team");
  const asked = rows.filter((r) => r.status === "asked");
  const sure = rows.filter((r) => r.status === "approved");
  const away = sure.filter((r) => r.fromOn <= D && r.toOn >= D);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(D, i));
  const soon = [...Map.groupBy(sure.filter((r) => r.toOn >= D && r.fromOn <= days[DAYS - 1]), (r) => r.userId).values()];
  const cut = longer(await searchParams, t), text = (o: { name: string }) => o.name, id = (o: OffRow) => o.id;
  const wait = cut("asked", asked, { text, id }), away3 = cut("away", soon, { text: (l) => l[0].name }), past = cut("all", rows.filter((r) => r.status !== "asked").reverse(), { text, id });

  const line = (o: OffRow) => (
    <li key={o.id} id={o.id} className="scroll-mt-24 px-5 py-4 target:bg-amber-50/60">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium">{o.userId === me ? t("You") : <bdi>{o.name}</bdi>}</p>
          <p className="text-sm text-neutral-600">{facts([spanText(o), t(lengthOf(o) === 1 ? "{n} day" : "{n} days", { n: lengthOf(o) }), o.cover && (o.coverId === me ? t("you stand in") : t("{who} stands in", { who: o.cover })), o.unpaid && (manage || o.userId === me) && t("Without pay")])}</p>
        </div>
        <Tag tone={o.status === "asked" ? "amber" : o.status === "declined" ? "red" : undefined}>{o.status === "asked" ? t("Waiting for a yes") : o.status === "declined" ? t("Not approved") : o.toOn < D ? t("Over") : o.fromOn <= D ? t("Away now") : t("Approved")}</Tag>
      </div>
      {o.reply && <p className="mt-2 text-sm text-red-700" dir="auto">{o.reply}</p>}
      {manage && o.status === "asked" && o.also.length > 0 && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">{t(o.also.length === 1 ? "{who} is away in those days too, with the same job." : "{who} are away in those days too, with the same job.", { who: o.also.join(lang === "ar" ? "، " : " and ") })}</p>}
      {manage && o.status === "asked" && o.userId !== me && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <ActionForm action={decideTimeOff} hidden={{ id: o.id }} buttons={[{ label: "Approve", intent: "yes" }]} className="flex flex-wrap items-end gap-3">
            <Field label={t("Who stands in?")}><Pick name="coverId" from="team" none={t("Nobody")} not={o.userId} defaultValue={o.coverId ?? ""} /></Field>
            <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" name="unpaid" defaultChecked={o.unpaid} /> {t("Without pay")}</label>
          </ActionForm>
          <details>
            <summary className="cursor-pointer gap-3 px-2 py-2 text-sm font-medium">{t("No")}</summary>
            <ActionForm action={decideTimeOff} hidden={{ id: o.id }} buttons={[{ label: "Send the answer", intent: "no", variant: "secondary" }]} className="mt-2 space-y-3">
              <Field label={t("Why not?")}><Input name="reply" required maxLength={300} /></Field>
            </ActionForm>
          </details>
        </div>
      )}
      {(o.userId === me || manage) && (o.status !== "approved" || o.toOn >= D) && (
        <div className="mt-2"><ActionForm action={endTimeOff} hidden={{ id: o.id }} buttons={[{ label: o.status === "approved" && o.fromOn < D ? "Back early" : "Take it back", variant: "ghost", confirm: o.status === "approved" && o.fromOn < D ? "Back at work today?" : "Take this off the list?" }]} /></div>
      )}
    </li>
  );

  return (
    <Choices lists={{ team: people.map((p) => [p.id, `${p.name}${and}${lang === "ar" ? t(ROLE_LABELS[p.role]) : ROLE_LABELS[p.role].toLowerCase()}`]) }}>
    <div {...around}>
      <PageHeader title={t("Time off")} description={away.length ? t("Away today: {who}.", { who: away.map((o) => (o.userId === me ? t("you") : o.name)).join(and) }) : t("Everyone is there today.")} />

      <Card className="mb-6">
        <h2 className="mb-1 text-lg font-semibold tracking-tight">{manage ? t("Plan time off") : t("Ask for time off")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{t("No reason is needed. In those days new work goes to others, and nobody is reminded of anything.")}</p>
        <ActionForm action={askTimeOff} resetOnOk buttons={[{ label: ctx.role === "owner" ? "Save" : "Send" }]} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {manage && <Field label={t("Who")}><Select name="userId" defaultValue={me}>{people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? t("{who} (me)", { who: p.name }) : p.name}</option>)}</Select></Field>}
            <Field label={t("First day")}><Input name="fromOn" type="date" required defaultValue={addDays(D, 1)} min={addDays(D, -31)} max={addDays(D, 366)} /></Field>
            <Field label={t("Last day")}><Input name="toOn" type="date" required defaultValue={addDays(D, 1)} min={addDays(D, -31)} /></Field>
            <Field label={t("Who stands in?")} hint={t("Gets the work due in those days")}><Pick name="coverId" from="team" none={manage ? t("Nobody") : t("My manager decides")} not={manage ? undefined : me} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="unpaid" /> {t("Without pay. These days come off the salary by themselves.")}</label>
        </ActionForm>
      </Card>

      {asked.length > 0 && <Section title={t("Waiting for a yes")}>{wait.find}<ul className="divide-y divide-neutral-100">{wait.rows.map(line)}</ul>{wait.more}</Section>}

      <Section title={t("The next three weeks")}>
        {soon.length ? (
          <ul className="divide-y divide-neutral-100">
            {away3.rows.map((list) => (
              <li key={list[0].userId} className="px-5 py-4">
                <div className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm"><bdi className="font-medium">{list[0].name}</bdi><span className="text-neutral-600">{list.map(spanText).join(and)}</span></div>
                <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${DAYS}, minmax(0, 1fr))` }}>
                  {days.map((d) => <span key={d} title={day(d)} className={`h-5 rounded-md ${list.some((o) => o.fromOn <= d && o.toOn >= d) ? "bg-[var(--cash-in)]" : "bg-neutral-100"}`} />)}
                </div>
              </li>
            ))}
            <li aria-hidden="true" className="flex justify-between px-5 py-2 text-xs text-neutral-600"><span>{t("Today")}</span><span>{day(days[DAYS - 1])}</span></li>
          </ul>
        ) : <Empty>{t("Nobody is away in the next three weeks.")}</Empty>}
      </Section>

      <Section title={t("All time off")}>
        {rows.length > asked.length ? <>{past.find}<ul className="divide-y divide-neutral-100">{past.rows.map(line)}</ul>{past.more}</> : <Empty>{t("Nothing planned yet.")}</Empty>}
      </Section>
    </div>
    </Choices>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { saveAlly, saveProgramme, startPlay } from "@/app/actions/allies";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { ALLIES, ALLY_KINDS, ALLY_STATUS, helloLink, helloText, isKind, type AllyKind } from "@/lib/allies";
import { happyClients, listAllies, listRewards, programmeOf } from "@/lib/ally-service";
import { requireStudio } from "@/lib/auth";
import { SALES_DESK, aed, canAssign } from "@/lib/leads";
import { money, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { team } from "@/lib/studio-data";
import { Tag } from "../../leads/badges";
import { linkClass } from "../../procurement/parts";
import { longer } from "@/components/long";
import { Choices, Pick } from "@/components/pick";

const FINISH: Record<AllyKind, string> = { building: "marble", developer: "fluted", broker: "clay", mall: "terrazzo", designer: "linen", company: "sage", client: "oak", supplier: "brass" };

export const metadata: Metadata = { title: "Partners and referrals" };

export default async function PartnersPage({ searchParams }: PageProps<"/customers/partners">) {
  const ctx = await requireStudio();
  const actor = actorOf(ctx), { t, day, list, lang, around } = await tongue(), comma = lang === "ar" ? "، " : ", ";
  const reward = (a: { rewardBps: number; rewardAed: number }) => [a.rewardBps && t("{n}% of each signed job", { n: a.rewardBps / 100 }), a.rewardAed && t("{money} for each signed job", { money: aed(a.rewardAed) })].filter(Boolean).join(lang === "ar" ? " و" : " and ") || t("No reward");
  const runs = canAssign(ctx.role);
  const [rows, people, happy, plan, owed] = await Promise.all([listAllies(actor), team(ctx.studio.id), happyClients(actor), programmeOf(ctx.studio.id), runs ? listRewards(actor) : []]);
  const params = await searchParams, { kind: asked } = params;
  const mine = longer(params, t)("partners", rows, { box: "mb-6", text: (a) => [a.name, a.person, a.owner, ...a.places].join(" ") });
  const kind: AllyKind = isKind(asked) ? asked : "building";
  const now = today();
  const chosen = ALLIES[kind];
  const open = owed.filter((x) => !x.r.paidOn);
  const fields = (a?: (typeof rows)[number]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("What they are")}><Select name="kind" defaultValue={a?.kind ?? kind}>{ALLY_KINDS.map((k) => <option key={k} value={k}>{t(ALLIES[k].label)}</option>)}</Select></Field>
      <Field label={t("Name")}><Input name="name" required maxLength={120} defaultValue={a?.name} placeholder={t("Company or building management")} /></Field>
      <Field label={t("Who you talk to")}><Input name="person" maxLength={120} defaultValue={a?.person ?? ""} /></Field>
      <Field label={t("Phone")}><Input name="phone" type="tel" dir="ltr" maxLength={40} defaultValue={a?.phone ?? ""} /></Field>
      <Field label={t("Email")}><Input name="email" type="email" dir="ltr" maxLength={200} defaultValue={a?.email ?? ""} /></Field>
      <Field label={t("Where you stand")}><Select name="status" defaultValue={a?.status ?? "idea"}>{Object.entries(ALLY_STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
      <div className="sm:col-span-2"><Field label={t("Buildings and communities they look after")} hint={t("One on each line. A lead from there shows this partner, so you know who can open the door.")}><Textarea name="places" rows={3} maxLength={5000} defaultValue={a?.places.join("\n")} /></Field></div>
      <Field label={t("Next call")}><Input name="nextOn" type="date" defaultValue={a?.nextOn ?? ""} /></Field>
      <Field label={t("On their contractor list until")}><Input name="listedUntil" type="date" defaultValue={a?.listedUntil ?? ""} /></Field>
      {runs && <>
        <Field label={t("Reward, percent of each signed job")}><Input name="pct" inputMode="decimal" defaultValue={a?.rewardBps ? a.rewardBps / 100 : ""} /></Field>
        <Field label={t("Reward, AED for each signed job")} hint={t("Some companies don't let their staff take rewards. Ask first.")}><Input name="aed" inputMode="numeric" defaultValue={a?.rewardAed || ""} /></Field>
        <Field label={t("Who looks after them")}><Pick name="ownerId" from="sales" none={t("Nobody yet")} defaultValue={a ? (a.ownerId ?? "") : ctx.user.id} /></Field>
      </>}
      <Field label={t("Notes")}><Input name="note" maxLength={1000} defaultValue={a?.note ?? ""} /></Field>
    </div>
  );
  return (
    <Choices lists={{ sales: people.filter((p) => SALES_DESK.includes(p.role)).map((p) => [p.id, p.name]) }}>
    <div {...around}>
      <PageHeader title={t("Be recommended")} description={t("People trust a name they hear from someone they know. Work with the ones they ask first.")} />

      <section className="mb-10 overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
        <h2 className="sr-only">{t("Ways to get recommended")}</h2>
        <nav aria-label={t("Kinds of partner")} className="flex snap-x scroll-px-5 gap-3 overflow-x-auto p-5">
          {ALLY_KINDS.map((k) => (
            <Link key={k} href={`/customers/partners?kind=${k}`} scroll={false} aria-current={k === kind ? "true" : undefined} className={`press w-36 shrink-0 snap-start overflow-hidden rounded-2xl border ${k === kind ? "border-neutral-900 ring-1 ring-neutral-900" : "border-neutral-200"}`}>
              <span aria-hidden className={`mat mat-${FINISH[k]} block h-16`} /><span className="block px-3 py-2.5 text-sm font-medium leading-tight">{t(ALLIES[k].label)}</span>
            </Link>
          ))}
        </nav>
        <div key={kind} className="rise grid gap-8 border-t border-neutral-200 p-5 sm:p-8 lg:grid-cols-2">
          <div>
            <p className="max-w-md text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{t(chosen.why)}</p>
            <h3 className="mt-6 text-sm text-neutral-600">{t("What you can offer them")}</h3>
            <ul className="mt-2 space-y-2">{chosen.offer.map((o) => <li key={o} className="flex gap-3"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-900" />{t(o)}</li>)}</ul>
          </div>
          <div>
            <h3 className="text-sm text-neutral-600">{t("The first steps")}</h3>
            <ol className="mt-2 divide-y divide-neutral-200">{chosen.steps.map((s) => <li key={s.title} className="flex gap-4 py-3"><span className="w-14 shrink-0 text-sm text-neutral-600">{t("Day {n}", { n: s.day })}</span><span>{t(s.title)}{s.note && <span className="block text-sm text-neutral-600">{t(s.note)}</span>}</span></li>)}</ol>
          </div>
        </div>
        <details className="border-t border-neutral-200 px-5 py-4 sm:px-8"><summary className="font-medium">{lang === "ar" ? t("Add a partner: {kind}", { kind: t(chosen.label) }) : `Add a ${chosen.label.toLowerCase()}`}</summary><ActionForm key={kind} action={saveAlly} className="mt-5" buttons={[{ label: "Add" }]} resetOnOk>{fields()}</ActionForm></details>
      </section>

      <h2 className="mb-4 text-2xl font-semibold tracking-tight">{t("Your partners")}</h2>
      {rows.length === 0 && <p className="mb-10 text-sm text-neutral-600">{t("Nobody yet. Start with the manager of a building you have worked in.")}</p>}
      {mine.find}
      <ul className="mb-10 grid gap-5 lg:grid-cols-2">
        {mine.rows.map((a) => {
          const hello = helloLink(a.phone, helloText(a.kind, { name: a.person ?? a.name, me: ctx.user.name.replace(" (sample)", ""), studio: ctx.studio.name }));
          const soon = a.listedUntil && a.listedUntil <= now;
          return (
            <li key={a.id}>
              <Card className="h-full">
                <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight"><bdi>{a.name}</bdi> <Tag tone={a.status === "active" ? "solid" : "outline"}>{t(ALLY_STATUS[a.status])}</Tag></h3>
                <p className="text-sm text-neutral-600">{list([t(ALLIES[a.kind].label), a.person, a.owner && t("with {name}", { name: a.owner })])}</p>
                {a.places.length > 0 && <p className="mt-2 text-sm"><bdi>{a.places.slice(0, 4).join(comma)}</bdi>{a.places.length > 4 && t(" and {n} more", { n: a.places.length - 4 })}</p>}
                <dl className="mt-5 grid grid-cols-3 gap-4 text-sm [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-600"><div><dt>{t("Sent you")}</dt><dd>{a.leads}</dd></div><div><dt>{t("Signed")}</dt><dd>{a.won}</dd></div><div><dt>{t("Worth")}</dt><dd>{a.wonAed ? aed(a.wonAed) : "—"}</dd></div></dl>
                <p className={`mt-4 text-sm ${soon ? "text-red-700" : "text-neutral-600"}`}>{list([reward(a), a.listedUntil && t(soon ? "contractor list ended {day}" : "on their contractor list until {day}", { day: day(a.listedUntil) }), a.nextOn && t("next call {day}", { day: day(a.nextOn) })])}</p>
                <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                  {a.status !== "paused" && <><CopyLink path={`/enquire/${a.token}`} label={t("Copy their link")} quiet /><Link className={linkClass} target="_blank" href={`/enquire/${a.token}/sheet`}>{t("QR sheet")}</Link></>}
                  {hello && <a className={linkClass} target="_blank" rel="noreferrer" href={hello}>{t("Say hello on WhatsApp")}</a>}
                  {!a.begun && <ActionForm action={startPlay} hidden={{ id: a.id }} buttons={[{ label: "Put the first steps in the diary", variant: "secondary" }]} />}
                </div>
                <details className="mt-4 border-t border-neutral-200 pt-4 text-sm"><summary className="font-medium">{t("Change")}</summary><ActionForm action={saveAlly} hidden={{ id: a.id }} className="mt-4" buttons={[{ label: "Save", variant: "secondary" }]}>{fields(a)}</ActionForm></details>
              </Card>
            </li>
          );
        })}
      </ul>

      {mine.more}
      <h2 className="mb-4 text-2xl font-semibold tracking-tight">{t("Clients who bring friends")}</h2>
      <div className="mb-10 grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <h3 className="text-lg font-semibold tracking-tight">{t("Your thank-you")}</h3>
          <p className="mt-1 text-sm text-neutral-600">{plan.rewardAed ? t("{money} for each friend who signs.", { money: aed(plan.rewardAed) }) : t("No reward yet. A free touch-up works as well as money.")}{plan.gift && <> {t("Their friend gets: {gift}.", { gift: plan.gift })}</>}</p>
          {can(ctx.role, "manage_team") && <ActionForm action={saveProgramme} className="mt-5" buttons={[{ label: "Save" }]}>
            <Field label={t("For the client, AED for each friend who signs")}><Input name="aed" inputMode="numeric" defaultValue={plan.rewardAed || ""} /></Field>
            <Field label={t("For their friend")} hint={t("They see it on the page your client sends them")}><Input name="gift" maxLength={160} defaultValue={plan.gift ?? ""} placeholder={t("For example: a free 3D picture of one room")} /></Field>
          </ActionForm>}
          {!plan.page && <p className="mt-4 text-sm text-red-700">{t("Friends can't reach you yet.")} {can(ctx.role, "manage_team") ? <Link href="/automations/enquiries" className="font-medium underline underline-offset-4">{t("Switch on the enquiry page")}</Link> : t("Ask a manager to switch on the enquiry page.")}</p>}
        </Card>
        <Card>
          <h3 className="text-lg font-semibold tracking-tight">{t("Ask these next")}</h3>
          {happy.length ? <ul className="mt-3 divide-y divide-neutral-200">{happy.slice(0, 8).map((h) => <li key={h.leadId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><Link href={`/leads/${h.leadId}`} className="font-medium"><bdi>{h.name}</bdi></Link><span className="block text-neutral-600">{t("{n} stars", { n: h.stars })}{comma}{h.friends === 1 ? t("sent one friend") : h.friends ? t("sent {n} friends", { n: h.friends }) : t("sent nobody yet")}</span></span>{plan.page && <CopyLink path={`/enquire/${plan.page}?from=${h.token}`} label={t("Copy their link")} quiet />}</li>)}</ul> : <p className="mt-2 text-sm text-neutral-600">{t("Clients who give four or five stars after the handover appear here, each with a link for their friends.")}</p>}
        </Card>
      </div>
      {runs && (owed.length > 0 || can(ctx.role, "manage_team")) && <p className="text-sm text-neutral-600">{open.length ? t("{money} in rewards to pay.", { money: money(open.reduce((s, x) => s + x.r.amountFils, 0)) }) : t("No rewards to pay.")} {can(ctx.role, "manage_money") && <Link href="/accounts/rewards" className="font-medium underline underline-offset-4">{t("See rewards")}</Link>} {can(ctx.role, "manage_team") && <Link href="/partners" className="font-medium underline underline-offset-4">{t("Partners who sign in themselves")}</Link>}</p>}
    </div>
    </Choices>
  );
}

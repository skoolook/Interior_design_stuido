import type { Metadata } from "next";
import Link from "next/link";
import { addHours, changePlan, moveBuild, removeHours, setRate, takeFor } from "@/app/actions/workshop";
import { db } from "@/db";
import { moneyShort, qtyText, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { shelves } from "@/lib/stock-service";
import { tongue } from "@/lib/tongue";
import { BUILD_LABEL, inHours, isOpen, paceOf, planFils, spentFils, type BuildStage } from "@/lib/workshop";
import { makers, workers, workshop, type BuildRow } from "@/lib/workshop-service";
import { ActionForm, type SubmitButton } from "@/components/action-form";
import { longer } from "@/components/long";
import { Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Section, Stat, linkClass } from "../parts";

export const metadata: Metadata = { title: "Workshop" };

const GROUPS: { stage: BuildStage; none: string }[] = [
  { stage: "making", none: "Nothing is on the bench." },
  { stage: "to_make", none: "Nothing waits to be started." },
  { stage: "made", none: "Nothing waits for a truck." },
];

export default async function WorkshopPage({ searchParams }: PageProps<"/procurement/workshop">) {
  const { ctx, studioId, costs, manage, approve } = await procurementContext();
  const speaks = await tongue(), { t, day, qty, list, around } = speaks, D = today(), me = ctx.user.id;
  const works = manage || can(ctx.role, "receive_goods");
  const [w, people, names, shelf] = await Promise.all([workshop(studioId), manage ? makers(studioId) : [], works ? workers(studioId) : [], manage ? shelves(db, studioId) : []]);
  const stocked = shelf.filter((p) => p.onHand > 0).sort((a, b) => a.name.localeCompare(b.name));
  const open = w.rows.filter((r) => isOpen(r.stage)), late = open.filter((r) => paceOf(r, D) === "late"), left = open.reduce((n, r) => n + Math.max(0, r.plannedMinutes - r.minutes), 0);
  const cut = longer(await searchParams, t), text = (r: BuildRow) => [r.name, r.job, r.who, r.room].join(" ");
  const hoursText = (m: number) => t("{n} h", { n: qty(inHours(m)) });

  const card = (r: BuildRow) => {
    const pace = paceOf(r, D), plan = planFils(r), spent = spentFils(r), pct = Math.min(100, Math.round((r.minutes / r.plannedMinutes) * 100)), over = r.minutes > r.plannedMinutes;
    const next: SubmitButton[] = r.stage === "to_make" ? [{ label: "Start it", intent: "making" }] : r.stage === "making" ? [{ label: "It is made, and I checked it", intent: "made" }] : r.stage === "made" ? [{ label: "It is on site", intent: "out" }] : [];
    return (
      <li key={r.id} id={r.id} className="scroll-mt-24 rounded-3xl border border-black/5 bg-white p-5 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold">{manage ? <Link className={linkClass} href={`/procurement/items/${r.itemId}`}><bdi>{r.name}</bdi></Link> : <bdi>{r.name}</bdi>}</h3>
            <p className="text-sm text-neutral-600"><Link className={linkClass} href={`/procurement/projects/${r.leadId}`}><bdi>{r.job}</bdi></Link>{r.room && <>{t(", ")}<bdi>{r.room}</bdi></>}</p>
          </div>
          {pace === "late" ? <Tag tone="red">{t("Late")}</Tag> : pace === "tight" ? <Tag tone="amber">{t("Tight")}</Tag> : null}
        </div>
        <p className="mt-2 text-sm">{list([qty(r.quantity, r.unit), r.spec])}</p>
        <p className="mt-1 text-sm text-neutral-600">{r.stage === "made" && r.madeAt ? t("Ready since {day}", { day: day(today(r.madeAt)) }) : t("Ready by {day}", { day: day(r.dueOn) })}{r.requiredOn && <>{t(", ")}{t("needed on {day}", { day: day(r.requiredOn) })}</>}{r.who && <>{t(", ")}<bdi>{r.who}</bdi></>}</p>
        {r.note && <p className="mt-2 text-sm text-amber-800"><bdi>{r.note}</bdi></p>}

        <div className="mt-4">
          <div className="flex justify-between gap-3 text-sm"><span>{t("{n} of {m} hours", { n: qty(inHours(r.minutes)), m: qty(inHours(r.plannedMinutes)) })}</span>{over && <span className="font-medium text-amber-800">{t("{n} h more than planned", { n: qty(inHours(r.minutes - r.plannedMinutes)) })}</span>}</div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200" aria-hidden><div className={cx("h-full rounded-full", over ? "bg-amber-500" : "bg-neutral-900")} style={{ width: `${pct}%` }} /></div>
        </div>
        {costs && (
          <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-neutral-600">{t("Spent")}</dt><dd className="font-semibold tabular-nums">{moneyShort(spent)}</dd></div>
            <div><dt className="text-neutral-600">{t("Planned")}</dt><dd className="font-semibold tabular-nums">{moneyShort(plan)}</dd></div>
            <div><dt className="text-neutral-600">{t("Budget")}</dt><dd className={cx("font-semibold tabular-nums", r.budgetFils != null && Math.max(spent, plan) > r.budgetFils && "text-amber-800")}>{r.budgetFils == null ? "—" : moneyShort(r.budgetFils)}</dd></div>
          </dl>
        )}

        {works && next.length > 0 && <ActionForm key={r.stage} action={moveBuild} hidden={{ id: r.id }} className="mt-4" buttons={next}>{null}</ActionForm>}
        {works && (r.stage !== "out") && (
          <details className="mt-3 text-sm" open={r.stage === "making" && r.minutes === 0}>
            <summary className="font-medium">{t("Write down hours")}</summary>
            <ActionForm action={addHours} hidden={{ id: r.id }} className="mt-3 space-y-3" buttons={[{ label: "Add the hours", variant: "secondary" }]} resetOnOk>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("Who")}><Input name="who" required maxLength={80} list="workers" autoComplete="off" /></Field>
                <Field label={t("Day")}><Input name="day" type="date" required max={D} defaultValue={D} /></Field>
                <Field label={t("Hours")}><Input name="hours" required inputMode="decimal" placeholder="8" /></Field>
              </div>
            </ActionForm>
          </details>
        )}
        {(r.hours.length > 0 || r.taken.length > 0) && (
          <details className="mt-3 text-sm">
            <summary className="font-medium">{t("What went into it")}</summary>
            <ul className="mt-2 divide-y divide-neutral-200">
              {r.taken.map((x) => <li key={x.name} className="flex justify-between gap-3 py-2"><bdi>{x.name}</bdi><span className="shrink-0 text-neutral-600">{qtyText(x.n, x.unit)}{costs && <>{t(", ")}{moneyShort(x.fils)}</>}</span></li>)}
              {r.hours.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><bdi>{h.who}</bdi>{t(", ")}{day(h.day)}{t(", ")}{hoursText(h.minutes)}</span>
                  {(approve || (h.byId === me && isOpen(r.stage))) && <ActionForm action={removeHours} hidden={{ id: h.id }} buttons={[{ label: "Take off", variant: "ghost" }]}>{null}</ActionForm>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {manage && isOpen(r.stage) && stocked.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="font-medium">{t("Take materials from the store")}</summary>
            <ActionForm action={takeFor} hidden={{ id: r.id }} className="mt-3 space-y-3" buttons={[{ label: "Take it", variant: "secondary" }]} resetOnOk>
              <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                <Field label={t("Product code")} hint={t("Type a name to find it")}><Input name="code" required maxLength={80} list="shelf" autoComplete="off" /></Field>
                <Field label={t("Quantity")}><Input name="quantity" required inputMode="decimal" /></Field>
              </div>
            </ActionForm>
          </details>
        )}
        {manage && isOpen(r.stage) && (
          <details className="mt-3 text-sm">
            <summary className="font-medium">{t("Change the plan")}</summary>
            <ActionForm action={changePlan} hidden={{ id: r.id }} className="mt-3 space-y-3" buttons={[{ label: "Save", variant: "secondary" }]}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("Hours")}><Input name="hours" required inputMode="decimal" defaultValue={inHours(r.plannedMinutes)} /></Field>
                <Field label={t("Materials from the store (AED)")}><Input name="materials" inputMode="decimal" defaultValue={r.plannedMaterialsFils / 100 || ""} /></Field>
                <Field label={t("Ready by")}><Input name="dueOn" type="date" required defaultValue={r.dueOn} /></Field>
                <Field label={t("Who looks after it")}><Select name="assigneeId" defaultValue={r.assigneeId ?? ""}><option value="">{t("Nobody yet")}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
              </div>
            </ActionForm>
            <ActionForm action={moveBuild} hidden={{ id: r.id, to: "stopped" }} className="mt-3" buttons={[{ label: "Stop making it", variant: "danger", confirm: t("Stop making it? It goes back on the list to buy. Hours already worked stay on the job.") }]}>{null}</ActionForm>
          </details>
        )}
        {works && r.stage === "made" && (
          <details className="mt-3 text-sm">
            <summary className="font-medium">{t("Something isn't right")}</summary>
            <ActionForm action={moveBuild} hidden={{ id: r.id, to: "making" }} className="mt-3 space-y-3" buttons={[{ label: "Back to the bench", variant: "secondary" }]}>
              <Field label={t("What has to be put right")}><Input name="note" required maxLength={500} /></Field>
            </ActionForm>
          </details>
        )}
        {works && r.stage === "out" && <ActionForm action={moveBuild} hidden={{ id: r.id, to: "made" }} className="mt-3" buttons={[{ label: "It isn't on site yet", variant: "ghost" }]}>{null}</ActionForm>}
      </li>
    );
  };

  const out = cut("out", w.rows.filter((r) => r.stage === "out").reverse(), { step: 10, id: (r) => r.id, text });
  const hour = costs && (
        <Section title={t("What an hour costs")} aside={w.rate ? <span className="text-sm font-medium tabular-nums">{moneyShort(w.rate)}</span> : <Tag tone="amber">{t("Not set")}</Tag>}>
          <div className="p-5 text-sm">
            <p className="max-w-2xl text-neutral-600">{t("Wages, machines, rent and power of the workshop, divided by the hours worked in a month. It is one figure for everyone, so nobody's salary shows.")}</p>
            {approve && <ActionForm action={setRate} className="mt-4 max-w-xs" buttons={[{ label: "Save", variant: "secondary" }]}><Field label={t("An hour in the workshop (AED)")}><Input name="rate" required inputMode="decimal" defaultValue={w.rate ? w.rate / 100 : ""} /></Field></ActionForm>}
          </div>
        </Section>
      );
  return (
    <div {...around}>
      <PageHeader title={t("Workshop")} description={t("What you make yourselves. Hours and materials count in each job's cost, and nothing made here is bought as well.")} />
      <datalist id="workers">{names.map((n) => <option key={n} value={n} />)}</datalist>
      {open.length > 0 && <datalist id="shelf">{stocked.map((p) => <option key={p.id} value={p.code}>{`${p.name}, ${qtyText(p.onHand, p.unit)}`}</option>)}</datalist>}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("To make")} value={qty(open.length)} />
        <Stat label={t("Late")} value={qty(late.length)} alert={late.length > 0} />
        <Stat label={t("Work left")} value={hoursText(left)} />
        <Stat label={t("Worked in 7 days")} value={hoursText(w.weekMinutes)} />
      </div>
      {!w.rate && hour}
      {w.rows.length === 0 && <Section title={t("Start here")}><p className="p-5 text-sm">{t("Open a job's list, tick what you make yourselves and choose “Make it ourselves”.")} <Link className={linkClass} href="/procurement">{t("Jobs")}</Link></p></Section>}
      {w.rows.length > 0 && GROUPS.map(({ stage, none }) => {
        const c = cut(stage, w.rows.filter((r) => r.stage === stage), { step: 20, id: (r) => r.id, text, box: "my-4" });
        return (
          <section key={stage} className="mb-8">
            <h2 className="mb-3 text-xl font-semibold tracking-tight">{t(BUILD_LABEL[stage])}</h2>
            {c.find}
            {c.rows.length ? <ul className="grid items-start gap-4 lg:grid-cols-2">{c.rows.map(card)}</ul> : !c.none && <p className="text-sm text-neutral-600">{t(none)}</p>}
            {c.more}
          </section>
        );
      })}
      {out.rows.length > 0 && <details className="mb-8" open={out.on}><summary className="text-xl font-semibold tracking-tight">{t("On site, last 30 days")}</summary>{out.find}<ul className="mt-3 grid items-start gap-4 lg:grid-cols-2">{out.rows.map(card)}</ul>{out.more}</details>}
      {w.rate && hour}
    </div>
  );
}

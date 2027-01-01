import type { Metadata } from "next";
import Link from "next/link";
import { addHaul, removeHaul, settleTrip } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { TRUCKS, clock, fullness, sketch } from "@/lib/logistics";
import { movesPage, visitsAhead, type TripView } from "@/lib/move-service";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import type { Tongue } from "@/lib/say";
import { clock24, readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { longer } from "@/components/long";
import { Choices, Pick } from "@/components/pick";
import { ShareLink } from "@/components/share-link";
import { TruckScene, WayMap } from "@/components/truck-scene";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, linkClass } from "../procurement/parts";
import { ItemsField, WhoFields } from "./fields";
import { RouteCard } from "./route-card";

export const metadata: Metadata = { title: "Trips" };

export default async function TripsPage({ searchParams }: PageProps<"/logistics">) {
  const ctx = await requirePermission("view_procurement");
  const speaks = await tongue(), { t, day, longDay, around } = speaks;
  const m = await movesPage(actorOf(ctx));
  const manage = can(ctx.role, "manage_procurement");
  const routes = can(ctx.role, "view_all_leads") ? await visitsAhead(ctx, true) : [];
  const cut = longer(await searchParams, t);
  const trips = cut("trips", m.trips, { step: 12, id: (x) => x.trip.id, box: "", text: (x) => [x.driver.name, x.driver.plate, ...x.stops.flatMap((s) => [s.name, ...[...s.pick, ...s.drop].map((h) => h.title)])].join(" ") });
  const waits = cut("waiting", m.waiting, { text: (h) => `${h.title} ${h.fromName} ${h.toName}` }), coming = cut("coming", m.coming, { text: (o) => `${o.number} ${o.supplier} ${o.job} ${o.items}` }), visits = cut("visits", routes, { step: 12 });
  const days = [...Map.groupBy(trips.rows, (t) => t.trip.day)];
  const and = speaks.lang === "ar" ? "، " : ", ";
  return (
    <Choices lists={{ trucks: m.fleet.map((f) => [f.id, `${f.plate}${and}${t(TRUCKS[f.kind].label)}`]), jobs: m.jobs.map((j) => [j.id, j.title]) }}>
    <div {...around}>
      <PageHeader title={t("Trips")} description={t("Which truck goes where, with which orders. Planned again whenever a date changes.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 *:min-w-0 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Trips ahead")} value={String(m.trips.length)} hint={t("Stops: {n}", { n: m.trips.reduce((n, x) => n + x.stops.length, 0) })} />
        <Stat label={t("Need a hired truck")} value={String(m.trips.filter((t) => !t.driver.plate).length)} />
        <Stat label={t("Driving, 30 days")} value={t("{n} km", { n: m.month.km })} hint={t("Trips: {n}", { n: m.month.trips })} />
        <Stat label={t("Saved by sharing")} value={t("{n} km", { n: m.month.saved })} hint={t("Against one trip for each order")} />
      </div>

      {!m.trips.length && <Card className="mb-6"><Empty>{t("No trips yet. When you collect from a supplier yourselves, their orders are planned here.")}</Empty></Card>}
      {trips.find && <div className="mb-6">{trips.find}</div>}
      {days.map(([on, list]) => (
        <section key={on} className="mb-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">{longDay(on)}</h2>
          <div className="space-y-4">{list.map((x) => <TripCard key={x.trip.id} t={x} speaks={speaks} manage={manage} studio={ctx.studio.name} />)}</div>
        </section>
      ))}
      {trips.more && <div className="mb-8">{trips.more}</div>}

      {m.waiting.length > 0 && (
        <Section title={t("Not on a truck yet")}>
          {waits.find}
          <ul className="divide-y divide-neutral-100 text-sm">
            {waits.rows.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="min-w-0"><span className="block font-medium" dir="auto">{readable(speaks, h.title)}</span><span className="block text-neutral-600">{t("{a} to {b}. Ready {day}", { a: t(h.fromName), b: t(h.toName), day: day(h.readyOn) })}</span></span>
                {!h.known ? <Tag tone="amber">{t("Address without an area")}</Tag> : <Tag>{t("Planned two weeks ahead")}</Tag>}
              </li>
            ))}
          </ul>
          {waits.more}
        </Section>
      )}
      {m.coming.length > 0 && (
        <Section title={t("Suppliers bring these")}>
          {coming.find}
          <ul className="divide-y divide-neutral-100 text-sm">
            {coming.rows.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <span className="min-w-0 flex-1 basis-56"><Link href={`/procurement/orders/${o.id}`} className={linkClass}>{o.number}</Link> <bdi className="font-medium">{o.supplier}</bdi><span className="block text-neutral-600" dir="auto">{o.items}</span></span>
                <span className="shrink-0 text-end">{day(o.day)}<span className="block text-neutral-600" dir="auto">{o.job}</span></span>
              </li>
            ))}
          </ul>
          {coming.more}
        </Section>
      )}
      {routes.length > 0 && <Section title={t("Site visits of the sales team")}><div className="grid gap-4 p-5 *:min-w-0 lg:grid-cols-2">{visits.rows.map((r) => <RouteCard key={`${r.who}${r.day}`} r={r} who speaks={speaks} />)}</div>{visits.more}</Section>}

      {manage && (
        <Section title={t("Something else to move")}>
          <div className="p-5">
            {m.jobs.length ? (
              <ActionForm action={addHaul} buttons={[{ label: "Plan it" }]} resetOnOk>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("What is this?")}><Input name="title" required maxLength={200} placeholder={t("Leftover tiles back to the store")} /></Field>
                  <Field label={t("Job")}><Pick name="leadId" from="jobs" defaultValue={m.jobs[0].id} /></Field>
                  <Field label={t("From")} hint={t("With the area, such as Al Quoz. Leave it empty when it comes from the site.")}><Input name="from" maxLength={200} /></Field>
                  <Field label={t("To")} hint={t("Leave it empty when it goes to the site.")}><Input name="to" maxLength={200} /></Field>
                  <Field label={t("Ready on")}><Input name="readyOn" type="date" required defaultValue={today()} /></Field>
                  <Field label={t("Needed there by")}><Input name="byOn" type="date" /></Field>
                  <Field label={t("Which way?")}><Select name="way"><option value="to">{t("To the job's site")}</option><option value="from">{t("Away from the site")}</option><option value="none">{t("Neither end is the site")}</option></Select></Field>
                </div>
                <ItemsField t={t} />
              </ActionForm>
            ) : <p className="text-sm text-neutral-600">{t("You need a won job first.")}</p>}
          </div>
        </Section>
      )}
    </div>
    </Choices>
  );
}

function TripCard({ t: view, speaks, manage, studio }: { t: TripView; speaks: Tongue; manage: boolean; studio: string }) {
  const { t, day, lang } = speaks, { trip } = view;
  const full = fullness(view.load, trip.kind);
  const hire = !view.driver.plate;
  const at = sketch([view.start, ...view.stops.map((s) => s.area)]);
  return (
    <article id={trip.id} className="scroll-mt-6 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="grid gap-6 p-6 *:min-w-0 sm:p-8 lg:grid-cols-[15rem_1fr_11rem]">
        <div>
          <TruckScene label={t("{n}% full", { n: full })} kind={trip.kind} full={full} className="w-full max-w-60" />
          <p className="mt-3 text-lg font-semibold tracking-tight">{t(TRUCKS[trip.kind].label)}{view.loads > 1 && ` ${t("({n} times)", { n: view.loads })}`}</p>
          <p className="text-sm text-neutral-600">{view.driver.plate ? <bdi>{[view.driver.name, view.driver.plate].filter(Boolean).join(", ")}</bdi> : t("To be hired")}</p>
          <p className="mt-2 flex flex-wrap gap-1.5">{hire && <Tag tone="amber">{t("Hire a truck")}</Tag>}{trip.fixed && <Tag>{t("Set by you")}</Tag>}{view.stops.some((s) => s.drop.some((h) => h.byOn && h.byOn < trip.day)) && <Tag tone="red">{t("Later than needed")}</Tag>}{trip.day < today() && <Tag tone="red">{t("Not finished")}</Tag>}</p>
          <dl className="mt-4 space-y-1 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&_dt]:text-neutral-600">
            <div><dt>{t("Weight, about")}</dt><dd>{t("{n} kg", { n: view.load.kg.toLocaleString("en-US") })}</dd></div>
            <div><dt>{t("Space, about")}</dt><dd>{t("{n} m³", { n: view.load.m3 })}</dd></div>
            <div><dt>{t("Driving, about")}</dt><dd>{t("{n} km", { n: trip.km })}</dd></div>
            {trip.savedKm > 0 && <div><dt>{t("Saved by sharing")}</dt><dd>{t("{n} km", { n: trip.savedKm })}</dd></div>}
          </dl>
          {!view.load.sure && <p className="mt-2 text-xs text-neutral-600">{t("Part of the weight is a guess. Check it with the supplier.")}</p>}
        </div>
        <ol className="relative">
          {view.stops.map((s, i) => {
            const done = [...s.pick.map((h) => h.pickedAt), ...s.drop.map((h) => h.droppedAt)].every(Boolean);
            return (
              <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0">
                {i < view.stops.length - 1 && <span aria-hidden className="absolute start-[15px] top-8 h-full border-s-2 border-dashed border-neutral-300" />}
                <span className={`relative grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold text-[#fff] ${done ? "bg-neutral-500" : "bg-[var(--cash-in)]"}`}>{done ? "✓" : i + 1}</span>
                <div className="min-w-0 text-sm">
                  <p className="font-medium"><bdi>{t(s.name)}</bdi> <span className="font-normal tabular-nums text-neutral-600">{lang === "ar" ? clock24(clock(s.arrive)) : clock(s.arrive)}</span></p>
                  <p className="text-neutral-600"><bdi>{s.address ?? s.area}</bdi></p>
                  {s.vague && <p className="text-amber-800">{t("Only the city is known. Add the area for better times.")}</p>}
                  {s.pick.map((h) => <Goods key={h.id} way="Load" h={h} speaks={speaks} />)}
                  {s.drop.map((h) => <Goods key={h.id} way="Unload" h={h} speaks={speaks} />)}
                </div>
              </li>
            );
          })}
        </ol>
        <WayMap label={t("The way: {what}", { what: [view.start, ...view.stops.map((s) => t(s.name))].join(", ") })} className="hidden w-full rounded-3xl bg-neutral-50 lg:block" points={at.map((p, i) => ({ at: p, label: i ? t(view.stops[i - 1].name) : t("Start: {what}", { what: view.start }) }))} />
      </div>
      {manage && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 px-6 py-4 sm:px-8">
          <ShareLink speak path={`/trip/${trip.token}`} subject={t("Route for {day}", { day: day(trip.day) })} message={t("{hello}, here is the route for {day} from {studio}, stops: {n}", { hello: view.driver.name ? t("Hello {who}", { who: view.driver.name }) : t("Hello"), day: day(trip.day), studio, n: view.stops.length }).replace(/[\u2068\u2069]/g, "")} phone={view.driver.phone} email={null} />
          <details className="w-full text-sm">
            <summary className="font-medium">{hire ? t("Enter the hired truck") : t("Change the day or the truck")}</summary>
            <ActionForm action={settleTrip} hidden={{ id: trip.id }} buttons={[{ label: "Save", intent: "save" }, ...(trip.fixed ? [{ label: "Let Fitwise plan it", intent: "auto", variant: "secondary" as const }] : [])]} className="mt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Day")}><Input name="day" type="date" required defaultValue={trip.day} /></Field>
                <Field label={t("Truck")}><Pick name="truckId" from="trucks" none={t("Hired, details below")} defaultValue={trip.truckId ?? ""} /></Field>
              </div>
              <WhoFields w={trip} t={t} />
            </ActionForm>
          </details>
        </div>
      )}
    </article>
  );
}
function Goods({ way, h, speaks }: { way: "Load" | "Unload"; speaks: Tongue; h: TripView["stops"][number]["pick"][number] }) {
  const { t, qty, lang } = speaks;
  return (
    <div className="mt-2 rounded-2xl bg-neutral-50 px-4 py-2.5">
      <p><span className="font-medium">{t(way)}:</span> {h.poId ? <Link className={linkClass} href={`/procurement/orders/${h.poId}`}><bdi>{h.title}</bdi></Link> : <bdi>{readable(speaks, h.title)}</bdi>}</p>
      <p className="text-neutral-600">{h.items.map((i, n) => <span key={n}>{n > 0 && (lang === "ar" ? "، " : ", ")}{qty(i.quantity, i.unit)} <bdi>{i.name}</bdi></span>)}</p>
      {h.what === "own" && !h.pickedAt && way === "Load" && <ActionForm action={removeHaul} hidden={{ id: h.id }} buttons={[{ label: "Remove", variant: "ghost", confirm: t("Remove {what}?", { what: h.title }) }]} className="mt-1" />}
    </div>
  );
}

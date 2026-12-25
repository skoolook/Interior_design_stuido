import type { Metadata } from "next";
import Link from "next/link";
import { addHaul, removeHaul, settleTrip } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { TRUCKS, clock, fullness, sketch } from "@/lib/logistics";
import { movesPage, visitsAhead, type TripView } from "@/lib/move-service";
import { dayText, plural, qtyText, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { ShareLink } from "@/components/share-link";
import { TruckScene, WayMap } from "@/components/truck-scene";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, linkClass } from "../procurement/parts";
import { ItemsField, WhoFields } from "./fields";
import { RouteCard } from "./route-card";

export const metadata: Metadata = { title: "Trips" };
const longDay = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function TripsPage() {
  const ctx = await requirePermission("view_procurement");
  const m = await movesPage(actorOf(ctx));
  const manage = can(ctx.role, "manage_procurement");
  const routes = can(ctx.role, "view_all_leads") ? await visitsAhead(ctx, true) : [];
  const days = [...Map.groupBy(m.trips, (t) => t.trip.day)];
  return (
    <>
      <PageHeader title="Trips" description="Which truck goes where, with which orders. Planned again whenever a date changes." />
      <div className="mb-6 grid grid-cols-2 gap-3 *:min-w-0 sm:gap-4 lg:grid-cols-4">
        <Stat label="Trips ahead" value={String(m.trips.length)} hint={plural(m.trips.reduce((n, t) => n + t.stops.length, 0), "stop")} />
        <Stat label="Need a hired truck" value={String(m.trips.filter((t) => !t.driver.plate).length)} />
        <Stat label="Driving, 30 days" value={`${m.month.km} km`} hint={plural(m.month.trips, "trip")} />
        <Stat label="Saved by sharing" value={`${m.month.saved} km`} hint="Against one trip for each order" />
      </div>

      {!m.trips.length && <Card className="mb-6"><Empty>No trips yet. Set a supplier to &quot;We collect&quot;, and their orders are planned here by themselves.</Empty></Card>}
      {days.map(([day, list]) => (
        <section key={day} className="mb-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">{longDay(day)}</h2>
          <div className="space-y-4">{list.map((t) => <TripCard key={t.trip.id} t={t} manage={manage} fleet={m.fleet} studio={ctx.studio.name} />)}</div>
        </section>
      ))}

      {m.waiting.length > 0 && (
        <Section title="Not on a truck yet">
          <ul className="divide-y divide-neutral-100 text-sm">
            {m.waiting.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="min-w-0"><span className="block font-medium">{h.title}</span><span className="block text-neutral-600">{h.fromName} to {h.toName}. Ready {dayText(h.readyOn)}</span></span>
                {!h.known ? <Tag tone="amber">Address without an area</Tag> : <Tag>Planned two weeks ahead</Tag>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {m.coming.length > 0 && (
        <Section title="Suppliers bring these">
          <ul className="divide-y divide-neutral-100 text-sm">
            {m.coming.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <span className="min-w-0 flex-1 basis-56"><Link href={`/procurement/orders/${o.id}`} className={linkClass}>{o.number}</Link> <span className="font-medium">{o.supplier}</span><span className="block text-neutral-600">{o.items}</span></span>
                <span className="shrink-0 text-right">{dayText(o.day)}<span className="block text-neutral-600">{o.job}</span></span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {routes.length > 0 && <Section title="Site visits of the sales team"><div className="grid gap-4 p-5 *:min-w-0 lg:grid-cols-2">{routes.map((r) => <RouteCard key={`${r.who}${r.day}`} r={r} who />)}</div></Section>}

      {manage && (
        <Section title="Something else to move">
          <div className="p-5">
            {m.jobs.length ? (
              <ActionForm action={addHaul} buttons={[{ label: "Plan it" }]} resetOnOk>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="What is this?"><Input name="title" required maxLength={200} placeholder="Leftover tiles back to the store" /></Field>
                  <Field label="Job"><Select name="leadId">{m.jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
                  <Field label="From" hint="With the area, such as Al Quoz. Leave it empty when it comes from the site."><Input name="from" maxLength={200} /></Field>
                  <Field label="To" hint="Leave it empty when it goes to the site."><Input name="to" maxLength={200} /></Field>
                  <Field label="Ready on"><Input name="readyOn" type="date" required defaultValue={today()} /></Field>
                  <Field label="Needed there by"><Input name="byOn" type="date" /></Field>
                  <Field label="Which way?"><Select name="way"><option value="to">To the job&apos;s site</option><option value="from">Away from the site</option><option value="none">Neither end is the site</option></Select></Field>
                </div>
                <ItemsField />
              </ActionForm>
            ) : <p className="text-sm text-neutral-600">You need a won job first.</p>}
          </div>
        </Section>
      )}
    </>
  );
}

function TripCard({ t, manage, fleet, studio }: { t: TripView; manage: boolean; fleet: { id: string; plate: string; kind: keyof typeof TRUCKS; driverName: string | null }[]; studio: string }) {
  const { trip } = t;
  const full = fullness(t.load, trip.kind);
  const hire = !t.driver.plate;
  const at = sketch([t.start, ...t.stops.map((s) => s.area)]);
  return (
    <article id={trip.id} className="scroll-mt-6 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="grid gap-6 p-6 *:min-w-0 sm:p-8 lg:grid-cols-[15rem_1fr_11rem]">
        <div>
          <TruckScene kind={trip.kind} full={full} className="w-full max-w-60" />
          <p className="mt-3 text-lg font-semibold tracking-tight">{TRUCKS[trip.kind].label}{t.loads > 1 && `, ${t.loads} times`}</p>
          <p className="text-sm text-neutral-600">{t.driver.plate ? [t.driver.name, t.driver.plate].filter(Boolean).join(", ") : "To be hired"}</p>
          <p className="mt-2 flex flex-wrap gap-1.5">{hire && <Tag tone="amber">Hire a truck</Tag>}{trip.fixed && <Tag>Set by you</Tag>}{t.stops.some((s) => s.drop.some((h) => h.byOn && h.byOn < trip.day)) && <Tag tone="red">Later than needed</Tag>}{trip.day < today() && <Tag tone="red">Not finished</Tag>}</p>
          <dl className="mt-4 space-y-1 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&_dt]:text-neutral-600">
            <div><dt>Weight, about</dt><dd>{t.load.kg.toLocaleString("en-US")} kg</dd></div>
            <div><dt>Space, about</dt><dd>{t.load.m3} m³</dd></div>
            <div><dt>Driving, about</dt><dd>{trip.km} km</dd></div>
            {trip.savedKm > 0 && <div><dt>Saved by sharing</dt><dd>{trip.savedKm} km</dd></div>}
          </dl>
          {!t.load.sure && <p className="mt-2 text-xs text-neutral-600">Part of the weight is a guess. Check it with the supplier.</p>}
        </div>
        <ol className="relative">
          {t.stops.map((s, i) => {
            const done = [...s.pick.map((h) => h.pickedAt), ...s.drop.map((h) => h.droppedAt)].every(Boolean);
            return (
              <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0">
                {i < t.stops.length - 1 && <span aria-hidden className="absolute left-[15px] top-8 h-full border-l-2 border-dashed border-neutral-300" />}
                <span className={`relative grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold text-[#fff] ${done ? "bg-neutral-500" : "bg-[var(--cash-in)]"}`}>{done ? "✓" : i + 1}</span>
                <div className="min-w-0 text-sm">
                  <p className="font-medium">{s.name} <span className="font-normal tabular-nums text-neutral-600">{clock(s.arrive)}</span></p>
                  <p className="text-neutral-600">{s.address ?? s.area}</p>
                  {s.vague && <p className="text-amber-800">Only the city is known. Add the area for better times.</p>}
                  {s.pick.map((h) => <Goods key={h.id} way="Load" h={h} />)}
                  {s.drop.map((h) => <Goods key={h.id} way="Unload" h={h} />)}
                </div>
              </li>
            );
          })}
        </ol>
        <WayMap className="hidden w-full rounded-3xl bg-neutral-50 lg:block" points={at.map((p, i) => ({ at: p, label: i ? t.stops[i - 1].name : `Start, ${t.start}` }))} />
      </div>
      {manage && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 px-6 py-4 sm:px-8">
          <ShareLink path={`/trip/${trip.token}`} subject={`Route for ${dayText(trip.day)}`} message={`Hello${t.driver.name ? ` ${t.driver.name}` : ""}, here is the route for ${dayText(trip.day)} from ${studio}, ${plural(t.stops.length, "stop")}:`} phone={t.driver.phone} email={null} />
          <details className="w-full text-sm">
            <summary className="font-medium">{hire ? "Enter the hired truck" : "Change the day or the truck"}</summary>
            <ActionForm action={settleTrip} hidden={{ id: trip.id }} buttons={[{ label: "Save", intent: "save" }, ...(trip.fixed ? [{ label: "Let Fitwise plan it", intent: "auto", variant: "secondary" as const }] : [])]} className="mt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Day"><Input name="day" type="date" required defaultValue={trip.day} /></Field>
                <Field label="Truck"><Select name="truckId" defaultValue={trip.truckId ?? ""}><option value="">Hired, details below</option>{fleet.map((f) => <option key={f.id} value={f.id}>{f.plate}, {TRUCKS[f.kind].label}</option>)}</Select></Field>
              </div>
              <WhoFields w={trip} />
            </ActionForm>
          </details>
        </div>
      )}
    </article>
  );
}
function Goods({ way, h }: { way: string; h: TripView["stops"][number]["pick"][number] }) {
  return (
    <div className="mt-2 rounded-2xl bg-neutral-50 px-4 py-2.5">
      <p><span className="font-medium">{way}:</span> {h.poId ? <Link className={linkClass} href={`/procurement/orders/${h.poId}`}>{h.title}</Link> : h.title}</p>
      <p className="text-neutral-600">{h.items.map((i) => `${qtyText(i.quantity, i.unit)} ${i.name}`).join(", ")}</p>
      {h.what === "own" && !h.pickedAt && way === "Load" && <ActionForm action={removeHaul} hidden={{ id: h.id }} buttons={[{ label: "Remove", variant: "ghost", confirm: `Remove ${h.title}?` }]} className="mt-1" />}
    </div>
  );
}

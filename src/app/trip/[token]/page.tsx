import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { driverDid } from "@/app/actions/moves";
import { TRUCKS, clock } from "@/lib/logistics";
import { driverPage } from "@/lib/move-service";
import { qtyText, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";

export const metadata: Metadata = { title: "Route", robots: { index: false, follow: false } };

/** What the driver needs, on a phone, in few words. No prices and no other trips. */
export default async function DriverPage({ params }: PageProps<"/trip/[token]">) {
  const { token } = await params;
  const t = await driverPage(token);
  if (!t) notFound();
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${t.trip.day}T00:00:00Z`));
  const early = t.trip.day > today();
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <p className="text-sm text-neutral-600">{t.studio.name}</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{day}</h1>
      <p className="mt-1 text-neutral-600">{TRUCKS[t.trip.kind].label}{t.driver.plate && `, ${t.driver.plate}`}. {t.stops.length} stops, about {t.trip.km} km.</p>
      <ol className="mt-6 space-y-4">
        {t.stops.map((s, i) => {
          const load = s.pick.filter((h) => !h.pickedAt), drop = s.drop.filter((h) => !h.droppedAt);
          const done = !load.length && !drop.length;
          const wait = !load.length && drop.length > 0 && drop.some((h) => !h.pickedAt);
          const jobs = new Set([...s.pick, ...s.drop].map((h) => h.leadId));
          const gate = t.passes.filter((p) => jobs.has(p.leadId) && [...s.pick.filter((h) => h.site === "from"), ...s.drop.filter((h) => h.site === "to")].some((h) => h.leadId === p.leadId));
          return (
            <li key={s.key} className={`rounded-3xl border border-black/5 bg-white p-5 shadow-card ${done ? "text-neutral-600" : ""}`}>
              <div className="flex items-start gap-4">
                <span className={`grid size-10 shrink-0 place-items-center rounded-full font-semibold text-[#fff] ${done ? "bg-neutral-500" : "bg-[var(--cash-in)]"}`}>{done ? "✓" : i + 1}</span>
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold tracking-tight">{s.name}</h2>
                  <p>{s.address ?? s.area}</p>
                  <p className="text-sm text-neutral-600">About {clock(s.arrive)}</p>
                  {s.phone && <a className="press mt-2 inline-flex rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>Call {s.phone}</a>}
                </div>
              </div>
              {gate.map((g, n) => <p key={n} className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Gate pass:</strong> {g.status === "approved" || g.status === "used" ? (g.ref ?? "approved") : "not approved yet. Call the office before you drive."}{g.hours && ` ${g.hours}`}</p>)}
              {([["Load", s.pick], ["Unload", s.drop]] as const).map(([way, list]) => list.length > 0 && (
                <div key={way} className="mt-4"><h3 className="font-semibold">{way}</h3><ul className="mt-1 space-y-1">{list.flatMap((h) => h.items.map((x, n) => <li key={`${h.id}${n}`} className="flex justify-between gap-3"><span>{x.name}</span><span className="shrink-0 tabular-nums">{qtyText(x.quantity, x.unit)}</span></li>))}</ul></div>
              ))}
              {!done && !early && !wait && <ActionForm action={driverDid} hidden={{ token, stop: s.key }} buttons={[{ label: load.length && drop.length ? "Loaded and unloaded" : load.length ? "Everything is loaded" : "Everything is unloaded" }]} className="mt-5" />}
              {wait && !early && <p className="mt-4 text-sm text-neutral-600">Collect it first.</p>}
            </li>
          );
        })}
      </ol>
      {early && <p className="mt-6 text-center text-sm text-neutral-600">The buttons appear on the day. The route can still change, so open this page again that morning.</p>}
    </main>
  );
}

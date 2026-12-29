import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { driverDid } from "@/app/actions/moves";
import { TRUCKS, clock } from "@/lib/logistics";
import { driverPage } from "@/lib/move-service";
import { today } from "@/lib/procurement";
import { ARABIC } from "@/lib/arabic";
import { clock24 } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { LanguageButton, SayIn } from "@/components/say";
import { ActionForm } from "@/components/action-form";

export const metadata: Metadata = { title: "Route", robots: { index: false, follow: false } };

/** What the driver needs, on a phone, in few words. No prices and no other trips. */
export default async function DriverPage({ params }: PageProps<"/trip/[token]">) {
  const { token } = await params;
  const v = await driverPage(token);
  if (!v) notFound();
  const speaks = await tongue(), { t, longDay, qty, around, lang } = speaks;
  const early = v.trip.day > today();
  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} className="mx-auto max-w-lg px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-neutral-600"><bdi>{v.studio.name}</bdi></p>
        <LanguageButton arabic={lang === "ar"} className="press min-h-11 rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium" />
      </div>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{longDay(v.trip.day)}</h1>
      <p className="mt-1 text-neutral-600">{t(TRUCKS[v.trip.kind].label)}{v.driver.plate && <>{lang === "ar" ? "، " : ", "}<bdi>{v.driver.plate}</bdi></>}. {t("Stops: {n}", { n: v.stops.length })}. {t("Driving, about")} {t("{n} km", { n: v.trip.km })}.</p>
      <ol className="mt-6 space-y-4">
        {v.stops.map((s, i) => {
          const load = s.pick.filter((h) => !h.pickedAt), drop = s.drop.filter((h) => !h.droppedAt);
          const done = !load.length && !drop.length;
          const wait = !load.length && drop.length > 0 && drop.some((h) => !h.pickedAt);
          const jobs = new Set([...s.pick, ...s.drop].map((h) => h.leadId));
          const gate = v.passes.filter((p) => jobs.has(p.leadId) && [...s.pick.filter((h) => h.site === "from"), ...s.drop.filter((h) => h.site === "to")].some((h) => h.leadId === p.leadId));
          return (
            <li key={s.key} className={`rounded-3xl border border-black/5 bg-white p-5 shadow-card ${done ? "text-neutral-600" : ""}`}>
              <div className="flex items-start gap-4">
                <span className={`grid size-10 shrink-0 place-items-center rounded-full font-semibold text-[#fff] ${done ? "bg-neutral-500" : "bg-[var(--cash-in)]"}`}>{done ? "✓" : i + 1}</span>
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold tracking-tight"><bdi>{t(s.name)}</bdi></h2>
                  <p><bdi>{s.address ?? s.area}</bdi></p>
                  <p className="text-sm text-neutral-600">{t("About {time}", { time: lang === "ar" ? clock24(clock(s.arrive)) : clock(s.arrive) })}</p>
                  {s.phone && <a className="press mt-2 inline-flex rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>{t("Call {what}", { what: s.phone })}</a>}
                </div>
              </div>
              {gate.map((g, n) => <p key={n} className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>{t("Gate pass:")}</strong> {g.status === "approved" || g.status === "used" ? (g.ref ? <bdi>{g.ref}</bdi> : t("Approved")) : t("not approved yet. Call the office before you drive.")}{g.hours && <> <bdi>{g.hours}</bdi></>}</p>)}
              {([["Load", s.pick], ["Unload", s.drop]] as const).map(([way, list]) => list.length > 0 && (
                <div key={way} className="mt-4"><h3 className="font-semibold">{t(way)}</h3><ul className="mt-1 space-y-1">{list.flatMap((h) => h.items.map((x, n) => <li key={`${h.id}${n}`} className="flex justify-between gap-3"><bdi>{x.name}</bdi><span className="shrink-0 tabular-nums">{qty(x.quantity, x.unit)}</span></li>))}</ul></div>
              ))}
              {!done && !early && !wait && <ActionForm action={driverDid} hidden={{ token, stop: s.key }} buttons={[{ label: load.length && drop.length ? "Loaded and unloaded" : load.length ? "Everything is loaded" : "Everything is unloaded" }]} className="mt-5" />}
              {wait && !early && <p className="mt-4 text-sm text-neutral-600">{t("Collect it first")}</p>}
            </li>
          );
        })}
      </ol>
      {early && <p className="mt-6 text-center text-sm text-neutral-600">{t("The buttons appear on the day. The route can still change, so open this page again that morning.")}</p>}
    </main>
    </SayIn>
  );
}

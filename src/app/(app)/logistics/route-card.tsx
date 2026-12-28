import Link from "next/link";
import { sketch } from "@/lib/logistics";
import { clock24 } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import type { visitsAhead } from "@/lib/move-service";
import { today } from "@/lib/procurement";
import { timeText } from "@/lib/visits";
import { WayMap } from "@/components/truck-scene";

type Route = Awaited<ReturnType<typeof visitsAhead>>[number];
/** One person's visits of a day: when to leave, how far it is, and what doesn't fit. */
export function RouteCard({ r, who = false, speaks }: { r: Route; who?: boolean; speaks: Tongue }) {
  const { t, lang } = speaks, time = (at: Date) => (lang === "ar" ? clock24(timeText(at)) : timeText(at));
  const day = r.day === today() ? t("today") : new Intl.DateTimeFormat(lang === "ar" ? "ar-AE" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${r.day}T00:00:00Z`));
  const at = sketch([r.start, ...r.rows.map((v) => v.area)]);
  return (
    <article className="rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold tracking-tight">{who ? <><bdi>{r.who}</bdi>{lang === "ar" ? "، " : ", "}{day}</> : t("Your route {day}", { day })}</h3>
          <p className="text-sm text-neutral-600">{t(r.rows.length === 1 ? "{n} visit" : "{n} visits", { n: r.rows.length })}{r.km > 0 && t(", about {n} km", { n: r.km })}</p>
        </div>
        <WayMap className="w-20 shrink-0 rounded-2xl bg-neutral-50" points={at.map((p, i) => ({ at: p, label: i ? r.rows[i - 1].name : t("Start: {what}", { what: r.start ?? "" }) }))} />
      </div>
      <ol className="mt-4 space-y-3 text-sm">
        {r.rows.map((v, i) => {
          const x = r.info.get(v.id)!;
          return (
            <li key={v.id} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--cash-in)] text-xs font-semibold text-[#fff]">{i + 1}</span>
              <span className="min-w-0">
                <Link href={`/leads/${v.id}`} className="font-medium"><bdi>{v.name}</bdi></Link> <span className="tabular-nums text-neutral-600">{time(v.at)}</span>
                <span className="block text-neutral-600">{[x.building, x.community].some(Boolean) ? <bdi>{[x.building, x.community].filter(Boolean).join(", ")}</bdi> : t("No address yet")}{v.km > 0 && t(". Leave by {time}, about {n} minutes", { time: time(v.leaveBy), n: v.min })}</span>
                {v.short > 0 && <span className="block text-red-700">{t("About {n} minutes too tight after the visit before. Move one of them.", { n: v.short })}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

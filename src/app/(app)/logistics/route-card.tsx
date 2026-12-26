import Link from "next/link";
import { sketch } from "@/lib/logistics";
import type { visitsAhead } from "@/lib/move-service";
import { today } from "@/lib/procurement";
import { timeText } from "@/lib/visits";
import { WayMap } from "@/components/truck-scene";

type Route = Awaited<ReturnType<typeof visitsAhead>>[number];
/** One person's visits of a day: when to leave, how far it is, and what doesn't fit. */
export function RouteCard({ r, who = false }: { r: Route; who?: boolean }) {
  const day = r.day === today() ? "today" : new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${r.day}T00:00:00Z`));
  const at = sketch([r.start, ...r.rows.map((v) => v.area)]);
  return (
    <article className="rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold tracking-tight">{who ? `${r.who}, ${day}` : `Your route ${day}`}</h3>
          <p className="text-sm text-neutral-600">{r.rows.length} {r.rows.length === 1 ? "visit" : "visits"}{r.km > 0 && `, about ${r.km} km`}</p>
        </div>
        <WayMap className="w-20 shrink-0 rounded-2xl bg-neutral-50" points={at.map((p, i) => ({ at: p, label: i ? r.rows[i - 1].name : `Start, ${r.start}` }))} />
      </div>
      <ol className="mt-4 space-y-3 text-sm">
        {r.rows.map((v, i) => {
          const x = r.info.get(v.id)!;
          return (
            <li key={v.id} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--cash-in)] text-xs font-semibold text-[#fff]">{i + 1}</span>
              <span className="min-w-0">
                <Link href={`/leads/${v.id}`} className="font-medium">{v.name}</Link> <span className="tabular-nums text-neutral-600">{timeText(v.at)}</span>
                <span className="block text-neutral-600">{[x.building, x.community].filter(Boolean).join(", ") || "No address yet"}{v.km > 0 && `. Leave by ${timeText(v.leaveBy)}, about ${v.min} minutes`}</span>
                {v.short > 0 && <span className="block text-red-700">About {v.short} minutes too tight after the visit before. Move one of them.</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

import Link from "next/link";
import { createRoom } from "@/app/actions/rooms";
import { LEVEL_LABEL } from "@/lib/levels";
import { moneyShort } from "@/lib/procurement";
import { planArea } from "@/lib/planner";
import type { suggestRooms } from "@/lib/room-service";
import type { Segment } from "@/lib/segments";
import { ENGLISH, type Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Plan } from "./plan";
import { ScenePicture } from "./scene-picture";

/** Furnished layouts to choose between: picture, plan and price, one tap from the 3D room. */
export function DesignIdeas({ rooms, segment, leadId = "", budgetAed = null, title = "Layouts to show this client", sized, tongue: { t, lang } = ENGLISH }: { tongue?: Tongue; rooms: Awaited<ReturnType<typeof suggestRooms>>; segment: Segment; leadId?: string; budgetAed?: number | null; title?: string; /** The client's area in square metres, when they gave one. */ sized?: number | null }) {
  if (!rooms.length) return null;
  const note = sized ? planArea(segment, sized).note : null;
  const { w, d } = rooms[0].data.room, low = (s: string) => (lang === "ar" ? t(s) : s.toLowerCase());
  const floors = note && /^one of (\d+) floors$/.exec(note)?.[1];
  const size = { n: rooms[0].facts.sqm.toFixed(0), w: (w / 1000).toFixed(1), d: (d / 1000).toFixed(1), note: floors ? t("one of {n} floors", { n: floors }) : note ? t(note) : "" };
  return (
    <section aria-labelledby="ideas" className="mb-6">
      <h2 id="ideas" className="text-2xl font-semibold tracking-tight">{t(title)}</h2>
      <p className="mb-4 mt-1 text-neutral-600">{!sized ? t("Shown at {n} m².", size) : note ? t("Planned for {n} m², {note}, taken as {w} × {d} m.", size) : t("Planned for {n} m², taken as {w} × {d} m.", size)} {t("Change the size, rooms and partitions to match the real space.")}</p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rooms.map((r) => (
          <li key={r.key} className="flex flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
            <ScenePicture data={r.data} mats={r.mats} className="h-52 bg-neutral-100 p-2" />
            <div className="flex flex-1 flex-col p-5 text-sm">
              <h3 className="text-lg font-semibold tracking-tight">{r.label.split(", ").map((x) => t(x)).join(lang === "ar" ? "، " : ", ")}</h3>
              <p className="text-neutral-600">{t(r.hint)}</p>
              <p className="mt-2">{t(r.facts.zones.length === 1 ? "{n} seats, {m} area, {look} at {level} prices" : "{n} seats, {m} areas, {look} at {level} prices", { n: r.facts.seats, m: r.facts.zones.length, look: low(r.lookLabel), level: low(LEVEL_LABEL[r.level]) })}</p>
              <Plan data={r.data} mats={Object.fromEntries(r.mats.map((m) => [m.id, m]))} small className="my-4 h-32 text-neutral-700" />
              <p className="mb-3 mt-auto text-xl font-semibold tabular-nums">{moneyShort(r.priceFils)}{budgetAed ? <span className="block text-sm font-normal text-neutral-600">{t("{n}% of the budget, for furniture and finishes", { n: Math.round(r.priceFils / budgetAed) })}</span> : null}</p>
              <div className="flex flex-wrap items-center gap-2">
                <ActionForm action={createRoom} hidden={{ scene: "empty", brief: JSON.stringify(r.brief), leadId, name: r.label, look: r.look, level: r.level }} buttons={[{ label: "Open in 3D" }]} />
                <Link href={`/experience/plan?${new URLSearchParams({ for: segment, style: r.style, look: r.look, level: r.level, ...(leadId && { lead: leadId }) })}`} className="press rounded-full px-4 py-2.5 font-medium hover:bg-neutral-100">{t("Change the plan")}</Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

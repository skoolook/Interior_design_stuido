import Link from "next/link";
import { createRoom } from "@/app/actions/rooms";
import { LEVEL_LABEL } from "@/lib/levels";
import { moneyShort } from "@/lib/procurement";
import { planArea } from "@/lib/planner";
import type { suggestRooms } from "@/lib/room-service";
import type { Segment } from "@/lib/segments";
import { ActionForm } from "@/components/action-form";
import { Plan } from "./plan";
import { ScenePicture } from "./scene-picture";

/** Furnished layouts to choose between: picture, plan and price, one tap from the 3D room. */
export function DesignIdeas({ rooms, segment, leadId = "", budgetAed = null, title = "Layouts to show this client", sized }: { rooms: Awaited<ReturnType<typeof suggestRooms>>; segment: Segment; leadId?: string; budgetAed?: number | null; title?: string; /** The client's area in square metres, when they gave one. */ sized?: number | null }) {
  if (!rooms.length) return null;
  const note = sized ? planArea(segment, sized).note : null;
  const { w, d } = rooms[0].data.room;
  return (
    <section aria-labelledby="ideas" className="mb-6">
      <h2 id="ideas" className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mb-4 mt-1 text-neutral-600">{sized ? `Planned for ${rooms[0].facts.sqm.toFixed(0)} m²${note ? `, ${note}` : ""}, taken as ${(w / 1000).toFixed(1)} × ${(d / 1000).toFixed(1)} m.` : `Shown at ${rooms[0].facts.sqm.toFixed(0)} m².`} Change the size, rooms and partitions to match the real space.</p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rooms.map((r) => (
          <li key={r.key} className="flex flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
            <ScenePicture data={r.data} mats={r.mats} className="h-52 bg-neutral-100 p-2" />
            <div className="flex flex-1 flex-col p-5 text-sm">
              <h3 className="text-lg font-semibold tracking-tight">{r.label}</h3>
              <p className="text-neutral-600">{r.hint}</p>
              <p className="mt-2">{r.facts.seats} seats, {r.facts.zones.length} {r.facts.zones.length === 1 ? "area" : "areas"}, {r.lookLabel.toLowerCase()} at {LEVEL_LABEL[r.level].toLowerCase()} prices</p>
              <Plan data={r.data} mats={Object.fromEntries(r.mats.map((m) => [m.id, m]))} small className="my-4 h-32 text-neutral-700" />
              <p className="mb-3 mt-auto text-xl font-semibold tabular-nums">{moneyShort(r.priceFils)}{budgetAed ? <span className="block text-sm font-normal text-neutral-600">{Math.round(r.priceFils / budgetAed)}% of the budget, for furniture and finishes</span> : null}</p>
              <div className="flex flex-wrap items-center gap-2">
                <ActionForm action={createRoom} hidden={{ scene: "empty", brief: JSON.stringify(r.brief), leadId, name: r.label, look: r.look, level: r.level }} buttons={[{ label: "Open in 3D" }]} />
                <Link href={`/experience/plan?${new URLSearchParams({ for: segment, style: r.style, look: r.look, level: r.level, ...(leadId && { lead: leadId }) })}`} className="press rounded-full px-4 py-2.5 font-medium hover:bg-neutral-100">Change the plan</Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

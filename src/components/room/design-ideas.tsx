import { createRoom } from "@/app/actions/rooms";
import { LEVEL_LABEL } from "@/lib/levels";
import { moneyShort } from "@/lib/procurement";
import type { suggestRooms } from "@/lib/room-service";
import { ActionForm } from "@/components/action-form";
import { Plan } from "./plan";
import { ScenePicture } from "./scene-picture";

/** Ready rooms for a lead: picture, plan and price, one tap from the 3D room. */
export function DesignIdeas({ rooms, leadId, budgetAed }: { rooms: Awaited<ReturnType<typeof suggestRooms>>; leadId: string; budgetAed: number | null }) {
  if (!rooms.length) return null;
  const all = rooms.reduce((s, r) => s + r.priceFils, 0);
  return (
    <section aria-labelledby="ideas" className="mb-6">
      <h2 id="ideas" className="text-xl font-semibold tracking-tight">Designs to show this client</h2>
      <p className="mb-4 mt-1 text-sm text-neutral-600">Opens in 3D with a plan, elevations and a live price. Change anything together.{budgetAed ? ` All ${rooms.length} come to ${moneyShort(all)}, ${Math.round(all / budgetAed)}% of the budget.` : ""}</p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rooms.map((r) => (
          <li key={r.key} className="flex flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
            <ScenePicture data={r.data} mats={r.mats} className="h-40 bg-neutral-100" />
            <div className="flex flex-1 flex-col p-4 text-sm">
              <h3 className="text-base font-semibold">{r.label}</h3>
              <p className="text-neutral-600">{(r.data.room.w / 1000).toFixed(1)} × {(r.data.room.d / 1000).toFixed(1)} m, {r.data.items.length + r.data.units.length} pieces, {r.lookLabel.toLowerCase()} look at {LEVEL_LABEL[r.level].toLowerCase()} prices</p>
              <Plan data={r.data} mats={Object.fromEntries(r.mats.map((m) => [m.id, m]))} small className="my-4 h-24 text-neutral-700" />
              <p className="mb-3 mt-auto text-lg font-semibold tabular-nums">{moneyShort(r.priceFils)}</p>
              <ActionForm action={createRoom} hidden={{ scene: r.key, leadId, name: r.label, look: r.look, level: r.level }} buttons={[{ label: "Open in 3D", variant: "secondary" }]} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

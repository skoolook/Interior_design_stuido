import type { DesignOption } from "@/lib/design-options";
import { LOOKS } from "@/lib/levels";
import type { Mat } from "@/lib/materials";
import { moneyShort } from "@/lib/procurement";
import { ENGLISH, type Tongue } from "@/lib/say";
import { Plan } from "./room/plan";
import { SetPicture } from "./room/scene-picture";
import { Tag } from "@/app/(app)/leads/badges";

/** What stands in a room, as counted things. */
const things = (o: DesignOption) => {
  const n = new Map<string, number>();
  for (const r of o.rooms) for (const i of r.data.items) n.set(i.label, (n.get(i.label) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
};

/** One design to look at: its rooms in 3D and from above, its price, and what is in it. Never shows a cost. */
export function OptionView({ option: o, mats, chosen, staff, children, tongue: { t, lang } = ENGLISH }: { tongue?: Tongue; option: DesignOption; mats: Mat[]; chosen?: boolean; staff?: boolean; children?: React.ReactNode }) {
  const byId = Object.fromEntries(mats.map((m) => [m.id, m]));
  const rooms = o.rooms.filter((r) => r.data.items.length);
  const list = things(o);
  const total = o.have + o.order;
  return (
    <article className="overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card" data-option={o.key}>
      <div className="bg-neutral-100 p-4 sm:p-8">{rooms[0] && <SetPicture data={rooms[0].data} mats={mats} className="mx-auto max-h-96 max-w-2xl" />}</div>
      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">{t(o.name)} {chosen && <Tag tone="solid">{t("Chosen")}</Tag>}</h2>
            <p className="mt-1 text-neutral-600">{t(LOOKS[o.look].label)}: {lang === "ar" ? t(LOOKS[o.look].hint) : LOOKS[o.look].hint.toLowerCase()}</p>
          </div>
          <p className="sm:text-end"><span className="block text-3xl font-semibold tracking-tight tabular-nums">{moneyShort(o.priceFils)}</span><span className="text-sm text-neutral-600">{t("before VAT, for furniture and finishes")}</span></p>
        </div>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((r) => (
            <li key={r.name} className="rounded-2xl bg-neutral-100 p-4 text-sm">
              <Plan data={r.data} mats={byId} small className="mx-auto h-40 w-full" />
              <span className="mt-3 block font-medium"><bdi>{t(r.name)}</bdi></span>
              <span className="text-neutral-600">{t("{w} × {d} m, {n} pieces", { w: (r.data.room.w / 1_000).toFixed(1), d: (r.data.room.d / 1_000).toFixed(1), n: r.data.items.length })}</span>
            </li>
          ))}
        </ul>
        {total > 0 && <p className="mt-5 text-sm">{t(staff ? "{n} of {m} items are in stock or confirmed by the supplier. {k} must be ordered." : "{n} of {m} items are ready to deliver. The rest is made or ordered for you.", { n: o.have, m: total, k: o.order })}{o.days ? ` ${t("The longest wait we know of is {n} days.", { n: o.days })}` : ""}</p>}
        {staff && !o.within && <p className="mt-2 text-sm text-red-700">{t("Above the budget. This is the lowest price that still furnishes every room.")}</p>}
        <details className="mt-4 text-sm">
          <summary className="font-medium">{t("Everything in it")}</summary>
          <ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{list.map(([label, n]) => <li key={label} className="flex justify-between gap-4"><bdi>{t(label)}</bdi><span className="tabular-nums text-neutral-600">{n}</span></li>)}</ul>
        </details>
        {children}
      </div>
    </article>
  );
}

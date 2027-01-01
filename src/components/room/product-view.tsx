"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RoomData } from "@/lib/cabinet";
import { newItem, upliftOf, withFinish } from "@/lib/cabinet";
import { moneyShort } from "@/lib/procurement";
import { KIND_LABEL, availabilityIn, type Mat } from "@/lib/materials";
import { extrasOf, SHAPES, type Extra } from "@/lib/shapes";
import { useSay } from "@/components/say";
import { cx } from "@/components/ui";
import type { RoomEngine } from "./engine";
import { swatch } from "./swatch";

type P = { id: string; name: string; shape: string; w: number; d: number; h: number };

/** One product on its own floor: turn it, zoom in, try the finishes. */
type Chosen = { finish: Mat | null; extras: Partial<Record<Extra, Mat | null>> };
/** The form that puts this product in a room. */
const IN_ROOM = "in-room";
const PLACE: Record<Extra | "main", string> = { main: "Fabric or finish", cushion: "Cushions", second: "Accents", legs: "Legs" };
export function ProductView({ p, finishes, legs = [], fallback, priceFils }: { p: P; finishes: Mat[]; legs?: Mat[]; fallback: ReactNode; priceFils?: number }) {
  const t = useSay();
  const [chosen, setChosen] = useState<Chosen>({ finish: null, extras: {} });
  const [place, setPlace] = useState<Extra | "main">("main");
  const [q, setQ] = useState("");
  const { finish } = chosen;
  const places = finishes.length ? (["main", ...extrasOf(p.shape).filter((k) => k !== "legs" || legs.length)] as const) : [];
  const list = place === "legs" ? legs : finishes;
  const now = place === "main" ? finish : (chosen.extras[place] ?? null);
  const setFinish = (m: Mat | null) => {
    setChosen(place === "main" ? { ...chosen, finish: m } : { ...chosen, extras: { ...chosen.extras, [place]: m } });
  };
  const used = Object.fromEntries([chosen.finish, ...Object.values(chosen.extras)].flatMap((m) => (m ? [[m.id, m]] : [])));
  const up = upliftOf({ finish: finish?.id ?? null, extras: Object.fromEntries(Object.entries(chosen.extras).map(([k, m]) => [k, m?.id ?? null])) }, used);
  const found = list.filter((m) => m.name.toLowerCase().includes(q.toLowerCase()));
  const [evening, setEvening] = useState(false);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const data = useMemo<RoomData>(() => {
    const hang = SHAPES[p.shape]?.hang;
    const room = { w: Math.max(1_500, p.w * 1.7), d: Math.max(1_500, p.d * 1.9, p.w * 0.9), h: Math.max(2_000, p.h * 1.15) };
    const d: RoomData = { room, floor: null, walls: null, carcass: null, worktop: null, priceFinishes: false, sheet: { l: 2800, w: 2070, kerf: 4, trim: 10 }, units: [], items: [] };
    const middle = hang === "wall" || p.d < 200 ? p.d / 2 + 5 : room.d / 2;
    return { ...d, items: [newItem(d, p, { x: room.w / 2, z: middle, finish: chosen.finish?.id ?? null, extras: Object.fromEntries(Object.entries(chosen.extras).map(([k, m]) => [k, m?.id ?? null])) })] };
  }, [p, chosen]);
  useEffect(() => {
    let dead = false;
    void import("./engine")
      .then(({ RoomEngine }) => {
        if (dead || !canvas.current) return;
        engine.current = new RoomEngine(canvas.current, { select: () => {}, move: () => {} });
        setReady(true);
      })
      .catch(() => {});
    return () => {
      dead = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    if (ready) engine.current?.update(data, Object.fromEntries([chosen.finish, ...Object.values(chosen.extras)].flatMap((m) => (m ? [[m.id, m]] : []))), { selected: null, open: false, apart: false, evening });
  }, [ready, data, chosen, evening]);
  return (
    <div>
      <div className="relative h-72 overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60 sm:h-[30rem]">
        <canvas ref={canvas} role="img" aria-label={t("{a} in 3D. Drag to turn.", { a: finish ? `${p.name}, ${finish.name}` : p.name })} className="block h-full w-full touch-pan-y" />
        {!ready && <div className="absolute inset-0">{fallback}</div>}
        {ready && <button type="button" aria-pressed={evening} onClick={() => setEvening(!evening)} className={cx("press absolute bottom-3 start-3 rounded-full px-3 py-1.5 text-sm font-medium shadow-card", evening ? "bg-neutral-900 text-white" : "bg-white/90")}>{t("Evening")}</button>}
      </div>
      {finishes.length > 0 && (
        <div className="mt-4">
          {places.length > 1 && <div role="group" aria-label={t("Part")} className="mb-3 flex flex-wrap gap-1.5 text-sm">{places.map((k) => <button key={k} type="button" aria-pressed={k === place} onClick={() => setPlace(k)} className={cx("press rounded-full px-3.5 py-1.5 font-medium", k === place ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{t(PLACE[k])}</button>)}</div>}
          <p className="mb-2 text-sm" aria-live="polite"><strong>{now ? <bdi>{now.name}</bdi> : t("{n} to choose from", { n: list.length })}</strong> <span className="text-neutral-600">{now ? `${t(KIND_LABEL[now.kind])} · ${availabilityIn(t, now)}` : t("Tap one to try it")}</span></p>
          {list.length > 24 && <input type="search" aria-label={t("Search finishes")} placeholder={t("Search by name or colour")} value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 w-full max-w-xs rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm" />}
          <div className="flex flex-wrap gap-2">
            {found.slice(0, 80).map((m) => <button key={m.id} type="button" aria-pressed={m.id === now?.id} aria-label={m.name} title={m.name} onClick={() => setFinish(m.id === now?.id ? null : m)} className={cx("press h-10 w-10 rounded-full border border-black/10", m.id === now?.id && "ring-2 ring-neutral-900 ring-offset-2 ring-offset-white")} style={swatch(m)} />)}
          </div>
          {found.length > 80 && <p className="mt-2 text-xs text-neutral-600">{t("Showing 80 of {n}. Search to see the rest.", { n: found.length })}</p>}
          {priceFils != null && up > 0 && <p className="mt-3 text-sm">{t("With these choices:")} <strong className="tabular-nums">{moneyShort(withFinish(priceFils, up))}</strong></p>}
          {/* These belong to the "Put it in a room" form beside this picture. */}
          <input type="hidden" form={IN_ROOM} name="finish" value={finish?.id ?? ""} />
          {(["cushion", "second", "legs"] as const).map((k) => <input key={k} type="hidden" form={IN_ROOM} name={k} value={chosen.extras[k]?.id ?? ""} />)}
        </div>
      )}
    </div>
  );
}

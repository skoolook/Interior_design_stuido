"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RoomData } from "@/lib/cabinet";
import { newItem } from "@/lib/cabinet";
import { KIND_LABEL, availabilityText, type Mat } from "@/lib/materials";
import { SHAPES } from "@/lib/shapes";
import { cx } from "@/components/ui";
import type { RoomEngine } from "./engine";
import { swatch } from "./swatch";

type P = { id: string; name: string; shape: string; w: number; d: number; h: number };

/** One product on its own floor: turn it, zoom in, try the finishes. */
export function ProductView({ p, finishes, fallback }: { p: P; finishes: Mat[]; fallback: ReactNode }) {
  const [finish, setFinish] = useState<Mat | null>(null);
  const [evening, setEvening] = useState(false);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const data = useMemo<RoomData>(() => {
    const hang = SHAPES[p.shape]?.hang;
    const room = { w: Math.max(1_500, p.w * 1.7), d: Math.max(1_500, p.d * 1.9, p.w * 0.9), h: Math.max(2_000, p.h * 1.15) };
    const d: RoomData = { room, floor: null, walls: null, carcass: null, worktop: null, priceFinishes: false, sheet: { l: 2800, w: 2070, kerf: 4, trim: 10 }, units: [], items: [] };
    const middle = hang === "wall" || p.d < 200 ? p.d / 2 + 5 : room.d / 2;
    return { ...d, items: [newItem(d, p, { x: room.w / 2, z: middle, finish: finish?.id ?? null })] };
  }, [p, finish]);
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
    if (ready) engine.current?.update(data, finish ? { [finish.id]: finish } : {}, { selected: null, open: false, apart: false, evening });
  }, [ready, data, finish, evening]);
  return (
    <div>
      <div className="relative h-72 overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60 sm:h-[30rem]">
        <canvas ref={canvas} role="img" aria-label={`${p.name} in 3D${finish ? `, ${finish.name}` : ""}. Drag to turn.`} className="block h-full w-full touch-pan-y" />
        {!ready && <div className="absolute inset-0">{fallback}</div>}
        {ready && <button type="button" aria-pressed={evening} onClick={() => setEvening(!evening)} className={cx("press absolute bottom-3 left-3 rounded-full px-3 py-1.5 text-sm font-medium shadow-card", evening ? "bg-neutral-900 text-white" : "bg-white/90")}>Evening</button>}
      </div>
      {finishes.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm" aria-live="polite"><strong>{finish ? finish.name : `${finishes.length} finishes`}</strong> <span className="text-neutral-600">{finish ? `${KIND_LABEL[finish.kind]}, ${availabilityText(finish).toLowerCase()}` : "Tap one to try it"}</span></p>
          <div className="flex flex-wrap gap-2">
            {finishes.slice(0, 60).map((m) => <button key={m.id} type="button" aria-pressed={m.id === finish?.id} aria-label={m.name} title={m.name} onClick={() => setFinish(m.id === finish?.id ? null : m)} className={cx("press h-10 w-10 rounded-full border border-black/10", m.id === finish?.id && "ring-2 ring-neutral-900 ring-offset-2 ring-offset-white")} style={swatch(m)} />)}
          </div>
        </div>
      )}
    </div>
  );
}

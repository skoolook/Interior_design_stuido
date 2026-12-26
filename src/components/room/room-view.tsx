"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RoomData } from "@/lib/cabinet";
import type { Mats } from "@/lib/materials";
import { cx } from "@/components/ui";
import type { RoomEngine, ViewName } from "./engine";

/** A room in 3D to look around in. Nothing can be changed here. */
export function RoomView({ data, mats, fallback, className }: { data: RoomData; mats: Mats; fallback: ReactNode; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const view = useRef<ViewName>("corner");
  const [now, setNow] = useState<ViewName>("corner");
  const [ready, setReady] = useState<"loading" | "yes" | "no">("loading");
  const [evening, setEvening] = useState(false);
  useEffect(() => {
    let dead = false;
    void import("./engine")
      .then(({ RoomEngine }) => {
        if (dead || !canvas.current) return;
        engine.current = new RoomEngine(canvas.current, { select: () => {}, move: () => {} });
        setReady("yes");
      })
      .catch(() => setReady("no"));
    return () => {
      dead = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    if (ready === "yes") engine.current?.update(data, mats, { selected: null, open: false, apart: false, evening });
  }, [ready, data, mats, evening]);
  // A new size needs a new place to stand.
  const { w, d, h } = data.room;
  useEffect(() => {
    if (ready === "yes") engine.current?.view(view.current);
  }, [ready, w, d, h]);
  if (ready === "no") return <div className={className}>{fallback}</div>;
  const chip = (on: boolean) => cx("press rounded-full px-3 py-1.5 font-medium shadow-card backdrop-blur", on ? "bg-neutral-900 text-white" : "bg-white/90 text-neutral-900 hover:bg-white");
  return (
    <div className={cx("relative overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60", className)}>
      <canvas ref={canvas} role="img" aria-label="3D view of the plan. The plan and its numbers are also written on the page." className="block h-full w-full touch-pan-y" />
      {ready === "loading" && <p className="absolute inset-0 grid place-items-center text-neutral-700">Opening in 3D…</p>}
      <div className="absolute left-3 top-3 flex flex-wrap gap-1.5 text-sm">
        {([["corner", "Overview"], ["inside", "Stand inside"], ["top", "From above"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={v === now} onClick={() => { view.current = v; setNow(v); engine.current?.view(v); }} className={chip(v === now)}>{label}</button>)}
        <button type="button" aria-pressed={evening} onClick={() => setEvening(!evening)} className={chip(evening)}>Evening</button>
      </div>
    </div>
  );
}

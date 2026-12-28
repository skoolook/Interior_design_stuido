"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RoomData, Zone } from "@/lib/cabinet";
import type { Mats } from "@/lib/materials";
import { useSay } from "@/components/say";
import { named } from "@/lib/say";
import { cx } from "@/components/ui";
import type { RoomEngine, ViewName } from "./engine";
import { Plan } from "./plan";

type Props = {
  data: RoomData; mats: Mats; className?: string;
  /** The price of a product, when the person may see it. */ priceOf?: (productId: string) => string | null;
};

/**
 * A plan in 3D with its drawing under it. Tap a room, in the list or on the
 * drawing, to stand in it. Tap a piece to see what it is. Nothing can be changed here.
 */
export function RoomView({ data, mats, className, priceOf }: Props) {
  const t = useSay();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const view = useRef<ViewName>("corner");
  const [now, setNow] = useState<ViewName | null>("corner");
  const [zone, setZone] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [ready, setReady] = useState<"loading" | "yes" | "no">("loading");
  const [evening, setEvening] = useState(false);
  const rooms = useMemo(() => (data.zones ?? []).filter((z) => z.kind !== "main"), [data]);
  const item = data.items.find((i) => i.id === picked);
  useEffect(() => {
    let dead = false;
    void import("./engine")
      .then(({ RoomEngine }) => {
        if (dead || !canvas.current) return;
        engine.current = new RoomEngine(canvas.current, { select: setPicked, move: () => {} });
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
    if (ready === "yes") engine.current?.update(data, mats, { selected: item?.id ?? null, open: false, apart: false, evening });
  }, [ready, data, mats, evening, item?.id]);
  // A new size needs a new place to stand.
  const { w, d, h } = data.room;
  useEffect(() => {
    if (ready === "yes") engine.current?.view(view.current);
  }, [ready, w, d, h]);
  const enter = (z: Zone | undefined) => { if (!z) return; setZone(z.name); setNow(null); view.current = "corner"; engine.current?.enter(z); };
  const look = (v: ViewName) => { view.current = v; setNow(v); setZone(null); engine.current?.view(v); };
  const here = rooms.some((z) => z.name === zone) ? zone : null;
  const plan = <div className="rounded-3xl bg-white p-3 shadow-card"><Plan t={t} data={data} mats={mats} className="max-h-[36rem]" onZone={ready === "yes" && rooms.length > 1 ? enter : undefined} zone={here} /></div>;
  if (ready === "no") return plan;
  const chip = (on: boolean) => cx("press rounded-full px-3 py-1.5 font-medium shadow-card backdrop-blur", on ? "bg-neutral-900 text-white" : "bg-white/90 text-neutral-900 hover:bg-white");
  return (
    <div className="space-y-4">
      <div className={cx("relative overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60", className)}>
        <canvas ref={canvas} role="img" aria-label={t("3D view of the plan. The plan and its numbers are also written on the page.")} className="block h-full w-full touch-pan-y" />
        {ready === "loading" && <p className="absolute inset-0 grid place-items-center text-neutral-700">{t("Opening in 3D…")}</p>}
        <div className="absolute left-3 right-3 top-3 flex flex-wrap gap-1.5 text-sm">
          {([["corner", "Overview"], ["inside", "Stand inside"], ["top", "From above"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={v === now} onClick={() => look(v)} className={chip(v === now)}>{t(label)}</button>)}
          <button type="button" aria-pressed={evening} onClick={() => setEvening(!evening)} className={chip(evening)}>{t("Evening")}</button>
          {rooms.length > 1 && (
            <select aria-label={t("Walk into a room")} value={here ?? ""} onChange={(e) => (e.target.value ? enter(rooms.find((z) => z.name === e.target.value)) : look("corner"))} className={cx(chip(!!here), "max-w-44")}>
              <option value="">{t("Walk into a room")}</option>
              {rooms.map((z) => <option key={z.name} value={z.name}>{named(t, z.name)}</option>)}
            </select>
          )}
        </div>
        {item && (
          <div aria-live="polite" className="rise absolute bottom-3 start-3 end-3 flex items-center gap-3 rounded-2xl bg-white p-3 text-sm shadow-card sm:end-auto sm:max-w-sm">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold"><bdi>{named(t, item.label)}</bdi></span><span className="block tabular-nums text-neutral-600"><bdi dir="ltr">{item.w} × {item.d} × {item.h}</bdi> {t("mm")}{item.productId && priceOf?.(item.productId) ? ` · ${priceOf(item.productId)}` : ""}</span></span>
            <button type="button" onClick={() => setPicked(null)} aria-label={t("Close")} className="press grid h-8 w-8 shrink-0 place-items-center rounded-full bg-neutral-100 hover:bg-neutral-200">×</button>
          </div>
        )}
      </div>
      {plan}
      {rooms.length > 1 && <p className="text-sm text-neutral-600">{t("Tap a room on the drawing to stand in it, and any piece in 3D to see what it is. Windows and the entrance are a proposal until the site survey.")}</p>}
    </div>
  );
}

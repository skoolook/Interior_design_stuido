"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useSay } from "@/components/say";
import { Button, Input } from "@/components/ui";

type Box = { x: number; y: number; w: number; h: number };
/**
 * Reads the size of a space off a photo of its floor plan: draw a box around the
 * outer walls, then type how wide it is. The picture never leaves the device.
 */
export function MeasurePlan({ onSize }: { onSize: (widthM: number, depthM: number) => void }) {
  const t = useSay();
  const [url, setUrl] = useState<string | null>(null);
  const [ratio, setRatio] = useState(1);
  const [box, setBox] = useState<Box>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const [width, setWidth] = useState("");
  const [note, setNote] = useState("");
  const grab = useRef<{ corner: "a" | "b" } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const metres = Number(width.replace(",", "."));
  const depth = metres > 0 && box.w > 0 ? (metres * box.h * ratio) / box.w : 0;
  const move = (e: PointerEvent) => {
    if (!grab.current || !frame.current) return;
    const r = frame.current.getBoundingClientRect();
    corner(grab.current.corner, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  /** Moves one corner; the other stays where it is, and the box never turns inside out. */
  const corner = (c: "a" | "b", px: number, py: number) =>
    setBox((b) => {
      const right = b.x + b.w, bottom = b.y + b.h;
      if (c === "a") { const x = Math.min(Math.max(0, px), right - 0.05), y = Math.min(Math.max(0, py), bottom - 0.05); return { x, y, w: right - x, h: bottom - y }; }
      return { ...b, w: Math.min(1, Math.max(b.x + 0.05, px)) - b.x, h: Math.min(1, Math.max(b.y + 0.05, py)) - b.y };
    });
  const apply = () => {
    if (!(metres >= 3 && metres <= 30)) return setNote(t("Type the width of the box, from 3 to 30 metres"));
    if (depth < 3 || depth > 30) return setNote(t("That makes it {n} m deep. The planner takes 3 to 30 metres, so check the box and the width", { n: depth.toFixed(1) }));
    setNote(t("The plan now has this size"));
    onSize(metres, depth);
  };
  const handle = (c: "a" | "b") => (
    <button
      type="button" aria-label={t(c === "a" ? "Top left corner" : "Bottom right corner")}
      onPointerDown={(e) => { grab.current = { corner: c }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
        if (!step) return;
        e.preventDefault();
        const [x, y] = c === "a" ? [box.x, box.y] : [box.x + box.w, box.y + box.h];
        corner(c, x + step[0], y + step[1]);
      }}
      style={{ left: `${(c === "a" ? box.x : box.x + box.w) * 100}%`, top: `${(c === "a" ? box.y : box.y + box.h) * 100}%` }}
      className="absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center active:cursor-grabbing"
    ><span aria-hidden className="h-5 w-5 rounded-full border-2 border-white bg-neutral-900 shadow" /></button>
  );
  return (
    <details className="mb-5 rounded-2xl bg-neutral-100 p-4">
      <summary className="text-sm font-medium">{t("Use their floor plan")}</summary>
      <label className="mt-3 block text-sm">
        {t("A photo or screenshot of it. It stays on this device.")}
        <input type="file" accept="image/*" className="mt-2 block w-full text-sm" onChange={(e) => {
          const f = e.target.files?.[0];
          setNote("");
          if (f && !f.type.startsWith("image/")) return setNote(t("Choose a picture. For a PDF, take a screenshot of the page"));
          setUrl(f ? URL.createObjectURL(f) : null);
          setBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
        }} />
      </label>
      {url && (
        <>
          <p className="mb-2 mt-4 text-sm">{t("Drag the two corners to the outer walls.")}</p>
          <div className="p-3">
            <div ref={frame} dir="ltr" className="relative select-none">
              {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device, not from the site */}
              <img src={url} alt={t("The client's floor plan")} draggable={false} className="block w-full rounded-lg bg-white" onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth || 1)} onError={() => { setUrl(null); setNote(t("This picture can't be opened. Try a JPG or PNG")); }} />
              <div aria-hidden className="pointer-events-none absolute border-2 border-neutral-900 bg-neutral-900/10" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />
              {handle("a")}{handle("b")}
            </div>
          </div>
          <label className="mt-3 block text-sm">{t("How many metres wide is the box?")}<Input inputMode="decimal" value={width} onChange={(e) => { setWidth(e.target.value); setNote(""); }} className="mt-1" placeholder={t("For example 9.5")} /></label>
          {depth > 0 && <p className="mt-2 text-sm text-neutral-600">{t("Then it is {n} m deep.", { n: depth.toFixed(1) })}</p>}
          <Button type="button" className="mt-3" onClick={apply}>{t("Use this size")}</Button>
        </>
      )}
      <p role="status" className="mt-2 text-sm">{note}</p>
    </details>
  );
}

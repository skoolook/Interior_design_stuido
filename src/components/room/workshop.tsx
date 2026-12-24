"use client";

import { useMemo, useState } from "react";
import { WALLS, WALL_LABEL, buildUnit, cutList, footprint, layOut, place, sheetsDxf, worktops, WORKTOP_THICKNESS, type MakingRates, type RoomData, type priceRoom } from "@/lib/cabinet";
import type { Mats } from "@/lib/materials";
import { toCsv, moneyShort } from "@/lib/procurement";
import { Button, cx } from "@/components/ui";
import { swatch } from "./swatch";

type Props = { data: RoomData; mats: Mats; priced: ReturnType<typeof priceRoom>; rates: MakingRates; costs: boolean; name: string; setRates?: (r: MakingRates) => void; setData?: (d: RoomData) => void };
const TABS = [["price", "Price"], ["drawings", "Drawings"], ["cuts", "Cut list"], ["sheets", "Sheet layout"]] as const;

function save(text: string, file: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = file.replace(/[\\/:*?"<>|]/g, "-");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
}

/** Everything the workshop needs, worked out from the room on screen. */
export function Workshop(p: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("price");
  const made = p.data.units.length > 0;
  return (
    <section aria-label="Workshop" className="mt-6 overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
      <div role="tablist" aria-label="Workshop" className="flex gap-1 overflow-x-auto border-b border-neutral-200 p-2 text-sm font-medium">
        {TABS.filter(([k]) => made || k === "price" || k === "drawings").map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("press whitespace-nowrap rounded-xl px-4 py-2", tab === k ? "bg-neutral-900 text-white" : "hover:bg-neutral-100")}>{label}</button>
        ))}
      </div>
      <div className="p-5 text-sm">
        {tab === "price" && <PriceTab {...p} />}
        {tab === "drawings" && <Drawings data={p.data} mats={p.mats} />}
        {tab === "cuts" && made && <CutTab {...p} />}
        {tab === "sheets" && made && <SheetTab {...p} />}
      </div>
    </section>
  );
}

const RATE_LABEL: Record<keyof MakingRates, string> = {
  board: "Core board, per sheet", backSheet: "Back panel, per sheet", edgePerM: "Edging, per metre", hinge: "Hinge", runner: "Drawer runners, pair", handle: "Handle", leg: "Leg", rail: "Hanging rail", makingPerUnit: "Making, per cabinet", markupPct: "Mark-up (%)",
};
function PriceTab({ priced, costs, rates, setRates }: Props) {
  const h = priced.hardware;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div className="min-w-0 overflow-x-auto" tabIndex={0} role="region" aria-label="Price">
        <table className="w-full">
          <thead className="text-left text-xs text-neutral-600"><tr><th className="py-2 font-normal">Item</th><th className="text-right font-normal">Qty</th>{costs && <th className="text-right font-normal">Cost</th>}<th className="text-right font-normal">Price</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {priced.lines.map((l) => (
              <tr key={l.key}>
                <td className="py-2.5 pr-4"><span className="font-medium">{l.name}</span><span className="block text-xs text-neutral-600">{l.spec}</span></td>
                <td className="whitespace-nowrap text-right tabular-nums">{l.quantity} {l.unit}</td>
                {costs && <td className="whitespace-nowrap pl-4 text-right tabular-nums text-neutral-600">{moneyShort(l.costFils * l.quantity)}</td>}
                <td className="whitespace-nowrap pl-4 text-right font-medium tabular-nums">{moneyShort(l.priceFils * l.quantity)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-neutral-300 font-semibold"><td className="py-3">Total before VAT</td><td />{costs && <td className="text-right tabular-nums">{moneyShort(priced.costFils)}</td>}<td className="text-right tabular-nums">{moneyShort(priced.priceFils)}</td></tr></tfoot>
        </table>
      </div>
      <div className="space-y-5">
        {priced.sheets.length > 0 && (
          <div>
            <h3 className="mb-2 font-semibold">To buy</h3>
            <ul className="space-y-1.5">
              {priced.sheets.map((s) => <li key={s.key} className="flex justify-between gap-3"><span>{s.material}</span><span className="shrink-0 tabular-nums">{s.count} {s.count === 1 ? "sheet" : "sheets"}</span></li>)}
              <li className="flex justify-between"><span>Edging</span><span className="tabular-nums">{priced.edgeM} m</span></li>
              {([["Hinges", h.hinge], ["Drawer runners, pairs", h.runner], ["Handles", h.handle], ["Legs", h.leg], ["Hanging rails", h.rail], ["Shelf pins", h.pin]] as const).filter(([, n]) => n > 0).map(([k, n]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{n}</span></li>)}
            </ul>
          </div>
        )}
        {costs && setRates && priced.sheets.length > 0 && (
          <details>
            <summary className="font-semibold">Making rates</summary>
            <p className="my-2 text-xs text-neutral-600">In AED. New rooms start with these. Board and laminate prices come from the materials library.</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(RATE_LABEL) as (keyof MakingRates)[]).map((k) => (
                <label key={k} className="text-xs text-neutral-600">{RATE_LABEL[k]}
                  <input inputMode="decimal" defaultValue={k === "markupPct" ? rates[k] : rates[k] / 100} onBlur={(e) => { const n = Number(e.target.value); if (e.target.value.trim() && n >= 0 && n < (k === "markupPct" ? 501 : 1e6)) setRates({ ...rates, [k]: Math.round(k === "markupPct" ? n : n * 100) }); }} className="mt-0.5 w-full rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm tabular-nums text-neutral-900" />
                </label>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

const Dim = ({ x1, y1, x2, y2, text, size }: { x1: number; y1: number; x2: number; y2: number; text: string; size: number }) => {
  const flat = y1 === y2;
  const t = size * 0.35;
  return (
    <g stroke="currentColor" strokeWidth={size * 0.06} className="text-neutral-600">
      <path d={`M${x1} ${y1}L${x2} ${y2}M${x1 - (flat ? 0 : t)} ${y1 - (flat ? t : 0)}L${x1 + (flat ? 0 : t)} ${y1 + (flat ? t : 0)}M${x2 - (flat ? 0 : t)} ${y2 - (flat ? t : 0)}L${x2 + (flat ? 0 : t)} ${y2 + (flat ? t : 0)}`} />
      <text x={(x1 + x2) / 2} y={(y1 + y2) / 2} dy={flat ? -size * 0.35 : 0} fontSize={size} textAnchor="middle" fill="currentColor" stroke="none" transform={flat ? undefined : `rotate(-90 ${(x1 + x2) / 2} ${(y1 + y2) / 2}) translate(0 ${-size * 0.35})`}>{text}</text>
    </g>
  );
};

function Drawings({ data, mats }: { data: RoomData; mats: Mats }) {
  const { w, d, h } = data.room;
  const size = Math.max(w, d) / 42;
  const colour = (id: string | null) => (id && mats[id]?.colour) || "#d9cfbf";
  const walls = WALLS.filter((x) => data.units.some((u) => u.wall === x));
  return (
    <div className="space-y-8">
      <div className="flex justify-between print:hidden"><p className="text-neutral-600">All sizes in millimetres.</p><Button type="button" variant="secondary" onClick={() => window.print()}>Print or save as PDF</Button></div>
      <figure>
        <figcaption className="mb-2 font-semibold">Floor plan</figcaption>
        <svg viewBox={`${-size * 4} ${-size * 4} ${w + size * 6} ${d + size * 6}`} className="max-h-[34rem] w-full" role="img" aria-label={`Floor plan, ${w} by ${d} mm`}>
          <rect width={w} height={d} fill="none" stroke="currentColor" strokeWidth={size * 0.25} />
          <Dim x1={0} y1={-size * 1.8} x2={w} y2={-size * 1.8} text={String(w)} size={size} />
          <Dim x1={-size * 1.8} y1={d} x2={-size * 1.8} y2={0} text={String(d)} size={size} />
          {data.items.map((i) => <g key={i.id} transform={`translate(${i.x} ${i.z}) rotate(${-i.turn})`}><rect x={-i.w / 2} y={-i.d / 2} width={i.w} height={i.d} rx={30} fill={colour(i.finish)} fillOpacity={0.35} stroke="currentColor" strokeWidth={size * 0.08} strokeDasharray={i.y > 0 ? `${size * 0.4}` : undefined} /></g>)}
          {data.units.map((u) => { const f = footprint(u, data.room); return <g key={u.id}><rect x={f.x[0]} y={f.z[0]} width={f.x[1] - f.x[0]} height={f.z[1] - f.z[0]} fill={colour(u.finish)} fillOpacity={0.75} stroke="currentColor" strokeWidth={size * 0.1} strokeDasharray={u.kind === "wall" ? `${size * 0.4}` : undefined} /></g>; })}
        </svg>
      </figure>
      {walls.map((wall) => {
        const units = data.units.filter((u) => u.wall === wall).sort((a, b) => a.x - b.x);
        const long = wall === "left" || wall === "right" ? d : w;
        const s = Math.max(long, h) / 42;
        // Seen from inside the room, the left wall starts at its far end.
        const at = (x: number, width: number) => (wall === "left" ? long - x - width : x);
        return (
          <figure key={wall}>
            <figcaption className="mb-2 font-semibold">{WALL_LABEL[wall]}, elevation</figcaption>
            <svg viewBox={`${-s * 4} ${-s * 2} ${long + s * 6} ${h + s * 7}`} className="max-h-[34rem] w-full" role="img" aria-label={`${WALL_LABEL[wall]} elevation`}>
              <rect width={long} height={h} fill="none" stroke="currentColor" strokeWidth={s * 0.12} />
              <Dim x1={-s * 1.8} y1={h} x2={-s * 1.8} y2={0} text={String(h)} size={s} />
              {units.map((u) => {
                const y0 = place(u, data.room).y;
                const x0 = at(u.x, u.w);
                return (
                  <g key={u.id}>
                    <rect x={x0} y={h - y0 - u.h} width={u.w} height={u.h} fill={colour(u.finish)} fillOpacity={0.25} stroke="currentColor" strokeWidth={s * 0.1} />
                    {buildUnit(u, data.carcass).panels.filter((p) => ["door", "drawer", "plinth", ...(u.front === "open" ? ["shelf", "divider", "top", "bottom"] : [])].includes(p.part)).map((p, n) => {
                      const px = x0 + (wall === "left" ? u.w - p.at[0] - p.size[0] : p.at[0]);
                      const py = h - y0 - p.at[1] - p.size[1];
                      const hinge = p.open?.kind === "swing" ? (p.open.hinge === "left") !== (wall === "left") : null;
                      return <g key={n}><rect x={px} y={py} width={p.size[0]} height={p.size[1]} fill={colour(u.finish)} fillOpacity={0.6} stroke="currentColor" strokeWidth={s * 0.05} />{hinge != null && <path d={`M${hinge ? px + p.size[0] : px} ${py}L${hinge ? px : px + p.size[0]} ${py + p.size[1] / 2}L${hinge ? px + p.size[0] : px} ${py + p.size[1]}`} fill="none" stroke="currentColor" strokeWidth={s * 0.04} strokeDasharray={`${s * 0.3}`} />}</g>;
                    })}
                    <Dim x1={x0} y1={u.kind === "wall" ? h - y0 - u.h - s * 0.6 : h + s * 1.8} x2={x0 + u.w} y2={u.kind === "wall" ? h - y0 - u.h - s * 0.6 : h + s * 1.8} text={String(u.w)} size={s * 0.85} />
                    <text x={x0 + u.w / 2} y={h - y0 - u.h / 2} fontSize={s * 0.8} textAnchor="middle" fill="currentColor">{u.h}</text>
                  </g>
                );
              })}
              {worktops(data).filter((t) => t.wall === wall).map((t) => <rect key={t.x} x={at(t.x, t.w)} y={h - t.y - WORKTOP_THICKNESS} width={t.w} height={WORKTOP_THICKNESS} fill={colour(data.worktop)} stroke="currentColor" strokeWidth={s * 0.05} />)}
            </svg>
          </figure>
        );
      })}
    </div>
  );
}

function CutTab({ data, mats, name }: Props) {
  const cuts = useMemo(() => cutList(data, mats), [data, mats]);
  const groups = [...Map.groupBy(cuts, (c) => c.key)];
  const edges = (c: (typeof cuts)[number]) => [c.edgeL && `${c.edgeL} long`, c.edgeW && `${c.edgeW} short`].filter(Boolean).join(", ") || "None";
  const csv = () =>
    save(toCsv([["Material", "Part", "Cabinets", "Quantity", "Length mm", "Width mm", "Thickness mm", "Edged long sides", "Edged short sides", "Follow grain"], ...cuts.map((c) => [c.material, c.name, c.units.join("; "), c.qty, c.l, c.w, c.thickness, c.edgeL, c.edgeW, c.grain ? "Yes" : "No"])]), `${name} cut list.csv`, "text/csv;charset=utf-8");
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-neutral-600">{cuts.reduce((s, c) => s + c.qty, 0)} pieces. Saw sizes, with 1 mm edging already taken off. Length follows the grain.</p><Button type="button" variant="secondary" onClick={csv}>Download for Excel</Button></div>
      {groups.map(([key, rows]) => (
        <div key={key} className="mb-6 overflow-x-auto" tabIndex={0} role="region" aria-label={rows[0].material}>
          <h3 className="mb-1 flex items-center gap-2 font-semibold">{mats[key] && <span aria-hidden className="h-5 w-5 rounded border border-black/10" style={swatch(mats[key])} />}{rows[0].material}</h3>
          <table className="w-full min-w-[36rem]">
            <thead className="text-left text-xs text-neutral-600"><tr><th className="py-1.5 font-normal">Part</th><th className="font-normal">For</th><th className="text-right font-normal">Qty</th><th className="text-right font-normal">Length</th><th className="text-right font-normal">Width</th><th className="pl-6 font-normal">Edging</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">{rows.map((c, n) => <tr key={n}><td className="py-1.5 font-medium">{c.name}</td><td className="max-w-64 truncate pr-4 text-neutral-600" title={c.units.join(", ")}>{c.units.join(", ")}</td><td className="text-right tabular-nums">{c.qty}</td><td className="text-right tabular-nums">{c.l}</td><td className="text-right tabular-nums">{c.w}</td><td className="pl-6 text-neutral-600">{edges(c)}</td></tr>)}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function SheetTab({ data, mats, name, setData }: Props) {
  const layouts = useMemo(() => layOut(data, mats), [data, mats]);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-3">
          {setData && ([["kerf", "Saw cut (mm)"], ["trim", "Edge trim (mm)"]] as const).map(([k, label]) => <label key={k} className="text-xs text-neutral-600">{label}<input inputMode="numeric" defaultValue={data.sheet[k]} onBlur={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 0 && n <= (k === "kerf" ? 10 : 50)) setData({ ...data, sheet: { ...data.sheet, [k]: n } }); }} className="mt-0.5 block w-24 rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm text-neutral-900" /></label>)}
        </div>
        <Button type="button" variant="secondary" onClick={() => save(sheetsDxf(layouts), `${name} sheets.dxf`, "application/dxf")}>Download DXF</Button>
      </div>
      {layouts.map((g) => (
        <div key={g.key} className="mb-8">
          <h3 className="font-semibold">{g.material}</h3>
          <p className="mb-3 text-neutral-600">{g.sheets.length} × {g.sheet.l} × {g.sheet.w} mm, {g.usedPct}% used</p>
          {g.tooBig.length > 0 && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-red-900">Too big for this sheet: {g.tooBig.map((c) => `${c.name} ${c.l} × ${c.w} (${c.units.join(", ")})`).join("; ")}. Make the cabinet smaller or choose a board with a larger sheet. These pieces are not in the price.</p>}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {g.sheets.map((s, n) => (
              <svg key={n} viewBox={`-10 -10 ${g.sheet.l + 20} ${g.sheet.w + 20}`} className="w-full" role="img" aria-label={`${g.material}, sheet ${n + 1}, ${s.length} pieces`}>
                <rect width={g.sheet.l} height={g.sheet.w} className="fill-neutral-100 stroke-neutral-500" strokeWidth={6} />
                {s.map((p, k) => {
                  const up = p.w > p.l * 1.4;
                  const text = `${p.l} × ${p.w}`;
                  return <g key={k}><rect x={p.x} y={p.y} width={p.l} height={p.w} fill={mats[g.key]?.colour ?? "#e8e4dc"} stroke="#17130f" strokeWidth={5} />{Math.min(p.l, p.w) > 70 && Math.max(p.l, p.w) > 330 && <text x={p.x + p.l / 2} y={p.y + p.w / 2} fontSize={56} textAnchor="middle" dominantBaseline="central" transform={up ? `rotate(-90 ${p.x + p.l / 2} ${p.y + p.w / 2})` : undefined} fill={light(mats[g.key]?.colour) ? "#17130f" : "#fff"}>{text}</text>}<title>{`${p.name}, ${text}, ${p.unit}`}</title></g>;
                })}
              </svg>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
const light = (hex = "#e8e4dc") => [1, 3, 5].reduce((s, i, n) => s + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][n], 0) > 130;

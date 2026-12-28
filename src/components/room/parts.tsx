"use client";

import { useEffect, useMemo, useState } from "react";
import { roomParts } from "@/app/actions/rooms";
import type { RoomData } from "@/lib/cabinet";
import type { Mat } from "@/lib/materials";
import { GAPS, PART_LABEL, TILE_SIZES, isTiled, nameParts, nearest, pickPart, type Part, type PartKind, type Parts, type Tiling } from "@/lib/parts";
import { moneyShort } from "@/lib/procurement";
import { useSay } from "@/components/say";
import { cx } from "@/components/ui";
import { swatch } from "./swatch";

export type PartTools = { known: Parts; learn: (list: Part[]) => void; token?: string; locked: boolean };
const select = "chevron w-full rounded-lg border border-neutral-300 bg-white py-1.5 ps-2.5 text-sm text-neutral-900";

/** Each choice in a part's name is a menu of its own; the last one, its colour, is shown as swatches. */
export function PartPicker({ kind, value, onPick, tools, match, label: given, none = "None" }: { kind: PartKind; value: string | null; onPick: (id: string | null) => void; tools: PartTools; match?: Mat; label?: string; none?: string }) {
  const say = useSay(), label = say(given ?? PART_LABEL[kind]);
  const [list, setList] = useState<Part[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { learn, token, locked, known } = tools;
  useEffect(() => {
    let old = false;
    roomParts(kind, token).then((l) => { if (!old) { setList(l); learn(l); } }, () => !old && setFailed(true));
    return () => {
      old = true;
    };
  }, [kind, token, learn]);
  const now = value ? (list?.find((p) => p.id === value) ?? known[value]) : undefined;
  const have = useMemo(() => (now ? nameParts(now.name) : []), [now]);
  const same = useMemo(() => (list ?? []).filter((p) => nameParts(p.name)[0] === have[0]), [list, have]);
  const families = [...new Set((list ?? []).map((p) => nameParts(p.name)[0]))];
  const choices = (n: number) => [...new Set(same.map((p) => nameParts(p.name)[n]))];
  const places = have.length > 2 ? have.slice(1, -1).map((_, n) => n + 1).filter((n) => choices(n).length > 1) : [];
  const last = have.length - 1;
  const colours = have.length > 1 ? same.filter((p) => nameParts(p.name).slice(0, -1).join() === have.slice(0, -1).join()) : [];
  const pick = (p: Part | undefined) => p && onPick(p.id);
  if (list?.length === 0) return null;
  return (
    <fieldset disabled={locked || !list} className="space-y-2 text-sm">
      <legend className="mb-1 font-medium">{label}</legend>
      {failed && <p className="text-neutral-600">{say("Couldn't load the choices. Reload the page to try again.")}</p>}
      {!now && list && (
        <button type="button" onClick={() => pick(match ? nearest(list.filter((p) => p.unit === list[0].unit), match.colour, list[0]) : (list.find((p) => p.left) ?? list[0]))} className="press w-full rounded-xl bg-neutral-100 px-3 py-2.5 text-start font-medium hover:bg-neutral-200">
          {say("Choose: {a}", { a: label })}
        </button>
      )}
      {!list && !now && !failed && <p className="text-neutral-600">{say("Loading choices…")}</p>}
      {now && (
        <>
          <p className="text-neutral-600"><bdi>{have.slice(1).join(", ") || now.name}</bdi><span className="block text-xs tabular-nums">{moneyShort(now.priceFils)} {now.unit === "pcs" ? say("per piece") : say("per {unit}", { unit: say(now.unit) })}{now.left != null && now.left > 0 && ` · ${say("In stock")}`}</span></p>
          {families.length > 1 && <select aria-label={`${label}: ${say("Kind")}`} value={have[0]} onChange={(e) => pick(pickPart(list!, now, 0, e.target.value))} className={select}>{families.map((f) => <option key={f}>{f}</option>)}</select>}
          {places.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {places.map((n) => (
                <select key={n} aria-label={`${label}: ${say("Choice {n}", { n })}`} value={have[n]} onChange={(e) => pick(pickPart(list!, now, n, e.target.value))} className={cx(select, places.length === 1 && "col-span-2")}>
                  {choices(n).map((v) => <option key={v}>{v}</option>)}
                </select>
              ))}
            </div>
          )}
          <div className="grid grid-cols-8 gap-1.5">
            {colours.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === now.id} aria-label={nameParts(p.name)[last]} title={nameParts(p.name)[last]} onClick={() => onPick(p.id)}
                className={cx("press aspect-square rounded-lg border border-black/10", p.id === now.id && "ring-2 ring-neutral-900 ring-offset-2 ring-offset-white")} style={swatch({ ...p, photo: null })} />
            ))}
          </div>
          <div className="flex gap-4">
            {match && colours.length > 1 && <button type="button" onClick={() => pick(nearest(list!, match.colour, now))} className="underline underline-offset-4">{say("Match the tile")}</button>}
            <button type="button" onClick={() => onPick(null)} className="underline underline-offset-4">{say(none)}</button>
          </div>
        </>
      )}
    </fieldset>
  );
}

const START: Tiling = { l: 600, w: 600, gap: 2, lay: "grid", grout: null };
/** Tile size, joint and grout, shown when the floor or walls are tiled. */
export function TilingPicker({ where, data, mat, change, tools }: { where: "floor" | "walls"; data: RoomData; mat: Mat | undefined; change: (d: RoomData) => void; tools: PartTools }) {
  const say = useSay();
  if (!isTiled(mat)) return null;
  const now0 = data.tiling?.[where];
  const set = (patch: Partial<Tiling> | null) => change({ ...data, tiling: { ...data.tiling, [where]: patch ? { ...START, ...now0, ...patch } : undefined } });
  const now = now0 ?? START;
  const sizes = TILE_SIZES.some(([l, w]) => l === now.l && w === now.w) ? TILE_SIZES : [...TILE_SIZES, [now.l, now.w] as [number, number]];
  return (
    <div className="space-y-4 rounded-2xl bg-neutral-50 p-3">
      <fieldset disabled={tools.locked} className="grid grid-cols-2 gap-2 text-xs text-neutral-600">
        <legend className="mb-1 text-sm font-medium text-neutral-900">{say(where === "floor" ? "Floor tiles" : "Wall tiles")}</legend>
        <label>{say("Tile size")}<select value={`${now.l}x${now.w}`} onChange={(e) => { const [l, w] = e.target.value.split("x").map(Number); set({ l, w }); }} className={select}>{sizes.map(([l, w]) => <option key={`${l}x${w}`} value={`${l}x${w}`}>{l} × {w} {say("mm")}</option>)}</select></label>
        <label>{say("Joint")}<select value={now.gap} onChange={(e) => set({ gap: Number(e.target.value) })} className={select}>{[...new Set([...GAPS, now.gap])].sort((a, b) => a - b).map((g) => <option key={g} value={g}>{g} {say("mm")}</option>)}</select></label>
        <label className="col-span-2">{say("Laid")}<select value={now.lay} onChange={(e) => set({ lay: e.target.value as Tiling["lay"] })} className={select}><option value="grid">{say("In straight lines")}</option><option value="brick">{say("Half a tile across, like bricks")}</option></select></label>
      </fieldset>
      <PartPicker kind="grout" label={where === "floor" ? "Floor grout" : "Wall grout"} value={now0?.grout ?? null} onPick={(grout) => set({ grout })} tools={tools} match={mat} none="No grout colour" />
    </div>
  );
}

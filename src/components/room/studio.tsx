"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { addDesignFile } from "@/app/actions/design";
import { browseProducts, goesInRoom, saveRoom, standIns } from "@/app/actions/rooms";
import {
  FRONTS, LIMITS, UNIT_KINDS, UNIT_LABEL, WALLS, WALL_LABEL, freeId, freeX, keepInside, newItem, newUnit, priceRoom, problems, swapMaterial, upliftOf, usedMaterials, wallLength, withFinish,
  type Goods, type Item, type MakingRates, type RoomData, type Unit,
} from "@/lib/cabinet";
import { FITS, KIND_LABEL, alternatives, availabilityIn, distance, type Mat, type Mats, type Surface } from "@/lib/materials";
import { moneyShort } from "@/lib/procurement";
import type { RoomView, Showcase } from "@/lib/room-service";
import { LEVELS, LEVEL_LABEL, levelIn, levelsOf, replaceItem, type Alt, type Alts, type Level } from "@/lib/levels";
import type { Part, Parts } from "@/lib/parts";
import { planFacts } from "@/lib/planner";
import { SHAPES, extrasOf, type Extra } from "@/lib/shapes";
import { useSay, useTongue } from "@/components/say";
import { lowIn, named } from "@/lib/say";
import { Alert, Button, cx } from "@/components/ui";
import { Picture } from "@/app/(app)/catalogue/picture";
import type { RoomEngine, ViewName } from "./engine";
import { LooksPanel, SalePanel, type Sale } from "./looks";
import { PartPicker, TilingPicker, type PartTools } from "./parts";
import { swatch } from "./swatch";
import { Workshop } from "./workshop";

type Props = {
  view: RoomView;
  data: RoomData;
  name: string;
  categories: { name: string; count: number }[];
  /** Staff can save; a client's changes stay on their screen until they choose the room. */
  save?: { id: string; seen: string; locked: boolean; costs: boolean; rates: boolean; leadId: string | null };
  /** Budget and stock, for staff only. */
  sale?: Sale;
  alts?: Alts;
  token?: string;
  footer?: (state: { data: RoomData; total: number; blocked: boolean }) => ReactNode;
  readOnly?: boolean;
};
const NONE: Alts = {};
const NO_LOOKS: Sale["looks"] = [];
const input = "w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-neutral-900";

export function RoomStudio({ view, data: initial, name: firstName, categories, save, sale, alts: firstAlts = NONE, token, footer, readOnly }: Props) {
  const speaks = useTongue(), { t, list: inLine } = speaks;
  const [data, setData] = useState(initial);
  const [name, setName] = useState(firstName);
  const [rates, setRates] = useState<MakingRates>(view.rates);
  const [added, setAdded] = useState<Record<string, Goods>>({});
  const [past, setPast] = useState<RoomData[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [look, setLook] = useState({ open: false, apart: false, evening: false, tall: false });
  const [tab, setTab] = useState<"add" | "looks" | "surfaces" | "list">("add");
  const engine = useRef<RoomEngine | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState<"loading" | "yes" | "no">("loading");
  const locked = save?.locked ?? !!readOnly;

  const mats: Mats = useMemo(() => Object.fromEntries(view.mats.map((m) => [m.id, m])), [view.mats]);
  const [fetched, setFetched] = useState<Alts>(NONE);
  // A stand-in has the same stand-ins as the piece it replaced.
  const alts = useMemo<Alts>(() => {
    const known = { ...fetched, ...firstAlts };
    return { ...Object.fromEntries(Object.values(known).flatMap((l) => l.map((a) => [a.id, l]))), ...known };
  }, [firstAlts, fetched]);
  const missing = sale ? [...new Set(data.items.flatMap((i) => (i.productId && !alts[i.productId] ? [i.productId] : [])))].join() : "";
  useEffect(() => {
    if (!missing) return;
    let old = false;
    void standIns(missing.split(",")).then((a) => !old && setFetched((f) => ({ ...f, ...a })), () => {});
    return () => {
      old = true;
    };
  }, [missing]);
  const [read, setRead] = useState<Parts>({});
  const learn = useCallback((list: Part[]) => setRead((r) => ({ ...r, ...Object.fromEntries(list.map((p) => [p.id, p])) })), []);
  const parts = useMemo<Parts>(() => ({ ...read, ...view.parts }), [read, view.parts]);
  const tools = useMemo<PartTools>(() => ({ known: parts, learn, token, locked }), [parts, learn, token, locked]);
  const prices = useMemo<Record<string, Goods>>(() => ({ ...parts, ...added, ...Object.fromEntries(Object.values(alts).flatMap((l) => l.map((a) => [a.id, { costFils: a.costFils, priceFils: a.priceFils }]))), ...view.prices }), [parts, added, alts, view.prices]);
  // Laying out sheets is the slow part, so dragging doesn't wait for it.
  const settled = useDeferredValue(data);
  const priced = useMemo(() => priceRoom(settled, mats, rates, prices), [settled, mats, rates, prices]);
  const facts = useMemo(() => planFacts(settled), [settled]);
  const issues = useMemo(() => problems(settled), [settled]);
  const gone = useMemo(() => [...usedMaterials(settled)].map((id) => mats[id]).filter((m) => m?.status === "unavailable"), [settled, mats]);

  /** `step` false = part of a drag, which undoes as one. */
  const change = (next: RoomData | ((d: RoomData) => RoomData), step = true) => {
    if (locked) return;
    if (step) setPast((p) => [...p.slice(-40), data]);
    setData(next);
  };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setData(last);
  };
  const setUnit = (id: string, patch: Partial<Unit>, step = true) => change((d) => ({ ...d, units: d.units.map((u) => (u.id === id ? { ...u, ...patch } : u)) }), step);
  const setItem = (id: string, patch: Partial<Item>, step = true) => change((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch, ...keepInside({ ...i, ...patch }, d.room) } : i)) }), step);
  const remove = (id: string) => {
    change((d) => ({ ...d, units: d.units.filter((u) => u.id !== id), items: d.items.filter((i) => i.id !== id) }));
    setSelected(null);
  };
  const copy = (id: string) => {
    const [u, i] = [data.units.find((x) => x.id === id), data.items.find((x) => x.id === id)];
    const nid = freeId(data);
    if (u) {
      const c = { ...u, id: nid };
      change({ ...data, units: [...data.units, { ...c, x: freeX(data, c) }] });
    } else if (i) change({ ...data, items: [...data.items, { ...i, id: nid, ...keepInside({ ...i, x: i.x + i.w + 80 }, data.room) }] });
    setSelected(nid);
  };

  // The engine calls back outside React, so it always reads the latest version from here.
  const latest = useRef({ data, dragging: false, change, setUnit, setItem });
  useEffect(() => {
    latest.current = { ...latest.current, data, change, setUnit, setItem };
  });
  useEffect(() => {
    let dead = false;
    void import("./engine")
      .then(({ RoomEngine }) => {
        if (dead || !canvas.current) return;
        engine.current = new RoomEngine(canvas.current, {
          select: (id) => setSelected(id),
          move: (id, x, z, done) => {
            const l = latest.current;
            const step = !l.dragging;
            l.dragging = !done;
            const u = l.data.units.find((v) => v.id === id);
            if (u) l.setUnit(id, { x: snap(l.data, u, x) }, step);
            else l.setItem(id, { x: Math.round(x / 10) * 10, z: Math.round(z / 10) * 10 }, step);
          },
        });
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
    if (ready === "yes") engine.current?.update(data, mats, { selected, ...look }, parts);
  }, [ready, data, mats, selected, look, parts]);

  const saving = useAutosave(save, { name, data, rates }, !!save && !locked);
  const unit = data.units.find((u) => u.id === selected);
  const item = data.items.find((i) => i.id === selected);
  const rooms = (data.zones ?? []).filter((z) => z.kind !== "main");
  const camera = (v: ViewName) => engine.current?.view(v);

  const [kept, setKept] = useState<string | null>(null);
  async function keep() {
    if (kept === "Keeping…" || !save?.leadId) return;
    setKept("Keeping…");
    const fd = new FormData();
    fd.set("leadId", save.leadId);
    fd.set("kind", "model");
    const res = await engine.current!.model().then((blob) => {
      fd.set("file", new File([blob], `${name}.glb`));
      return addDesignFile(undefined, fd);
    }).catch(() => ({ error: "Not kept. Try again." }) as const);
    setKept(res && "error" in res && res.error ? res.error : "Kept with the job");
    setTimeout(() => setKept(null), 5_000);
  }

  function keys(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 10 : 50;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if ((e.metaKey || e.ctrlKey) && e.key === "z") undo();
    else if (!selected || locked) return;
    else if (by && item) setItem(item.id, { x: item.x + by[0], z: item.z + by[1] });
    else if (by && unit) setUnit(unit.id, { x: Math.max(0, unit.x + (by[0] || by[1])) });
    else if (e.key === "r" && item) setItem(item.id, { turn: (item.turn + 45) % 360 });
    else if (e.key === "Delete" || e.key === "Backspace") remove(selected);
    else return;
    e.preventDefault();
  }

  return (
    <div>
      {save && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="sr-only">{name}</h1>
          <input aria-label={t("Room name")} value={name} maxLength={120} disabled={locked} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-transparent text-2xl font-semibold tracking-tight hover:bg-black/5 md:text-3xl" />
          <span role="status" className={cx("text-sm", saving.error ? "text-red-700" : "text-neutral-600")}>{t(locked ? "Chosen by the client" : (saving.error ?? saving.text))}</span>
        </div>
      )}
      <div ref={stage} className="room-stage grid items-start gap-4 lg:grid-cols-[1fr_21rem]">
        <div className="relative h-[56vh] min-h-80 overflow-hidden rounded-3xl bg-linear-to-b from-neutral-200/70 to-neutral-300/60 lg:h-[42rem]">
          <canvas ref={canvas} tabIndex={0} onKeyDown={keys} aria-label={t("3D view of the room. Select something, then use the arrow keys to move it, R to turn it and Delete to remove it. Everything is also in the list beside it.")} role="img" className="block h-full w-full touch-none rounded-3xl" />
          {ready !== "yes" && <p className="absolute inset-0 grid place-items-center p-8 text-center text-neutral-700">{t(ready === "no" ? "This browser can't show 3D. Everything else on the page still works." : "Opening the room…")}</p>}
          <div className="absolute start-3 top-3 flex flex-wrap gap-1.5 text-sm">
            {([["corner", "Overview"], ["inside", "Stand inside"], ["front", "Front"], ["top", "Plan"]] as const).map(([v, label]) => <Chip key={v} onClick={() => camera(v)}>{t(label)}</Chip>)}
            {rooms.length > 1 && (
              <select aria-label={t("Walk into a room")} value="" onChange={(e) => { const z = rooms.find((x) => x.name === e.target.value); if (z) engine.current?.enter(z); }} className="press max-w-44 rounded-full bg-white/90 px-3 py-1.5 font-medium text-neutral-900 shadow-card backdrop-blur hover:bg-white">
                <option value="">{t("Walk into a room")}</option>
                {rooms.map((z) => <option key={z.name} value={z.name}>{named(t, z.name)}</option>)}
              </select>
            )}
          </div>
          <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 text-sm">
            <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              <Chip on={look.evening} onClick={() => setLook({ ...look, evening: !look.evening })}>{t("Evening")}</Chip>
              {!!data.partitions?.length && <Chip on={look.tall} onClick={() => setLook({ ...look, tall: !look.tall })}>{t("Full walls")}</Chip>}
              {data.units.length > 0 && <Chip on={look.open} onClick={() => setLook({ ...look, open: !look.open })}>{t("Open doors")}</Chip>}
              {data.units.length > 0 && !token && <Chip on={look.apart} onClick={() => setLook({ ...look, apart: !look.apart })}>{t("Take apart")}</Chip>}
              <Chip onClick={() => download(engine.current?.picture(), `${name}.jpg`)}>{t("Save picture")}</Chip>
              {save && ready === "yes" && <Chip onClick={async () => { const blob = await engine.current!.model(); const url = URL.createObjectURL(blob); download(url, `${name}.glb`); setTimeout(() => URL.revokeObjectURL(url), 5_000); }}>{t("3D file")}</Chip>}
              {save?.leadId && ready === "yes" && <Chip onClick={keep}>{t(kept ?? "Keep with the job")}</Chip>}
              {!locked && past.length > 0 && <Chip onClick={undo}>{t("Undo")}</Chip>}
              {save && <Chip onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())?.catch(() => {})}>{t("Present")}</Chip>}
            </div>
            <p className="shrink-0 rounded-2xl bg-white/90 px-4 py-2 text-end shadow-card backdrop-blur" aria-live="polite">
              <span className="block text-xl font-semibold tracking-tight tabular-nums">{moneyShort(priced.priceFils)}</span>
              <span className="text-xs text-neutral-600">{t("estimate before VAT")}</span>
            </p>
          </div>
        </div>

        <aside aria-label={t("Room tools")} className="flex max-h-[80vh] flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card lg:h-[42rem] lg:max-h-none">
          {unit || item ? (
            <div className="overflow-y-auto p-5">
              <button type="button" onClick={() => setSelected(null)} className="press mb-3 text-sm text-neutral-600 hover:text-neutral-900">{speaks.back} {t("Whole room")}</button>
              {unit && <UnitPanel key={unit.id} u={unit} data={data} mats={view.mats} locked={locked} price={priced.lines.find((l) => l.key === unit.id)?.priceFils} set={(p) => setUnit(unit.id, p)} client={!!token} all={data.units.length > 1 ? () => change({ ...data, units: data.units.map((u) => ({ ...u, finish: unit.finish })) }) : undefined} />}
              {item && <ItemPanel key={item.id} i={item} mats={view.mats} uplift={upliftOf(item, mats)} locked={locked} price={item.productId ? prices[item.productId]?.priceFils : undefined} set={(p) => setItem(item.id, p)} swaps={item.productId ? alts[item.productId] : undefined} onSwap={(a) => setItem(item.id, replaceItem(data, item, a))} all={() => change({ ...data, items: data.items.map((i) => (SHAPES[i.shape]?.takes === SHAPES[item.shape]?.takes ? { ...i, finish: item.finish } : i)) })} />}
              {!locked && (
                <div className="mt-6 flex gap-2 border-t border-neutral-200 pt-4">
                  <Button type="button" variant="secondary" onClick={() => copy(selected!)}>{t("Copy")}</Button>
                  <Button type="button" variant="danger" onClick={() => remove(selected!)}>{t("Remove")}</Button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div role="tablist" aria-label={t("Room")} className="m-3 mb-0 grid grid-cols-4 rounded-xl bg-neutral-100 p-1 text-sm font-medium">
                {([["add", "Add"], ["looks", "Looks"], ["surfaces", "Surfaces"], ["list", "Pieces"]] as const).map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("press rounded-lg px-1 py-1.5", tab === k && "bg-white shadow-card")}>{t(label)}</button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4" tabIndex={0} role="tabpanel" aria-label={t(({ add: "Add", looks: "Looks", surfaces: "Surfaces", list: "Pieces" } as const)[tab])}>
                {tab === "add" && (locked ? <p className="text-sm text-neutral-600">{t("This room has been chosen. Make a copy to change it.")}</p> : (
                  <Tray
                    has={data.items.flatMap((i) => i.productId ?? [])}
                    categories={categories}
                    token={token}
                    onItem={(p) => {
                      const i = newItem(data, { id: p.id, name: p.name, shape: p.shape, w: p.w, d: p.d, h: p.h }, startingFinish(p, data, mats));
                      setAdded({ ...added, [p.id]: { costFils: 0, priceFils: p.priceFils } });
                      change({ ...data, items: [...data.items, i] });
                      setSelected(i.id);
                    }}
                    onUnit={(kind) => {
                      const first = view.mats.find((m) => (FITS.cabinet as string[]).includes(m.kind) && m.pattern === "wood" && m.status === "available");
                      const u = newUnit(data, kind, "back", data.units.length ? {} : { finish: first?.id ?? null });
                      change({ ...data, units: [...data.units, u] });
                      setSelected(u.id);
                    }}
                  />
                ))}
                {tab === "looks" && <LooksPanel room={{ data: settled, mats, rates, prices, alts }} start={sale?.level ?? "mid"} first={sale?.looks ?? NO_LOOKS} locked={locked} change={change} />}
                {tab === "surfaces" && <Surfaces data={data} mats={view.mats} locked={locked} change={change} client={!!token} tools={tools} />}
                {tab === "list" && (
                  <ul className="divide-y divide-neutral-100 text-sm">
                    {[...data.units, ...data.items].map((x) => (
                      <li key={x.id}>
                        <button type="button" onClick={() => setSelected(x.id)} className="press flex w-full items-center gap-3 py-2.5 text-start hover:bg-neutral-50">
                          <span aria-hidden className="h-8 w-8 shrink-0 rounded-lg border border-black/10" style={x.finish && mats[x.finish] ? swatch(mats[x.finish]) : { background: "shape" in x ? SHAPES[x.shape]?.colour : "#c9b79c" }} />
                          <span className="min-w-0"><span className="block truncate font-medium"><bdi>{named(t, x.label)}</bdi></span><span className="block text-xs text-neutral-600"><bdi dir="ltr">{x.w} × {x.d} × {x.h}</bdi> {t("mm")}</span></span>
                        </button>
                      </li>
                    ))}
                    {data.units.length + data.items.length === 0 && <li className="py-6 text-center text-neutral-600">{t("Nothing yet. Add something from the first tab.")}</li>}
                  </ul>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {!!data.zones?.length && (
        <p className="mt-4 text-sm text-neutral-700">
          {t("{n} m², {m} seats.", { n: facts.sqm.toFixed(0), m: facts.seats })} {inLine(facts.zones.map((z) => `${named(t, z.name)} ${t("{n} m²", { n: z.sqm.toFixed(0) })}`))}{save && <> · <a href={`/experience/plan?room=${save.id}`} className="font-medium underline underline-offset-4">{t("Plan it again with other rooms or sizes")}</a></>}
        </p>
      )}
      {gone.map((m) => (
        <div key={m.id} role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <span className="flex-1"><strong><bdi>{m.name}</bdi></strong> {t("({a}) is not available right now.", { a: `${m.vendor} ${m.code}` })}{!locked && ` ${t("Closest you can have:")}`}</span>
          {!locked && alternatives(m, view.mats).map((a) => (
            <button key={a.id} type="button" onClick={() => change(swapMaterial(data, m.id, a.id))} className="press flex items-center gap-2 rounded-full bg-white py-1 ps-1 pe-3 font-medium text-neutral-900 shadow-card">
              <span aria-hidden className="h-6 w-6 rounded-full border border-black/10" style={swatch(a)} /> <bdi>{a.name}</bdi>
            </button>
          ))}
        </div>
      ))}
      {!token && issues.length > 0 && <div className="mt-4"><Alert kind="error">{issues.map((p) => t(p.says, Object.fromEntries(Object.entries(p.put).map(([k, v]) => [k, typeof v === "string" ? named(t, v) : v])))).join(". ")}.</Alert></div>}
      {footer?.({ data, total: priced.priceFils, blocked: gone.length > 0 })}
      {sale && <SalePanel room={{ data: settled, mats, rates, prices, alts }} sale={sale} lines={priced.lines} parts={parts} total={priced.priceFils} locked={locked} change={change} />}
      {save && <Workshop data={settled} mats={mats} priced={priced} rates={rates} costs={save.costs} name={name} setRates={save.rates && !locked ? setRates : undefined} setData={locked ? undefined : (d) => change(d)} />}
    </div>
  );
}

const Chip = ({ on, ...p }: { on?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} className={cx("press rounded-full px-3 py-1.5 font-medium shadow-card backdrop-blur", on ? "bg-neutral-900 text-white" : "bg-white/90 text-neutral-900 hover:bg-white")} {...p} />
);

function download(url: string | undefined, file: string) {
  if (!url) return;
  const a = document.createElement("a");
  a.href = url;
  a.download = file.replace(/[\\/:*?"<>|]/g, "-");
  a.click();
}

/** Cabinets click against each other and the ends of the wall. */
function snap(d: RoomData, u: Unit, x: number) {
  const end = wallLength(u.wall, d.room);
  const edges = [0, end - u.w, ...d.units.filter((o) => o.id !== u.id && o.wall === u.wall).flatMap((o) => [o.x + o.w, o.x - u.w])];
  const near = edges.sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
  return Math.max(0, Math.min(Math.max(0, end - u.w), Math.abs(near - x) < 70 ? near : Math.round(x / 10) * 10));
}

/** New furniture picks up a finish already in the room, so it belongs from the start. */
function startingFinish(p: Showcase, d: RoomData, mats: Mats): Partial<Item> {
  const takes = SHAPES[p.shape]?.takes;
  const kinds = takes ? (FITS[takes] as string[]) : [];
  return { finish: [...d.items, ...d.units].map((x) => x.finish).find((f) => f && mats[f] && mats[f].status !== "unavailable" && kinds.includes(mats[f].kind)) ?? null };
}

/** Saves a moment after the last change. */
function useAutosave(save: Props["save"], value: { name: string; data: RoomData; rates: MakingRates }, on: boolean) {
  const [state, setState] = useState<{ text: string; error?: string }>({ text: "Saved" });
  const json = JSON.stringify(value);
  const ref = useRef({ seen: save?.seen ?? "", saved: json, busy: false, dead: false });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const r = ref.current;
    if (!on || !save || r.dead || json === r.saved) return;
    const t = setTimeout(async () => {
      if (r.busy) return;
      r.busy = true;
      setState({ text: "Saving…" });
      const res = await saveRoom(save.id, r.seen, save.rates ? value : { name: value.name, data: value.data }).catch(() => null);
      r.busy = false;
      if (!res) {
        setState({ text: "", error: "Not saved: no connection. Trying again…" });
        setTimeout(() => setAgain((n) => n + 1), 4_000);
        return;
      }
      if ("error" in res) {
        r.dead = !!res.over;
        return setState({ text: "", error: res.error });
      }
      Object.assign(r, { seen: res.seen, saved: json });
      setState({ text: "Saved" });
      setAgain((n) => n + 1);
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- json stands for value
  }, [json, on, again]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (on && !ref.current.dead && ref.current.saved !== json) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [json, on]);
  return state;
}

// Panels -------------------------------------------------------------------------

export function MaterialPicker({ label, surface, mats, value, onPick, locked, extra }: { label: string; surface: Surface; mats: Mat[]; value: string | null; onPick: (id: string | null) => void; locked?: boolean; extra?: string }) {
  const speaks = useTongue(), { t } = speaks;
  const [vendor, setVendor] = useState("");
  const [kind, setKind] = useState("");
  const [level, setLevel] = useState<Level | "">("");
  const [like, setLike] = useState("");
  const [q, setQ] = useState("");
  const all = useMemo(() => mats.filter((m) => (FITS[surface] as string[]).includes(m.kind)), [mats, surface]);
  const levels = useMemo(() => levelsOf(mats, surface), [mats, surface]);
  const has = [...new Set(all.map((m) => m.kind))];
  const vendors = [...new Set(all.map((m) => m.vendor))];
  const found = all.filter((m) => (!vendor || m.vendor === vendor) && (!kind || m.kind === kind) && (!level || levels.get(m.id) === level) && `${m.name} ${m.code}`.toLowerCase().includes(q.toLowerCase()));
  if (like) found.sort((a, b) => distance({ colour: like, pattern: a.pattern } as Mat, a) - distance({ colour: like, pattern: b.pattern } as Mat, b));
  const now = all.find((m) => m.id === value);
  return (
    <fieldset disabled={locked} className="text-sm">
      <legend className="mb-1 font-medium">{label}</legend>
      <p className="mb-2 text-neutral-600">{now ? <><bdi>{now.name}</bdi><span className="block text-xs">{speaks.list([`${now.vendor} ${now.code}`, (speaks.lang === "ar" ? levelIn(t, levels.get(now.id) ?? "mid") : LEVEL_LABEL[levels.get(now.id) ?? "mid"].toLowerCase()), lowIn(speaks, availabilityIn(t, now)), now.left != null && t("{n} sqm in stock", { n: now.left })])}</span></> : t(extra ?? "Standard finish")}</p>
      {all.length > 12 && (
        <div className="mb-2 grid grid-cols-2 gap-2">
          <select aria-label={`${label}: ${t("Price level")}`} value={level} onChange={(e) => setLevel(e.target.value as Level | "")} className="chevron rounded-lg border border-neutral-300 bg-white py-1.5 ps-2.5">
            <option value="">{t("Any price")}</option>{LEVELS.map((l) => <option key={l} value={l}>{levelIn(t, l)}</option>)}
          </select>
          {has.length > 1 && (
            <select aria-label={`${label}: ${t("Type")}`} value={kind} onChange={(e) => setKind(e.target.value)} className="chevron rounded-lg border border-neutral-300 bg-white py-1.5 ps-2.5">
              <option value="">{t("All types")}</option>{has.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}
            </select>
          )}
          <label className="col-span-2 flex items-center gap-2">{t("Match a colour")} <input type="color" value={like || "#c9b79c"} onChange={(e) => setLike(e.target.value)} className="h-7 w-10 cursor-pointer rounded border border-neutral-300" />{like && <button type="button" onClick={() => setLike("")} className="underline">{t("Clear")}</button>}</label>
        </div>
      )}
      {vendors.length > 1 && (
        <select aria-label={`${label}: ${t("Vendor")}`} value={vendor} onChange={(e) => setVendor(e.target.value)} className="chevron mb-2 w-full rounded-lg border border-neutral-300 bg-white py-1.5 ps-2.5">
          <option value="">{t("All vendors")}</option>{vendors.map((v) => <option key={v}>{v}</option>)}
        </select>
      )}
      {all.length > 40 && <input type="search" aria-label={`${label}: ${t("Search")}`} placeholder={t("Search name or code")} value={q} onChange={(e) => setQ(e.target.value)} className={cx(input, "mb-2")} />}
      <div className="grid grid-cols-6 gap-2">
        {found.slice(0, 240).map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={m.status === "unavailable"}
            aria-pressed={m.id === value}
            aria-label={`${m.name}, ${m.vendor}, ${availabilityIn(t, m)}`}
            title={`${m.name} · ${m.vendor} ${m.code} · ${availabilityIn(t, m)}`}
            onClick={() => onPick(m.id)}
            className={cx("press relative aspect-square rounded-xl border border-black/10 disabled:opacity-25", m.id === value && "ring-2 ring-neutral-900 ring-offset-2 ring-offset-white")}
            style={swatch(m)}
          >
            {m.status === "order" && <span aria-hidden className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500" />}
          </button>
        ))}
      </div>
      {found.length > 240 && <p className="mt-2 text-xs text-neutral-600">{t("Showing 240 of {n}. Narrow it down above.", { n: found.length })}</p>}
      {found.some((m) => m.status !== "available") && <p className="mt-2 text-xs text-neutral-600">{t("Orange dot: made to order. Faded: not available.")}</p>}
      {extra && value && <button type="button" onClick={() => onPick(null)} className="mt-2 underline">{t(extra)}</button>}
    </fieldset>
  );
}

/** A number that applies when you leave the field, so typing 1800 doesn't pass through 1. */
function Size({ label, value, min, max, set, locked }: { label: string; value: number; min: number; max: number; set: (n: number) => void; locked?: boolean }) {
  const [text, setText] = useState(String(value));
  const [was, setWas] = useState(value);
  if (was !== value) {
    setWas(value);
    setText(String(value));
  }
  const apply = () => {
    const n = Math.round(Number(text));
    if (!Number.isFinite(n) || !text.trim()) return setText(String(value));
    const ok = Math.max(min, Math.min(max, n));
    setText(String(ok));
    if (ok !== value) set(ok);
  };
  return (
    <label className="text-xs text-neutral-600">
      {label}
      <input inputMode="numeric" disabled={locked} value={text} onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === "Enter" && apply()} className={cx(input, "mt-0.5 text-neutral-900")} />
    </label>
  );
}

function UnitPanel({ u, data, mats, set, price, locked, client, all }: { all?: () => void; u: Unit; data: RoomData; mats: Mat[]; set: (p: Partial<Unit>) => void; price?: number; locked: boolean; client: boolean }) {
  const t = useSay();
  const select = "chevron mt-0.5 w-full rounded-lg border border-neutral-300 bg-white py-1.5 ps-2.5 text-sm text-neutral-900";
  return (
    <div className="space-y-5">
      <div>
        <input aria-label={t("Name")} value={u.label} maxLength={120} disabled={locked || client} onChange={(e) => e.target.value && set({ label: e.target.value })} className="w-full rounded bg-transparent text-xl font-semibold tracking-tight" />
        <p className="text-sm text-neutral-600">{t(UNIT_LABEL[u.kind])} · {t("Made to measure")}</p>
        {price != null && <p className="mt-1 text-lg font-semibold tabular-nums">{moneyShort(price)}</p>}
      </div>
      <MaterialPicker label={t("Finish")} surface="cabinet" mats={mats} value={u.finish} onPick={(finish) => set({ finish })} locked={locked} />
      {all && u.finish && !locked && <button type="button" onClick={all} className="text-sm font-medium underline underline-offset-4">{t("Use on every cabinet")}</button>}
      <div className="grid grid-cols-3 gap-2">
        <Size label={t("Width")} value={u.w} min={LIMITS.w[0]} max={LIMITS.w[1]} set={(w) => set({ w })} locked={locked} />
        <Size label={t("Height")} value={u.h} min={LIMITS.h[0]} max={Math.min(LIMITS.h[1], data.room.h)} set={(h) => set({ h })} locked={locked} />
        <Size label={t("Depth")} value={u.d} min={LIMITS.d[0]} max={LIMITS.d[1]} set={(d) => set({ d })} locked={locked} />
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs text-neutral-600">
        {u.kind !== "desk" && <label>{t("Front")}<select disabled={locked} value={u.front} onChange={(e) => set({ front: e.target.value as Unit["front"], fronts: 0 })} className={select}>{FRONTS.map((f) => <option key={f} value={f}>{t(f === "open" ? "No doors" : f === "doors" ? "Doors" : "Drawers")}</option>)}</select></label>}
        {u.front !== "open" && <label>{t("How many")}<select disabled={locked} value={u.fronts} onChange={(e) => set({ fronts: Number(e.target.value) })} className={select}><option value={0}>{t("Automatic")}</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{t("{n} per section", { n })}</option>)}</select></label>}
        {u.front !== "drawers" && <label>{t("Shelves")}<select disabled={locked} value={u.shelves} onChange={(e) => set({ shelves: Number(e.target.value) })} className={select}>{Array.from({ length: 13 }, (_, n) => <option key={n}>{n}</option>)}</select></label>}
        <label>{t("Where")}<select disabled={locked} value={u.wall} onChange={(e) => { const wall = e.target.value as Unit["wall"]; set({ wall, x: freeX(data, { ...u, wall }) }); }} className={select}>{WALLS.map((w) => <option key={w} value={w}>{t(WALL_LABEL[w])}</option>)}</select></label>
        <Size label={t("From the corner")} value={u.x} min={0} max={30_000} set={(x) => set({ x })} locked={locked} />
      </div>
    </div>
  );
}

const EXTRA: Record<Extra, [label: string, surface: Surface]> = { cushion: ["Seat and back cushions", "soft"], second: ["Throws and accents", "soft"], legs: ["Legs and frame", "legs"] };
function ItemPanel({ i, mats, uplift, set, price, locked, swaps = [], onSwap, all }: { swaps?: Alt[]; onSwap: (a: Alt) => void; all: () => void; i: Item; mats: Mat[]; uplift: number; set: (p: Partial<Item>) => void; price?: number; locked: boolean }) {
  const t = useSay();
  const takes = SHAPES[i.shape]?.takes;
  const [about, setAbout] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold leading-tight tracking-tight"><bdi>{named(t, i.label)}</bdi></h2>
        <p className="mt-1 text-sm text-neutral-600"><bdi dir="ltr">{i.w} × {i.d} × {i.h}</bdi> {t("mm")}</p>
        {price != null && <p className="mt-1 text-lg font-semibold tabular-nums">{moneyShort(withFinish(price, uplift))}</p>}
        {about && <p className="mt-2 text-sm" dir="auto">{about}</p>}
        {!about && i.productId && <button type="button" onClick={async () => setAbout((await browseProducts({ q: i.label }).catch(() => ({ rows: [] }))).rows.find((r) => r.id === i.productId)?.description ?? t("No description yet."))} className="mt-1 text-sm underline">{t("About this piece")}</button>}
      </div>
      {takes && <MaterialPicker label={t(takes === "soft" ? "Fabric or leather" : takes === "metal" ? "Metal" : "Finish")} surface={takes} mats={mats} value={i.finish} onPick={(finish) => set({ finish })} locked={locked} extra="Standard finish" />}
      {takes && i.finish && !locked && <button type="button" onClick={all} className="text-sm font-medium underline underline-offset-4">{t(takes === "soft" ? "Use on all upholstery in the room" : takes === "metal" ? "Use on all metal in the room" : "Use on all wood in the room")}</button>}
      {extrasOf(i.shape).map((k) => (
        <details key={k} className="rounded-2xl bg-neutral-50 p-3">
          <summary className="text-sm font-medium"><span>{t(EXTRA[k][0])}{i.extras?.[k] && <span className="block font-normal text-neutral-600"><bdi>{mats.find((m) => m.id === i.extras?.[k])?.name}</bdi></span>}</span></summary>
          <div className="mt-3"><MaterialPicker label={t(EXTRA[k][0])} surface={EXTRA[k][1]} mats={mats} value={i.extras?.[k] ?? null} onPick={(id) => set({ extras: { ...i.extras, [k]: id } })} locked={locked} extra={k === "legs" ? "As it comes" : "Same as the rest"} /></div>
        </details>
      ))}
      {swaps.length > 1 && !locked && (
        <div>
          <h3 className="mb-1 text-sm font-medium">{t("Same size, other prices")}</h3>
          <ul className="max-h-56 divide-y divide-neutral-100 overflow-y-auto text-sm">
            {[...swaps].sort((a, b) => a.priceFils - b.priceFils).map((a) => (
              <li key={a.id}><button type="button" aria-pressed={a.id === i.productId} onClick={() => onSwap(a)} className={cx("press flex w-full items-baseline justify-between gap-3 py-2 text-start hover:bg-neutral-50", a.id === i.productId && "font-semibold")}><span><bdi>{a.name}</bdi><span className="block text-xs font-normal text-neutral-600">{a.left ? t("{qty} in stock", { qty: a.left }) : t("To order")}</span></span><span className="tabular-nums">{moneyShort(a.priceFils)}</span></button></li>
            ))}
          </ul>
        </div>
      )}
      <fieldset disabled={locked}>
        <legend className="mb-1 text-sm font-medium">{t("Turn")}</legend>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => set({ turn: (i.turn - 45) % 360 })}>↺ {t("Left")}</Button>
          <Button type="button" variant="secondary" onClick={() => set({ turn: (i.turn + 45) % 360 })}>{t("Right")} ↻</Button>
        </div>
      </fieldset>
      <div className="grid grid-cols-3 gap-2">
        <Size label={t("From left")} value={i.x} min={0} max={30_000} set={(x) => set({ x })} locked={locked} />
        <Size label={t("From back")} value={i.z} min={0} max={30_000} set={(z) => set({ z })} locked={locked} />
        <Size label={t("Off the floor")} value={i.y} min={0} max={6_000} set={(y) => set({ y })} locked={locked} />
      </div>
    </div>
  );
}

function Surfaces({ data, mats, change, locked, client, tools }: { tools: PartTools; data: RoomData; mats: Mat[]; change: (d: RoomData) => void; locked: boolean; client: boolean }) {
  const t = useSay();
  const room = (patch: Partial<RoomData["room"]>) => {
    const r = { ...data.room, ...patch };
    change({ ...data, room: r, items: data.items.map((i) => ({ ...i, ...keepInside(i, r) })) });
  };
  return (
    <div className="space-y-6">
      <MaterialPicker label={t("Floor")} surface="floor" mats={mats} value={data.floor} onPick={(floor) => change({ ...data, floor })} locked={locked} />
      <TilingPicker where="floor" data={data} mat={mats.find((m) => m.id === data.floor)} change={change} tools={tools} />
      <MaterialPicker label={t("Walls")} surface="walls" mats={mats} value={data.walls} onPick={(walls) => change({ ...data, walls })} locked={locked} />
      <TilingPicker where="walls" data={data} mat={mats.find((m) => m.id === data.walls)} change={change} tools={tools} />
      <MaterialPicker label={t("Ceiling")} surface="ceiling" mats={mats} value={data.ceiling ?? null} onPick={(ceiling) => change({ ...data, ceiling })} locked={locked} extra="Painted white" />
      {data.units.some((u) => u.kind === "base") && <MaterialPicker label={t("Worktop")} surface="worktop" mats={mats} value={data.worktop} onPick={(worktop) => change({ ...data, worktop })} locked={locked} extra="No worktop" />}
      {data.units.length > 0 && <PartPicker kind="handle" value={data.parts?.handle ?? null} onPick={(handle) => change({ ...data, parts: { ...data.parts, handle } })} tools={tools} none="Standard handles" />}
      <PartPicker kind="skirting" value={data.parts?.skirting ?? null} onPick={(skirting) => change({ ...data, parts: { ...data.parts, skirting } })} tools={tools} none="No skirting" />
      <PartPicker kind="cornice" value={data.parts?.cornice ?? null} onPick={(cornice) => change({ ...data, parts: { ...data.parts, cornice } })} tools={tools} none="No cornice" />
      {!client && (
        <>
          {data.units.length > 0 && <MaterialPicker label={t("Inside the cabinets")} surface="cabinet" mats={mats} value={data.carcass} onPick={(carcass) => change({ ...data, carcass })} locked={locked} extra="White board" />}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={locked} checked={data.priceFinishes} onChange={(e) => change({ ...data, priceFinishes: e.target.checked })} /> {t("Include floor, walls and ceiling in the price")}</label>
          <div className={cx("grid grid-cols-3 gap-2", !!data.partitions?.length && "hidden")}>
            <Size label={t("Room width")} value={data.room.w} min={1_500} max={30_000} set={(w) => room({ w })} locked={locked} />
            <Size label={t("Room depth")} value={data.room.d} min={1_500} max={30_000} set={(d) => room({ d })} locked={locked} />
            <Size label={t("Height")} value={data.room.h} min={2_000} max={6_000} set={(h) => room({ h })} locked={locked} />
          </div>
        </>
      )}
    </div>
  );
}

const TOGETHER = "\0together";
function Tray({ categories, token, has, onItem, onUnit }: { categories: Props["categories"]; has: string[]; token?: string; onItem: (p: Showcase) => void; onUnit: (k: Unit["kind"]) => void }) {
  const t = useSay();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState(has.length ? TOGETHER : (categories[0]?.name ?? ""));
  const together = !q && category === TOGETHER;
  const inRoom = together ? [...new Set(has)].join() : "";
  const [max, setMax] = useState("");
  const [stocked, setStocked] = useState(false);
  const maxAed = Number(max) || 0;
  const [page, setPage] = useState(1);
  const [got, setGot] = useState<{ rows: Showcase[]; more: boolean }>({ rows: [], more: false });
  const [pending, start] = useTransition();
  useEffect(() => {
    let old = false;
    const wait = setTimeout(() => {
      start(async () => {
        const r = await (together ? goesInRoom(inRoom.split(",").filter(Boolean), token).then((rows) => ({ rows, more: false })) : browseProducts({ q, category: category === TOGETHER ? "" : category, page, maxAed, stocked }, token)).catch(() => ({ rows: [], more: false }));
        if (!old) setGot((g) => ({ rows: page > 1 ? [...g.rows, ...r.rows] : r.rows, more: r.more }));
      });
    }, q || maxAed ? 200 : 0);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [q, category, page, token, together, inRoom, maxAed, stocked]);
  return (
    <div className="space-y-4 text-sm">
      <div className="grid gap-2">
        <input type="search" aria-label={t("Search furniture")} placeholder={t("Search furniture")} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={cx(input, "py-2")} />
        <select aria-label={t("Category")} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="chevron rounded-lg border border-neutral-300 bg-white py-2 ps-2.5">
          <option value={TOGETHER}>{t("Goes with this room")}</option><option value="">{t("All categories")}</option>{categories.map((c) => <option key={c.name} value={c.name}>{t(c.name)} ({c.count})</option>)}
        </select>
        {!together && (
          <div className="flex items-center gap-3">
            <input inputMode="numeric" aria-label={t("Highest price in AED")} placeholder={t("Up to AED")} value={max} onChange={(e) => { setMax(e.target.value.replace(/\D/g, "")); setPage(1); }} className={cx(input, "min-w-0 flex-1")} />
            <label className="flex shrink-0 items-center gap-2"><input type="checkbox" checked={stocked} onChange={(e) => { setStocked(e.target.checked); setPage(1); }} /> {t("In stock")}</label>
          </div>
        )}
      </div>
      {!q && (
        <div>
          <h2 className="mb-2 font-medium">{t("Made to measure")}</h2>
          <div className="grid grid-cols-2 gap-2">{UNIT_KINDS.map((k) => <button key={k} type="button" onClick={() => onUnit(k)} className="press rounded-xl bg-neutral-100 px-3 py-2.5 text-start font-medium hover:bg-neutral-200">{t(UNIT_LABEL[k])}</button>)}</div>
        </div>
      )}
      <ul className="grid grid-cols-2 gap-2" aria-busy={pending}>
        {got.rows.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onItem(p)} title={p.description ?? undefined} className="lift h-full w-full overflow-hidden rounded-xl border border-black/5 bg-white text-start shadow-card">
              <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-24" />
              <span className="block p-2.5"><span className="block text-xs font-medium leading-snug"><bdi>{p.name}</bdi></span><span className="mt-1 block text-xs tabular-nums text-neutral-600">{moneyShort(p.priceFils)}{p.inStock && ` · ${t("In stock")}`}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {!pending && got.rows.length === 0 && <p className="py-4 text-center text-neutral-600">{t(together ? "Add a piece and the matching ones show here." : "Nothing matches.")}</p>}
      {got.more && <Button type="button" variant="secondary" disabled={pending} onClick={() => setPage(page + 1)} className="w-full justify-center">{t("Show more")}</Button>}
    </div>
  );
}

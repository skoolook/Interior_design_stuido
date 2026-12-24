"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { createRoom } from "@/app/actions/rooms";
import { priceRoom, usedMaterials } from "@/lib/cabinet";
import { LEVELS, LEVEL_LABEL, LOOKS, LOOK_KEYS, applyLook, finisher, type Level, type LookKey } from "@/lib/levels";
import { availabilityText, type Mats } from "@/lib/materials";
import { DIVIDERS, ROOMS, SPACES, SPACE_KEYS, SPACE_OF, briefFor, planFacts, planSpace, spaceInfo, type Brief, type Dividers, type RoomKind, type SpaceKind } from "@/lib/planner";
import { moneyShort } from "@/lib/procurement";
import type { plannerKit } from "@/lib/room-service";
import { ActionForm } from "@/components/action-form";
import { UAE_UNITS } from "@/lib/uae";
import { MeasurePlan } from "./measure-plan";
import { Plan } from "@/components/room/plan";
import { RoomView } from "@/components/room/room-view";
import { swatch } from "@/components/room/swatch";
import { Alert, Card, Field, Input, Select, cx } from "@/components/ui";

type Kit = Awaited<ReturnType<typeof plannerKit>>;
type Props = { kit: Kit; first: Brief; look: LookKey; level: Level; looks: LookKey[]; leads: { id: string; label: string }[]; leadId: string; budgetAed: number | null; ask: string | null };
const pill = "press rounded-full border px-4 py-2 text-sm font-medium";
const on = (yes: boolean) => (yes ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100");

/** A few questions, and the space plans itself while they are answered. */
export function Planner({ kit, first, look: firstLook, level: firstLevel, looks, leads, leadId, budgetAed, ask }: Props) {
  const [b, setB] = useState(first);
  const [look, setLook] = useState(firstLook);
  const [level, setLevel] = useState(firstLevel);
  const [show, setShow] = useState<"3d" | "plan">("3d");
  const set = (patch: Partial<Brief>) => setB((v) => ({ ...v, ...patch }));
  const mats: Mats = useMemo(() => Object.fromEntries(kit.mats.map((m) => [m.id, m])), [kit.mats]);
  const find = useMemo(() => finisher(kit.mats), [kit.mats]);
  const asked = useDeferredValue(b);
  const { data: plain, missing } = useMemo(() => planSpace(asked, kit.pieces), [asked, kit.pieces]);
  const data = useMemo(() => (kit.mats.length ? applyLook(plain, LOOKS[look], level, find) : plain), [plain, look, level, find, kit.mats.length]);
  const facts = useMemo(() => planFacts(data), [data]);
  const total = useMemo(() => priceRoom(data, mats, kit.rates, kit.prices).priceFils, [data, mats, kit]);
  const used = useMemo(() => [...usedMaterials(data)].flatMap((id) => mats[id] ?? []), [data, mats]);
  const s = spaceInfo(b.kind);
  const kinds = Object.keys(s.rooms) as RoomKind[];
  const corner = !b.cut ? "none" : b.cut.round ? "round" : "square";

  const setKind = (kind: SpaceKind) => {
    const n = spaceInfo(kind);
    setB({ ...b, kind, style: Object.keys(n.styles)[0], rooms: { ...n.rooms }, w: n.size[0], d: n.size[1], cut: null });
  };
  const units = UAE_UNITS.filter((u) => SPACE_OF[u.segment] === b.kind);
  const setUnit = (name: string) => {
    const u = units.find((x) => x.name === name);
    if (u) { const n = briefFor(u.segment, u.sqft * 0.0929, u.style); setB({ ...n, h: b.h, entrance: b.entrance, rooms: { ...n.rooms, ...u.rooms } }); }
  };
  /** From the client's own drawing. */
  const setOutline = (w: number, d: number) => set({ w: Math.round(Math.min(30, Math.max(3, w)) * 1_000), d: Math.round(Math.min(30, Math.max(3, d)) * 1_000), cut: null });
  const setSize = (k: "w" | "d", metres: number) => {
    const v = Math.round(Math.min(30, Math.max(3, metres || 3)) * 1_000);
    const next = { ...b, [k]: v };
    // The missing corner never becomes larger than the floor allows.
    if (next.cut) next.cut = { ...next.cut, w: Math.min(next.cut.w, next.w * 0.5), d: Math.min(next.cut.d, next.d * 0.5) };
    setB(next);
  };
  const short = Object.entries(missing.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {})).map(([k, n]) => (n > 1 ? `${n} ${ROOMS[k as RoomKind].many.toLowerCase()}` : `1 ${ROOMS[k as RoomKind].label.toLowerCase()}`));

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[23rem_1fr]">
      <div className="order-2 space-y-4 lg:order-1">
        <Step n={1} title="What is the space for?">
          <div className="flex flex-wrap gap-2">{SPACE_KEYS.map((k) => <button key={k} type="button" aria-pressed={k === b.kind} onClick={() => k !== b.kind && setKind(k)} className={cx(pill, on(k === b.kind))}>{SPACES[k].label}</button>)}</div>
          {ask && b.kind === first.kind && <p className="mt-4 text-sm text-neutral-600">Ask them: {ask}</p>}
        </Step>
        <Step n={2} title="Which layout?">
          <div role="group" aria-label="Layout" className="grid gap-2">
            {Object.entries(s.styles).map(([k, v]) => (
              <button key={k} type="button" aria-pressed={k === b.style} onClick={() => set({ style: k, ...(k === "suite" && !b.rooms.bedroom && { rooms: { ...b.rooms, bedroom: 1 } }) })} className={cx("press rounded-2xl border p-4 text-left text-sm", on(k === b.style))}>
                <span className="block font-semibold">{v.label}</span><span className={k === b.style ? "text-neutral-300" : "text-neutral-600"}>{v.hint}</span>
              </button>
            ))}
          </div>
        </Step>
        <Step n={3} title="How big is it, and what shape?">
          {units.length > 0 && (
            <div role="group" aria-label="Common sizes in the UAE" className="mb-5">
              <p className="mb-2 text-sm">Common sizes in the UAE</p>
              <div className="flex flex-wrap gap-2">{units.map((u) => <button key={u.name} type="button" onClick={() => setUnit(u.name)} className="press rounded-2xl border border-neutral-300 bg-white px-3.5 py-2 text-left text-sm hover:bg-neutral-100"><span className="block font-medium">{u.name}</span><span className="text-neutral-600">{u.sqft.toLocaleString("en-US")} sq ft</span></button>)}</div>
            </div>
          )}
          <MeasurePlan onSize={setOutline} />
          <div className="grid grid-cols-3 gap-2">
            {([["w", "Width", b.w], ["d", "Depth", b.d]] as const).map(([k, label, v]) => <Metres key={k} label={label} value={v} min={3} max={30} onChange={(m) => setSize(k, m)} />)}
            <Metres label="Ceiling" value={b.h} min={2.4} max={6} onChange={(m) => set({ h: Math.round(m * 1_000) })} />
          </div>
          <p className="mt-2 text-sm text-neutral-600">In metres. That is {facts.sqm.toFixed(0)} m², or {Math.round(facts.sqm * 10.764).toLocaleString("en-US")} square feet.</p>
          <div role="group" aria-label="Shape" className="mt-4 flex flex-wrap gap-2">
            {([["none", "Rectangle"], ["square", "L-shaped"], ["round", "Rounded corner"]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={corner === k} onClick={() => set({ cut: k === "none" ? null : { side: b.cut?.side ?? "right", w: b.cut?.w ?? Math.round(b.w * 0.25), d: b.cut?.d ?? Math.round(b.d * 0.3), round: k === "round" } })} className={cx(pill, on(corner === k))}>{label}</button>)}
          </div>
          {b.cut && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              <label className="text-sm">Which corner<Select className="mt-1" value={b.cut.side} onChange={(e) => set({ cut: { ...b.cut!, side: e.target.value as "left" | "right" } })}><option value="left">Front left</option><option value="right">Front right</option></Select></label>
              <Metres label="Its width" value={b.cut.w} min={0.5} max={(b.w * 0.6) / 1_000} onChange={(m) => set({ cut: { ...b.cut!, w: Math.round(m * 1_000) } })} />
              <Metres label="Its depth" value={b.cut.d} min={0.5} max={(b.d * 0.6) / 1_000} onChange={(m) => set({ cut: { ...b.cut!, d: Math.round(m * 1_000) } })} />
            </div>
          )}
          <div role="group" aria-label="Entrance" className="mt-4"><p className="mb-2 text-sm">Entrance, in the front wall</p><div className="flex flex-wrap gap-2">{(["left", "middle", "right"] as const).map((e) => <button key={e} type="button" aria-pressed={b.entrance === e} onClick={() => set({ entrance: e })} className={cx(pill, on(b.entrance === e))}>{e[0].toUpperCase() + e.slice(1)}</button>)}</div></div>
        </Step>
        <Step n={4} title="Which rooms do they need?">
          <ul className="divide-y divide-neutral-200">
            {kinds.map((k) => {
              const n = b.rooms[k] ?? 0;
              const name = b.kind === "home" || b.kind === "hotel" ? (k === "washroom" ? "Bathrooms" : ROOMS[k].many) : ROOMS[k].many;
              const step = (by: number) => set({ rooms: { ...b.rooms, [k]: n + by } });
              return (
                <li key={k} className="flex items-center justify-between gap-3 py-2">
                  <span>{name}</span>
                  <span className="flex items-center gap-1">
                    <button type="button" disabled={n === 0} onClick={() => step(-1)} aria-label={`Fewer ${name.toLowerCase()}`} className="press grid h-10 w-10 place-items-center rounded-full bg-neutral-200 text-lg hover:bg-neutral-300 disabled:opacity-35">−</button>
                    <span aria-live="polite" aria-label={`${n} ${name.toLowerCase()}`} className="w-8 text-center font-semibold tabular-nums">{n}</span>
                    <button type="button" disabled={n >= ROOMS[k].max} onClick={() => step(1)} aria-label={`More ${name.toLowerCase()}`} className="press grid h-10 w-10 place-items-center rounded-full bg-neutral-200 text-lg hover:bg-neutral-300 disabled:opacity-35">+</button>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mb-2 mt-4 text-sm">Partitions between them</p>
          <div role="group" aria-label="Partitions" className="flex flex-wrap gap-2">
            {(Object.keys(DIVIDERS) as Dividers[]).map((k) => <button key={k} type="button" aria-pressed={b.dividers === k} onClick={() => set({ dividers: k })} className={cx(pill, on(b.dividers === k))}>{DIVIDERS[k]}</button>)}
          </div>
          <p className="mt-2 text-sm text-neutral-600">Washrooms, bedrooms, stores and kitchens for guests always get solid walls.</p>
          <label className="mt-4 flex items-center gap-3"><input type="checkbox" checked={b.curved} onChange={(e) => set({ curved: e.target.checked })} className="h-5 w-5 accent-neutral-900" />Curved walls and rounder furniture</label>
        </Step>
        <Step n={5} title="Colours and materials">
          <div role="group" aria-label="Look" className="flex flex-wrap gap-2">
            {[...looks, ...LOOK_KEYS.filter((k) => !looks.includes(k))].map((k) => <button key={k} type="button" aria-pressed={k === look} onClick={() => setLook(k)} className={cx("press flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-sm font-medium", on(k === look))}><span aria-hidden className="flex overflow-hidden rounded-full border border-black/10">{[LOOKS[k].floor, LOOKS[k].front, LOOKS[k].soft].map(([c], n) => <span key={n} className="h-6 w-3" style={{ background: c }} />)}</span>{LOOKS[k].label}</button>)}
          </div>
          <div role="group" aria-label="Price level" className="mt-4 flex flex-wrap gap-2">{LEVELS.map((l) => <button key={l} type="button" aria-pressed={l === level} onClick={() => setLevel(l)} className={cx(pill, on(l === level))}>{LEVEL_LABEL[l]}</button>)}</div>
        </Step>
      </div>

      <div className="order-1 min-w-0 space-y-4 lg:sticky lg:top-6 lg:order-2">
        <div className="flex gap-2">{([["3d", "In 3D"], ["plan", "Floor plan"]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={cx(pill, on(show === k))}>{label}</button>)}</div>
        {show === "3d" ? <RoomView data={data} mats={mats} className="h-[46vh] min-h-72 lg:h-[34rem]" fallback={<Plan data={data} mats={mats} />} /> : <div className="rounded-3xl bg-white p-4 shadow-card"><Plan data={data} mats={mats} className="max-h-[34rem]" /></div>}
        {short.length > 0 && <Alert kind="error">{b.w / 1_000} × {b.d / 1_000} m is too small for {short.join(" and ")} as well. Make the space bigger or take a room out.</Alert>}
        <Card className="p-5">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-sm [&_dt]:text-neutral-600">
            <div><dt>Floor area</dt><dd>{facts.sqm.toFixed(0)} m²</dd></div>
            <div><dt>Seats</dt><dd>{facts.seats}</dd></div>
            <div><dt>Free floor</dt><dd>{Math.round(facts.free * 100)}%</dd></div>
            <div><dt>Furniture and finishes</dt><dd>{moneyShort(total)}</dd></div>
          </dl>
          {budgetAed != null && budgetAed > 0 && <p className="mt-3 text-sm">{Math.round(total / budgetAed)}% of the client&apos;s budget of AED {budgetAed.toLocaleString("en-US")}.</p>}
          <p className="mt-3 text-sm text-neutral-600">Before VAT. Building work, air conditioning, power, water and approvals come on top.</p>
          <details className="mt-4 text-sm"><summary className="font-medium">Room by room</summary><ul className="mt-2 divide-y divide-neutral-200">{facts.zones.map((z) => <li key={z.name} className="flex justify-between gap-3 py-2"><span>{z.name}</span><span className="tabular-nums text-neutral-600">{z.sqm.toFixed(1)} m²{z.seats > 0 && `, ${z.seats} ${z.seats === 1 ? "seat" : "seats"}`}</span></li>)}</ul></details>
          {used.length > 0 && (
            <details className="mt-3 text-sm"><summary className="font-medium">Materials in this look</summary>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">{used.map((m) => <li key={m.id} className="flex items-center gap-3"><span aria-hidden className="h-11 w-11 shrink-0 rounded-xl border border-black/10" style={swatch(m)} /><span className="min-w-0"><span className="block truncate font-medium">{m.name}</span><span className="block text-neutral-600">{availabilityText(m)}</span></span></li>)}</ul>
            </details>
          )}
        </Card>
        <Card className="p-5">
          <ActionForm action={createRoom} hidden={{ scene: "empty", brief: JSON.stringify(b), look, level }} buttons={[{ label: "Open and furnish it" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Client"><Select name="leadId" defaultValue={leadId}><option value="">No client yet, just showing</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
              <Field label="Name"><Input name="name" maxLength={120} placeholder={s.label} /></Field>
            </div>
          </ActionForm>
          <p className="mt-3 text-sm text-neutral-600">Then change any piece, fabric or finish, share it with the client, and turn it into a quotation. A designer checks measurements, services and approvals before anything is built.</p>
        </Card>
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <Card className="p-5"><h2 className="mb-4 flex items-center gap-3 text-lg font-semibold tracking-tight"><span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-neutral-200 text-sm tabular-nums">{n}</span>{title}</h2>{children}</Card>;
}

/** Takes the number when the person is done typing, so "12" isn't read as "1" on the way. */
function Metres({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (metres: number) => void }) {
  const text = String(Math.round(value / 10) / 100);
  const done = (e: { currentTarget: HTMLInputElement }) => {
    const v = Number(e.currentTarget.value.replace(",", "."));
    const ok = Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(min, v)) : value / 1_000;
    e.currentTarget.value = String(Math.round(ok * 100) / 100);
    if (Math.round(ok * 1_000) !== value) onChange(ok);
  };
  return <label className="text-sm">{label}<Input key={text} inputMode="decimal" defaultValue={text} className="mt-1" onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(e); } }} /></label>;
}

"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { placeSet } from "@/app/actions/rooms";
import { priceRoom } from "@/lib/cabinet";
import { LEVELS, LEVEL_LABEL, LOOKS, LOOK_KEYS, applyLook, finisher, type Level, type LookKey } from "@/lib/levels";
import type { Mats } from "@/lib/materials";
import { spaceInfo } from "@/lib/planner";
import { moneyShort } from "@/lib/procurement";
import type { Kit } from "@/lib/room-service";
import { choice, counted, setInfo, setRoom, type SetKey } from "@/lib/sets";
import { ActionForm } from "@/components/action-form";
import { Plan } from "@/components/room/plan";
import { RoomView } from "@/components/room/room-view";
import { Card, Field, Input, Select, cx } from "@/components/ui";

const pill = "press rounded-full border px-4 py-2 text-sm font-medium";
const on = (yes: boolean) => (yes ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100");
type Option = { id: string; label: string };

/** One set: choose the type and the numbers, and it redraws, counts and prices itself. */
export function SetBuilder({ set, kit, leads, leadId, rooms, roomId, quotes }: { set: SetKey; kit: Kit; leads: Option[]; leadId: string; rooms: Option[]; roomId: string; quotes: boolean }) {
  const s = setInfo(set);
  const [c, setC] = useState(() => choice(set));
  const [look, setLook] = useState<LookKey>("oak");
  const [copies, setCopies] = useState(1);
  const [show, setShow] = useState<"3d" | "plan">("3d");
  const mats: Mats = useMemo(() => Object.fromEntries(kit.mats.map((m) => [m.id, m])), [kit.mats]);
  const find = useMemo(() => finisher(kit.mats), [kit.mats]);
  const asked = useDeferredValue(c);
  const { data, size } = useMemo(() => {
    const r = setRoom(asked, kit.pieces);
    return kit.mats.length ? { ...r, data: applyLook(r.data, LOOKS[look], asked.level, find) } : r;
  }, [asked, look, kit, find]);
  const priced = useMemo(() => priceRoom(data, mats, kit.rates, kit.prices), [data, mats, kit]);
  const each = useMemo(() => Object.fromEntries(LEVELS.map((level) => { const d = setRoom({ ...asked, level }, kit.pieces).data; return [level, priceRoom(kit.mats.length ? applyLook(d, LOOKS[look], level, find) : d, mats, kit.rates, kit.prices).priceFils]; })) as Record<Level, number>, [asked, look, kit, mats, find]);
  const pieces = counted(data).map((p) => ({ ...p, fils: priced.lines.filter((l) => l.productId === p.id).reduce((sum, l) => sum + Math.round(l.quantity * l.priceFils), 0) }));
  const payload = JSON.stringify({ ...c, look });
  const metres = (mm: number) => (mm / 1_000).toFixed(1);

  return (
    <>
      <h1 className="mt-3 text-balance text-4xl font-semibold tracking-tight">{s.label}</h1>
      <p className="mb-6 mt-2 text-lg text-neutral-600">{s.hint}. Fits {s.fits.length === 8 ? "every kind of space" : s.fits.map((k) => spaceInfo(k).label.toLowerCase()).join("; ")}.</p>
      <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[23rem_1fr] lg:grid-rows-[auto_1fr]">
        <div className="order-2 space-y-4 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">Type</h2>
            <div role="group" aria-label="Type" className="grid gap-2">
              {Object.entries(s.types).map(([k, t]) => (
                <button key={k} type="button" aria-pressed={k === c.type} onClick={() => setC({ ...c, type: k })} className={cx("press rounded-2xl border px-4 py-3 text-left text-sm", on(k === c.type))}>
                  <span className="block font-semibold">{t.label}</span><span className={k === c.type ? "text-neutral-300" : "text-neutral-600"}>{t.hint}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 text-lg font-semibold tracking-tight">Numbers</h2>
            <ul className="divide-y divide-neutral-200">
              {Object.entries(s.asks).map(([k, a]) => (
                <li key={k} className="py-2">
                  {a.max === 1 ? <label className="flex min-h-10 items-center gap-3"><input type="checkbox" checked={c.n[k] > 0} onChange={(e) => setC({ ...c, n: { ...c.n, [k]: e.target.checked ? 1 : 0 } })} className="h-5 w-5 accent-neutral-900" />{a.label}</label>
                    : <Stepper label={a.label} value={c.n[k]} min={a.min} max={a.max} onChange={(v) => setC({ ...c, n: { ...c.n, [k]: v } })} />}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">Price level and colours</h2>
            <div role="group" aria-label="Price level" className="grid gap-2">
              {LEVELS.map((l) => <button key={l} type="button" aria-pressed={l === c.level} onClick={() => setC({ ...c, level: l })} className={cx("press flex items-center justify-between rounded-2xl border px-4 py-3 text-sm", on(l === c.level))}><span className="font-semibold">{LEVEL_LABEL[l]}</span><span className="tabular-nums">{moneyShort(each[l])}</span></button>)}
            </div>
            <div role="group" aria-label="Look" className="mt-4 flex flex-wrap gap-2">
              {LOOK_KEYS.map((k) => <button key={k} type="button" aria-pressed={k === look} onClick={() => setLook(k)} className={cx("press flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-sm font-medium", on(k === look))}><span aria-hidden className="flex overflow-hidden rounded-full border border-black/10">{[LOOKS[k].floor, LOOKS[k].front, LOOKS[k].soft].map(([colour], n) => <span key={n} className="h-6 w-3" style={{ background: colour }} />)}</span>{LOOKS[k].label}</button>)}
            </div>
          </Card>
        </div>

        <div className="order-1 min-w-0 space-y-4 lg:order-none lg:col-start-2 lg:row-start-1">
          <div className="flex gap-2">{([["3d", "In 3D"], ["plan", "Floor plan"]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className={cx(pill, on(show === k))}>{label}</button>)}</div>
          {show === "3d" ? <RoomView data={data} mats={mats} className="h-[46vh] min-h-72 lg:h-[30rem]" fallback={<Plan data={data} mats={mats} />} /> : <div className="rounded-3xl bg-white p-4 shadow-card"><Plan data={data} mats={mats} className="max-h-[30rem]" /></div>}
        </div>
        <div className="order-3 min-w-0 space-y-4 lg:order-none lg:col-start-2 lg:row-start-2">
          <Card className="p-5">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-sm [&_dt]:text-neutral-600">
              <div><dt>Floor it needs</dt><dd>{metres(size.w)} × {metres(size.d)} m</dd></div>
              <div><dt>Pieces</dt><dd>{data.items.length}</dd></div>
              <div className="col-span-2 sm:col-span-1"><dt>{copies > 1 ? `${copies} of them` : "Price"}, before VAT</dt><dd aria-live="polite">{moneyShort(priced.priceFils * copies)}</dd></div>
            </dl>
            <h2 className="mt-5 border-t border-neutral-200 pt-4 font-semibold">What is in it</h2>
            <ul className="divide-y divide-neutral-200 text-sm">
              {pieces.map((p) => <li key={p.id} className="flex items-baseline justify-between gap-3 py-2.5"><span className="min-w-0"><span className="tabular-nums text-neutral-600">{p.many * copies} × </span><Link href={`/experience/products/${p.id}`} className="font-medium hover:underline">{p.name}</Link></span><span className="shrink-0 tabular-nums">{moneyShort(p.fils * copies)}</span></li>)}
            </ul>
            <p className="mt-3 text-sm text-neutral-600">Furniture and partitions only. Floors, power, water and building work come on top.</p>
          </Card>
          <Card className="p-5">
            <ActionForm action={placeSet} hidden={{ set: payload }} buttons={[...(roomId || rooms.length ? [{ label: "Add to the room", intent: "add", variant: roomId ? "primary" as const : "secondary" as const }] : []), { label: "Open in a new room", intent: "room", variant: roomId ? "secondary" as const : "primary" as const }, ...(quotes ? [{ label: "Put in the quotation", intent: "quote", variant: "secondary" as const }] : [])]}>
              <input type="hidden" name="copies" value={copies} />
              <div className="grid gap-4 sm:grid-cols-2">
                {rooms.length > 0 && <Field label="Room to add it to"><Select name="roomId" defaultValue={roomId}><option value="">Choose a room</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>}
                <Field label="Client"><Select name="leadId" defaultValue={leadId}><option value="">No client yet, just showing</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
                <Field label="Name"><Input name="name" maxLength={120} placeholder={s.label} /></Field>
                {quotes && <div className="self-end"><Stepper label="How many in the quotation" value={copies} min={1} max={50} onChange={setCopies} /></div>}
              </div>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const button = "press grid h-10 w-10 place-items-center rounded-full bg-neutral-200 text-lg hover:bg-neutral-300 disabled:opacity-35";
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer: ${label.toLowerCase()}`} className={button}>−</button>
        <span aria-live="polite" aria-label={`${value}, ${label.toLowerCase()}`} className="w-9 text-center font-semibold tabular-nums">{value}</span>
        <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More: ${label.toLowerCase()}`} className={button}>+</button>
      </span>
    </div>
  );
}

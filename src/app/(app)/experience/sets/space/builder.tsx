"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { placeSpace } from "@/app/actions/rooms";
import { priceRoom, type RoomData } from "@/lib/cabinet";
import { LEVELS, levelIn, LOOKS, LOOK_KEYS, applyLook, finisher, type Level, type LookKey } from "@/lib/levels";
import type { Mats } from "@/lib/materials";
import { SPACE_KEYS, seatsOf, spaceInfo, type SpaceKind } from "@/lib/planner";
import { moneyShort } from "@/lib/procurement";
import type { Kit } from "@/lib/room-service";
import { PARTS, SET_KEYS, choice, setInfo, setRoom, type SetKey } from "@/lib/sets";
import { STARTERS, canClose, freeName, joinSets, spaceRow, type SpaceRow } from "@/lib/space";
import { ActionForm } from "@/components/action-form";
import { RoomView } from "@/components/room/room-view";
import { Stepper } from "@/components/stepper";
import { useSay, useTongue } from "@/components/say";
import { named, type Say } from "@/lib/say";
import { Alert, Button, Card, Field, Input, Select, cx } from "@/components/ui";

const pill = "press rounded-full border px-4 py-2 text-sm font-medium";
const on = (yes: boolean) => (yes ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100");
type Row = SpaceRow & { id: number };
const withIds = (rows: SpaceRow[], from = 1): Row[] => rows.map((r, n) => ({ ...r, id: from + n }));

/** The sets of a whole space in one list: how many of each, how big, what it costs, and how it could stand. */
export function SpaceBuilder({ kit, space: start, first, leads, leadId, quotes }: { kit: Kit; space: SpaceKind; first: SetKey | null; leads: { id: string; label: string }[]; leadId: string; quotes: boolean }) {
  const { t } = useTongue();
  const [space, setSpace] = useState(start);
  const [size, setSize] = useState(STARTERS[start].usual);
  const [rows, setRows] = useState<Row[]>(() => withIds(first ? [spaceRow(first)] : STARTERS[start].rows(STARTERS[start].usual)));
  const [level, setLevel] = useState<Level>("mid");
  const [look, setLook] = useState<LookKey>("oak");
  const [sides, setSides] = useState({ w: "", d: "" });
  const s = STARTERS[space];
  const begin = (k: SpaceKind, n: number) => { setSpace(k); setSize(n); setRows(withIds(STARTERS[k].rows(n))); };
  const change = (id: number, patch: Partial<SpaceRow>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (key: SetKey) => setRows((all) => [...all, { ...spaceRow(key, { name: freeName(setInfo(key).label, all.map((r) => r.name)) }), id: Math.max(0, ...all.map((r) => r.id)) + 1 }]);

  const mats: Mats = useMemo(() => Object.fromEntries(kit.mats.map((m) => [m.id, m])), [kit.mats]);
  const find = useMemo(() => finisher(kit.mats), [kit.mats]);
  const metres = (v: string) => Math.round(Number(v.replace(",", ".")) * 1_000);
  const [w, d] = [metres(sides.w), metres(sides.d)];
  const typed = sides.w.trim() !== "" || sides.d.trim() !== "";
  const known = [w, d].every((v) => v >= 2_400 && v <= 30_000);
  const asked = useDeferredValue(useMemo(() => ({ rows, level, look, size: known ? { w, d } : null }), [rows, level, look, known, w, d]));
  const made = useMemo(() => {
    const dress = (x: RoomData, l: Level) => (kit.mats.length ? applyLook(x, LOOKS[asked.look], l, find) : x);
    const cost = (x: RoomData) => priceRoom(x, mats, kit.rates, kit.prices).priceFils;
    const joined = joinSets(asked.rows, asked.level, kit.pieces, asked.size);
    const each = (l: Level) => Object.fromEntries(asked.rows.map((r) => [r.id, cost(dress(setRoom(choice(r.key, { ...r, level: l }), kit.pieces).data, l)) * r.many]));
    const prices = Object.fromEntries(LEVELS.map((l) => [l, each(l)])) as Record<Level, Record<number, number>>;
    const walls = joined.walls ? cost(joined.walls) : 0;
    const total = (l: Level) => Object.values(prices[l]).reduce((a, b) => a + b, walls);
    return { ...joined, data: joined.data && dress(joined.data, asked.level), prices: prices[asked.level], walls, totals: Object.fromEntries(LEVELS.map((l) => [l, total(l)])) as Record<Level, number> };
  }, [asked, kit, mats, find]);
  const area = made.needs ? (made.needs.w * made.needs.d) / 1e6 : null;
  const payload = JSON.stringify({ rows: rows.map(({ key, type, n, name, many, walls }) => ({ key, type, n, name, many, walls })), level, look, size: known ? { w, d } : null });

  return (
    <>
      <h1 className="mt-3 text-balance text-4xl font-semibold tracking-tight">{t("Join sets into a space")}</h1>
      <p className="mb-6 mt-2 max-w-2xl text-lg text-neutral-600">{t("Say how many of each part the client needs. The floor area, the layout and the price follow.")}</p>
      <Card className="mb-6 p-5">
        <div role="group" aria-label={t("Kind of space")} className="flex flex-wrap gap-2">
          {SPACE_KEYS.map((k) => <button key={k} type="button" aria-pressed={k === space} onClick={() => begin(k, STARTERS[k].usual)} className={cx(pill, on(k === space))}>{t(spaceInfo(k).label)}</button>)}
        </div>
        <div className="mt-4 max-w-sm"><Stepper label={t(s.ask)} value={size} min={s.min} max={s.max} step={s.max > 50 ? 5 : 1} onChange={(n) => begin(space, n)} /></div>
        <p className="mt-2 text-sm text-neutral-600">{t("Changing these starts the list below again.")}</p>
      </Card>

      <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[25rem_1fr]">
        <section aria-label={t("Sets in this space")} className="space-y-3">
          <ul className="space-y-3">
            {rows.map((r) => <li key={r.id}><RowCard r={r} fils={made.prices[r.id]} change={(p) => change(r.id, p)} remove={() => setRows((all) => all.filter((x) => x.id !== r.id))} /></li>)}
          </ul>
          <Card className="p-4">
            <Field label={t("Add a set")}>
              <Select value="" disabled={rows.length >= 24} onChange={(e) => e.target.value && add(e.target.value as SetKey)}>
                <option value="">{t("Choose a set")}</option>
                {PARTS.map((part) => <optgroup key={part} label={t(part)}>{SET_KEYS.filter((k) => setInfo(k).part === part).map((k) => <option key={k} value={k}>{t(setInfo(k).label)}</option>)}</optgroup>)}
              </Select>
            </Field>
          </Card>
        </section>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:rounded-3xl">
          <Card className="p-5">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-sm [&_dt]:text-neutral-600">
              <div><dt>{t("Floor it needs")}</dt><dd>{area ? `${area.toFixed(0)} m²` : t("Over 900 m²")}{area && <span className="block text-sm font-normal text-neutral-600">{t("{n} sq ft", { n: Math.round(area * 10.764).toLocaleString("en") })}</span>}</dd></div>
              <div><dt>{t("Seats")}</dt><dd>{made.data ? made.data.items.reduce((sum, i) => sum + seatsOf(i), 0) : t("Not counted")}</dd></div>
              <div className="col-span-2 sm:col-span-1"><dt>{t("Price, before VAT")}</dt><dd aria-live="polite">{moneyShort(made.totals[asked.level])}{made.walls > 0 && <span className="block text-sm font-normal text-neutral-600">{t("{sum} of it walls and doors", { sum: moneyShort(made.walls) })}</span>}</dd></div>
            </dl>
            <div role="group" aria-label={t("Price level")} className="mt-4 grid gap-2 sm:grid-cols-3">
              {LEVELS.map((l) => <button key={l} type="button" aria-pressed={l === level} onClick={() => setLevel(l)} className={cx("press rounded-2xl border px-4 py-2.5 text-start text-sm", on(l === level))}><span className="block font-semibold">{levelIn(t, l)}</span><span className="tabular-nums">{moneyShort(made.totals[l])}</span></button>)}
            </div>
            <div role="group" aria-label={t("Look")} className="mt-3 flex flex-wrap gap-2">
              {LOOK_KEYS.map((k) => <button key={k} type="button" aria-pressed={k === look} onClick={() => setLook(k)} className={cx("press rounded-full border px-3.5 py-1.5 text-sm font-medium", on(k === look))}>{t(LOOKS[k].label)}</button>)}
            </div>
            <fieldset className="mt-4 border-t border-neutral-200 pt-4">
              <legend className="sr-only">{t("The client's space")}</legend>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Client's width, m")}><Input inputMode="decimal" value={sides.w} onChange={(e) => setSides({ ...sides, w: e.target.value })} placeholder={made.needs ? (made.needs.w / 1_000).toFixed(1) : ""} /></Field>
                <Field label={t("Client's depth, m")}><Input inputMode="decimal" value={sides.d} onChange={(e) => setSides({ ...sides, d: e.target.value })} placeholder={made.needs ? (made.needs.d / 1_000).toFixed(1) : ""} /></Field>
              </div>
              <div aria-live="polite" className="mt-3 empty:hidden">
                {typed && !known ? <p className="text-sm text-neutral-600">{t("Type both sides, from 2.4 to 30 m.")}</p> : made.fits === true ? <Alert kind="ok">{t("It fits.")}</Alert> : made.fits === false ? <Alert kind="error">{t("Everything doesn't fit in {w} × {d} m in this arrangement. Take something out, or make a set smaller. The plan shows the space it needs.", { w: sides.w, d: sides.d })}</Alert> : null}
              </div>
            </fieldset>
          </Card>
          {made.data ? (
            <>
              <RoomView data={made.data} mats={mats} priceOf={(id) => { const p = kit.prices[id]; return p ? moneyShort(p.priceFils) : null; }} className="h-[46vh] min-h-72 lg:h-[30rem]" />
            </>
          ) : <Card className="p-5 text-neutral-600">{tooMany(t, made.why)}</Card>}
          {rows.length > 0 && (
            <Card className="p-5">
              <ActionForm action={placeSpace} hidden={{ space: payload }} buttons={[...(made.data ? [{ label: "Open in 3D to change it", intent: "room" }] : []), ...(quotes ? [{ label: "Put it all in the quotation", intent: "quote", variant: "secondary" as const }] : [])]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Client")}><Select name="leadId" defaultValue={leadId}><option value="">{t("No client yet, just showing")}</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
                  <Field label={t("Name")}><Input name="name" maxLength={120} placeholder={t("New space")} /></Field>
                </div>
              </ActionForm>
              <p className="mt-3 text-sm text-neutral-600">{t("A first layout to talk about, not a building plan. Floors, power, water, air conditioning and approvals come on top.")}</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** The one reason with a number in it. */
const tooMany = (t: Say, why: string | null) => { const n = /^(\d+) pieces are/.exec(why ?? "")?.[1]; return n ? t("{n} pieces are too many for one 3D room. The quotation still works.", { n }) : t(why ?? ""); };

function RowCard({ r, fils, change, remove }: { r: Row; fils: number | undefined; change: (p: Partial<SpaceRow>) => void; remove: () => void }) {
  const t = useSay(), name = named(t, r.name);
  const info = setInfo(r.key);
  const set = (k: string, v: number) => change({ n: { ...r.n, [k]: v } });
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-3"><h2 className="font-semibold"><bdi>{name}</bdi></h2><span className="shrink-0 text-sm tabular-nums">{fils == null ? "" : fils ? moneyShort(fils) : t("Not in your catalogue")}</span></div>
      <p className="text-sm text-neutral-600">{t(info.types[r.type].label)}{Object.entries(info.asks).filter(([, a]) => a.max > 1).slice(0, 1).map(([k, a]) => ` · ${t(a.label)}: ${r.n[k]}`)}</p>
      <div className="mt-2"><Stepper label={t("How many of these")} about={name} value={r.many} min={1} max={50} onChange={(many) => change({ many })} /></div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer py-1 font-medium">{t("Change type and size")}</summary>
        <div className="mt-2 space-y-3">
          <Field label={t("Name")}><Input value={r.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} /></Field>
          <Field label={t("Type")}><Select value={r.type} onChange={(e) => change({ type: e.target.value })}>{Object.entries(info.types).map(([k, v]) => <option key={k} value={k}>{t(v.label)}</option>)}</Select></Field>
          {Object.entries(info.asks).map(([k, a]) => (a.max === 1 ? <label key={k} className="flex min-h-10 items-center gap-3"><input type="checkbox" checked={r.n[k] > 0} onChange={(e) => set(k, e.target.checked ? 1 : 0)} className="h-5 w-5 accent-neutral-900" />{t(a.label)}</label> : <Stepper key={k} label={t(a.label)} about={name} value={r.n[k]} min={a.min} max={a.max} onChange={(v) => set(k, v)} />))}
          {canClose(r.key) && <label className="flex min-h-10 items-center gap-3"><input type="checkbox" checked={r.walls} onChange={(e) => change({ walls: e.target.checked })} className="h-5 w-5 accent-neutral-900" />{t("Its own room, with walls and a door")}</label>}
          <Button type="button" variant="secondary" onClick={remove} aria-label={t("Take out {a}", { a: name })}>{t("Take out")}</Button>
        </div>
      </details>
    </Card>
  );
}

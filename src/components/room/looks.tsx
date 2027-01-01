"use client";

import { useMemo, useState } from "react";
import { askAvailability, setRoomBudget } from "@/app/actions/rooms";
import { priceRoom, surfaceAreas, type Goods, type MakingRates, type PriceLine, type RoomData } from "@/lib/cabinet";
import { LEVELS, levelIn, LOOKS, LOOK_KEYS, applyLook, availability, finisher, fitToBudget, fromStock, furnitureAt, sameLookAt, type Alts, type Level, type LookKey, type Need, type Said } from "@/lib/levels";
import type { Mats } from "@/lib/materials";
import type { Parts } from "@/lib/parts";
import { moneyShort } from "@/lib/procurement";
import { useSay, useTongue } from "@/components/say";
import { lowIn, type Tongue } from "@/lib/say";
import { Button, Card, cx } from "@/components/ui";
import { swatch } from "./swatch";

type Room = { data: RoomData; mats: Mats; rates: MakingRates; prices: Record<string, Goods>; alts: Alts };
export type Change = (d: RoomData) => void;

function useTools({ mats, rates, prices }: Room) {
  const list = useMemo(() => Object.values(mats), [mats]);
  const find = useMemo(() => finisher(list), [list]);
  const price = useMemo(() => (d: RoomData) => priceRoom(d, mats, rates, prices).priceFils, [mats, rates, prices]);
  return { list, find, price };
}

export function LevelPicker({ level, set, label = "Price level" }: { level: Level; set: (l: Level) => void; label?: string }) {
  const t = useSay();
  return (
    <div role="group" aria-label={t(label)} className="grid grid-cols-3 rounded-xl bg-neutral-100 p-1 text-sm font-medium">
      {LEVELS.map((l) => <button key={l} type="button" aria-pressed={l === level} onClick={() => set(l)} className={cx("press rounded-lg px-1 py-1.5", l === level && "bg-white shadow-card")}>{levelIn(t, l)}</button>)}
    </div>
  );
}

/** One tap puts a whole scheme on the floor, walls, ceiling, cabinets and furniture. */
export function LooksPanel({ room, start, first, locked, change }: { room: Room; start: Level; first: LookKey[]; locked: boolean; change: Change }) {
  const t = useSay();
  const { data, alts } = room;
  const { find, price } = useTools(room);
  const [level, setLevel] = useState(start);
  const [pieces, setPieces] = useState(false);
  const canSwap = Object.values(alts).some((a) => a.length > 1);
  const looks = useMemo(() => {
    const base = pieces ? furnitureAt(data, alts, level) : data;
    return [...first, ...LOOK_KEYS.filter((k) => !first.includes(k))].map((key) => {
      const made = applyLook(base, LOOKS[key], level, find);
      return { key, made, total: price(made), on: JSON.stringify(made) === JSON.stringify(data) };
    });
  }, [data, alts, level, pieces, find, price, first]);
  if (locked) return <p className="text-sm text-neutral-600">{t("This room has been chosen. Make a copy to change it.")}</p>;
  return (
    <div className="space-y-4 text-sm">
      <LevelPicker level={level} set={setLevel} />
      {canSwap && <label className="flex items-center gap-2"><input type="checkbox" checked={pieces} onChange={(e) => setPieces(e.target.checked)} /> {t("Change the furniture to this level too")}</label>}
      <label className="flex items-center gap-2"><input type="checkbox" checked={data.priceFinishes} onChange={(e) => change({ ...data, priceFinishes: e.target.checked })} /> {t("Price the floor, walls and ceiling")}</label>
      <ul className="space-y-2.5">
        {looks.map(({ key, made, total, on }) => {
          const l = LOOKS[key];
          const shown = [made.floor, made.walls, made.units[0]?.finish, made.items.find((i) => i.finish)?.finish, made.ceiling].flatMap((id) => (id && room.mats[id] ? [room.mats[id]] : []));
          return (
            <li key={key}>
              <button type="button" aria-pressed={on} onClick={() => change(made)} className={cx("lift w-full overflow-hidden rounded-2xl border bg-white text-start shadow-card", on ? "border-neutral-900" : "border-black/5")}>
                <span aria-hidden className="flex h-14">{shown.map((m, n) => <span key={n} className="flex-1" style={swatch(m)} />)}</span>
                <span className="flex items-end justify-between gap-3 p-3"><span><span className="block font-semibold">{t(l.label)}</span><span className="text-xs text-neutral-600">{t(l.hint)}</span></span><span className="shrink-0 font-semibold tabular-nums">{moneyShort(total)}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type Sale = { roomId: string; budgetFils: number | null; jobBudgetAed: number | null; customer: string | null; cares: string | null; level: Level; looks: LookKey[]; said: Record<string, Said> };
const STATE = { stock: "In stock", supplier: "Supplier has it", short: "Not enough", order: "To order", gone: "Not available" };

function heard({ said }: Need, { t, ago }: Tongue) {
  if (!said) return "";
  if (said.asked) return t("Asked {a} {when}, waiting", { a: said.supplier, when: ago(new Date(said.asked)) });
  if (!said.at) return "";
  const has = said.status === "available" ? (said.quantity == null ? "{a} has it, confirmed {when}" : "{a} has {n}, confirmed {when}") : said.status === "order" ? (said.days ? "{a} can get it in {n} days, confirmed {when}" : "{a} can order it, confirmed {when}") : "{a} doesn't have it, confirmed {when}";
  return t(has, { a: said.supplier, n: said.status === "order" ? (said.days ?? 0) : (said.quantity ?? 0), when: ago(new Date(said.at)) });
}

/** For the salesperson: is it inside the budget, and can we deliver it? */
export function SalePanel({ room, sale, lines, parts, total, locked, change }: { lines: PriceLine[]; parts: Parts; room: Room; sale: Sale; total: number; locked: boolean; change: Change }) {
  const speaks = useTongue(), { t, unit, lang } = speaks;
  const { data, mats, alts } = room;
  const { list, find, price } = useTools(room);
  const [text, setText] = useState(sale.budgetFils ? String(sale.budgetFils / 100) : "");
  const [saved, setSaved] = useState(text);
  const [note, setNote] = useState<string | null>(null);
  const budget = Math.round(Number(text.replace(/[, ]/g, "")) || 0) * 100;
  const sqm = useMemo(() => surfaceAreas(data), [data]);
  const stock = useMemo(() => Object.fromEntries([...Object.values(parts), ...Object.values(alts).flat()].map((a) => [a.id, a.left])), [alts, parts]);
  const needs = useMemo(() => availability(data, mats, stock, sqm, lines, sale.said), [data, mats, stock, sqm, lines, sale.said]);
  const levels = useMemo(() => LEVELS.map((level) => { const made = furnitureAt(sameLookAt(data, mats, level, find), alts, level); return { level, made, total: price(made) }; }), [data, mats, alts, find, price]);
  const ready = needs.filter((n) => n.state === "stock" || n.state === "supplier").length;
  const toAsk = needs.filter((n) => n.state !== "stock" && n.state !== "supplier" && !n.said?.asked);
  const [asking, setAsking] = useState(false);
  async function ask() {
    setAsking(true);
    const r = await askAvailability(sale.roomId, toAsk.map((n) => ({ id: n.key, quantity: n.need || 1 }))).catch(() => ({ error: "Not sent: no connection." }));
    setAsking(false);
    if ("error" in r) return setNote(t(r.error));
    const { asked, suppliers, without } = r.value;
    setNote(asked ? `${t(suppliers === 1 ? "Asked one supplier about {n} of them. The answer shows here by itself." : "Asked {m} suppliers about {n} of them. Their answers show here by themselves.", { n: asked, m: suppliers })}${without ? ` ${t("{n} have no supplier page yet.", { n: without })}` : ""}` : t("None of these has a supplier with an open page. Open one under Procurement, Suppliers."));
  }
  const over = total - budget;

  async function keep() {
    if (text === saved) return;
    const r = await setRoomBudget(sale.roomId, budget ? budget / 100 : null).catch(() => ({ error: "Not saved: no connection." }));
    if ("error" in r && r.error) setNote(t(r.error));
    else setSaved(text);
  }
  function fit() {
    const r = fitToBudget(data, budget, mats, alts, find, price);
    setNote(t(r.ok ? "Now {sum}. The colours stayed the same." : r.total < total ? "{sum} is the lowest with these pieces. Remove something or make the room simpler." : "These are already the lowest-priced choices of this size.", { sum: moneyShort(r.total) }));
    if (r.total < total) change(r.data);
  }
  function shelf() {
    const next = fromStock(data, list, alts, sqm);
    const same = JSON.stringify(next) === JSON.stringify(data);
    setNote(same ? t("Nothing similar is in stock for the pieces to order.") : t("Changed to what is on the shelf. The room is now {sum}.", { sum: moneyShort(price(next)) }));
    if (!same) change(next);
  }
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="text-lg font-semibold tracking-tight">{t("Client's budget")}</h2>
        <p className="mt-1 text-sm text-neutral-600">{t("Only your team sees this.")}{sale.customer && ` ${t(sale.customer)}: ${lowIn(speaks, sale.cares!)}.`}</p>
        <label className="mt-4 block text-sm font-medium">{t("For this room, before VAT (AED)")}
          <input inputMode="numeric" disabled={locked} value={text} onChange={(e) => setText(e.target.value.replace(/[^\d, ]/g, ""))} onBlur={keep} onKeyDown={(e) => e.key === "Enter" && keep()} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base font-normal tabular-nums focus:border-neutral-900" />
        </label>
        {sale.jobBudgetAed ? <p className="mt-1.5 text-sm text-neutral-600">{t("The whole job: up to {sum}. This room is {n}% of it.", { sum: moneyShort(sale.jobBudgetAed * 100), n: Math.round(total / sale.jobBudgetAed) })}</p> : null}
        {budget > 0 && (
          <div className="mt-4 text-sm">
            <div className="h-2 overflow-hidden rounded-full bg-neutral-200"><div className={cx("h-full rounded-full", over > 0 ? "bg-red-600" : "bg-neutral-900")} style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} /></div>
            <p className="mt-2 flex flex-wrap items-center justify-between gap-2"><strong className={cx("font-semibold", over > 0 && "text-red-700")}>{t(over > 0 ? "{sum} over" : "{sum} left to spend", { sum: moneyShort(Math.abs(over)) })}</strong>{over > 0 && !locked && <Button type="button" onClick={fit}>{t("Fit the budget")}</Button>}</p>
          </div>
        )}
        <h3 className="mb-2 mt-5 text-sm font-medium">{t("Same room, same colours")}</h3>
        <ul className="grid grid-cols-3 gap-2 text-sm">
          {levels.map((l) => (
            <li key={l.level}>
              <button type="button" disabled={locked} onClick={() => change(l.made)} className="press h-full w-full rounded-2xl bg-neutral-100 p-3 text-start hover:bg-neutral-200">
                <span className="block text-neutral-700">{levelIn(t, l.level)}</span><span className="block font-semibold tabular-nums">{moneyShort(l.total)}</span>
                {budget > 0 && <span className="block text-xs text-neutral-700">{t(l.total <= budget ? "Fits" : "Over")}</span>}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold tracking-tight">{t("Can we deliver it?")}</h2><p className="mt-1 text-sm text-neutral-600">{needs.length ? t("{n} of {m} are ready to go.", { n: ready, m: needs.length }) : t("Add something to check it.")}</p></div>
          <div className="flex flex-wrap gap-2">{toAsk.length > 0 && <Button type="button" disabled={asking} onClick={ask}>{t("Ask the suppliers")}</Button>}{!locked && ready < needs.length && <Button type="button" variant="secondary" onClick={shelf}>{t("Use what's in stock")}</Button>}</div>
        </div>
        <ul className="mt-3 max-h-72 divide-y divide-neutral-100 overflow-y-auto text-sm" tabIndex={0} aria-label={t("Availability")}>
          {needs.map((n) => (
            <li key={n.key} className="flex items-baseline justify-between gap-4 py-2">
              <span className="min-w-0"><bdi>{n.name}</bdi><span className="block text-xs text-neutral-600">{n.need ? t(n.unit ? "Needs {n} {unit}" : "Needs {n}", { n: n.need, unit: unit(n.unit) }) : t("Needs some")}{n.left != null && `${lang === "ar" ? "،" : ","} ${t("{n} on the shelf", { n: n.left })}`}{n.state === "order" && n.days ? `${lang === "ar" ? "،" : ","} ${t("about {n} days", { n: n.days })}` : ""}</span>{n.said && <span suppressHydrationWarning className="block text-xs text-neutral-600">{heard(n, speaks)}</span>}</span>
              <span className={cx("shrink-0 font-medium", n.state === "gone" && "text-red-700", n.state === "short" && "text-amber-800", n.state === "order" && "text-neutral-600")}>{t(STATE[n.state])}</span>
            </li>
          ))}
        </ul>
      </Card>
      {note && <p role="status" className="rounded-2xl bg-neutral-100 px-4 py-3 text-sm lg:col-span-2">{note}</p>}
    </div>
  );
}

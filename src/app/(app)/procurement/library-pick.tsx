"use client";

import { useEffect, useRef, useState } from "react";
import { findInLibrary, type Found } from "@/app/actions/library";
import { money } from "@/lib/procurement";
import { useTongue } from "@/components/say";
import { Field, Input } from "@/components/ui";
import { WordTag } from "../catalogue/word";

/** Fills the form around it from a product in the library, so name, size, unit, price and time to get it are never typed twice. */
export function LibraryPick() {
  const { t, unit } = useTongue();
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(""), [rows, setRows] = useState<Found[]>([]), [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    let on = true;
    const wait = setTimeout(async () => { const r = q.trim().length < 2 ? [] : await findInLibrary(q).catch(() => []); if (on) setRows(r); }, 250);
    return () => { on = false; clearTimeout(wait); };
  }, [q]);
  // Another name typed afterwards is another thing.
  useEffect(() => {
    const form = box.current?.closest("form");
    const change = (e: Event) => { const el = e.target as HTMLInputElement; if (el.name === "name" || el.name === "unit") setPicked(null); };
    const clear = () => { setPicked(null); setQ(""); };
    form?.addEventListener("input", change); form?.addEventListener("reset", clear);
    return () => { form?.removeEventListener("input", change); form?.removeEventListener("reset", clear); };
  }, []);
  const take = (p: Found) => {
    const form = box.current?.closest("form");
    const put = (name: string, v: string) => { const el = form?.elements.namedItem(name); if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = v; };
    put("name", p.name); put("spec", p.spec ?? ""); put("unit", p.unit); put("trade", p.trade); put("budgetRateFils", String(p.fils / 100)); put("leadTimeDays", p.word === "order" && p.days ? String(p.days) : "");
    setPicked({ id: p.id, name: p.name }); setQ(""); setRows([]);
  };
  return (
    <div ref={box} className="rounded-2xl bg-neutral-100 p-4">
      <input type="hidden" name="productId" value={picked?.id ?? ""} />
      <Field label={t("Take it from the library")} hint={t("The best price that can be had now comes first.")}><Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search by name or code")} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></Field>
      {picked && <p className="mt-2 text-sm" role="status">{t("Filled in from")} <bdi className="font-medium">{picked.name}</bdi></p>}
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-neutral-200 rounded-xl bg-white text-sm">
          {rows.map((p) => (
            <li key={p.id}><button type="button" onClick={() => take(p)} className="press flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-start">
              <span className="min-w-0 flex-1 basis-48"><bdi className="font-medium">{p.name}</bdi><span className="block text-neutral-600"><bdi>{p.supplier ?? t("No supplier set")}</bdi></span></span>
              <WordTag word={p.word} days={p.days} t={t} /><span className="tabular-nums font-medium">{money(p.fils)}<span className="font-normal text-neutral-600"> {t("per {unit}", { unit: unit(p.unit) })}</span></span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

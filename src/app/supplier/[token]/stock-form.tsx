"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { addMyProduct, confirmMyStock, sendMyList } from "@/app/actions/supplier-portal";
import { shrink } from "@/lib/shrink";
import { KIND_LABEL, MATERIAL_KINDS, PATTERNS, PATTERN_LABEL, type Availability } from "@/lib/materials";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";

/** Asks for new questions every 15 seconds while the page is on screen. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

const SAY: Record<Availability, string> = { available: "In stock", order: "Can order it", unavailable: "Not available" };
function Say({ unit, first, quantity, days }: { unit: string; first: Availability | null; quantity?: number | null; days?: number | null }) {
  const [status, setStatus] = useState<Availability>(first ?? "available");
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div role="radiogroup" aria-label="Do you have it?" className="grid grid-cols-[auto_auto_auto] rounded-xl bg-neutral-100 p-1 text-sm font-medium">
        {(Object.keys(SAY) as Availability[]).map((s) => (
          <label key={s} className={cx("press cursor-pointer whitespace-nowrap rounded-lg px-2 py-2 text-center has-focus-visible:outline-2", s === status && "bg-white shadow-card")}><input type="radio" name="status" value={s} checked={s === status} onChange={() => setStatus(s)} className="sr-only" />{SAY[s]}</label>
        ))}
      </div>
      {status === "available" && <label className="text-sm">How many ({unit}) <Input name="quantity" inputMode="decimal" defaultValue={quantity ?? ""} className="w-28" /></label>}
      {status === "order" && <label className="text-sm">Days to get it <Input name="days" inputMode="numeric" defaultValue={days ?? ""} className="w-28" /></label>}
    </div>
  );
}

export function StockForm({ token, item }: { token: string; item: { id: string; type: string; unit: string; status: Availability | null; quantity: number | null; days: number | null } }) {
  return (
    <ActionForm action={confirmMyStock} hidden={{ token, item: item.id, type: item.type }} buttons={[{ label: item.status ? "Update" : "Confirm" }]} className="space-y-3">
      <Say unit={item.unit} first={item.status} quantity={item.quantity} days={item.days} />
    </ActionForm>
  );
}

export function AddForm({ token, categories }: { token: string; categories: string[] }) {
  const [type, setType] = useState<"finish" | "product">("finish");
  return (
    <ActionForm
      action={async (state, fd) => {
        const file = fd.get("photo");
        if (file instanceof File && file.size) fd.set("photo", await shrink(file));
        return addMyProduct(state, fd);
      }}
      hidden={{ token, type }}
      buttons={[{ label: "Send to the studio" }]}
      resetOnOk
    >
      <div role="group" aria-label="What are you adding?" className="grid max-w-md grid-cols-2 rounded-xl bg-neutral-100 p-1 text-sm font-medium">
        {(["finish", "product"] as const).map((t) => <button key={t} type="button" aria-pressed={t === type} onClick={() => setType(t)} className={cx("press rounded-lg px-3 py-2", t === type && "bg-white shadow-card")}>{t === "finish" ? "Fabric or finish" : "Furniture or other"}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input name="name" required maxLength={300} placeholder={type === "finish" ? "Bouclé, cream" : "Lounge chair, swivel"} /></Field>
        <Field label="Your code"><Input name="code" maxLength={60} /></Field>
        <Field label={type === "finish" ? "Your price per sqm or sheet (AED, before VAT)" : "Your price (AED, before VAT)"}><Input name="price" inputMode="decimal" required /></Field>
        {type === "finish" ? (
          <>
            <Field label="Kind"><Select name="kind" defaultValue="fabric">{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>
            <Field label="Look"><Select name="pattern" defaultValue="weave">{PATTERNS.map((k) => <option key={k} value={k}>{PATTERN_LABEL[k]}</option>)}</Select></Field>
            <Field label="Main colour"><input type="color" name="colour" defaultValue="#d8cbb8" className="h-11 w-full cursor-pointer rounded-xl border border-neutral-300" /></Field>
            <Field label="Sheet length mm (boards and laminates)"><Input name="sheetL" inputMode="numeric" /></Field>
            <Field label="Sheet width mm"><Input name="sheetW" inputMode="numeric" /></Field>
          </>
        ) : (
          <>
            <Field label="Category"><Select name="category" required defaultValue=""><option value="" disabled>Choose</option>{categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Sold by"><Input name="unit" defaultValue="pcs" maxLength={30} /></Field>
            <Field label="Brand"><Input name="brand" maxLength={100} /></Field>
            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              {(["width", "depth", "height"] as const).map((k) => <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} mm`}><Input name={k} inputMode="numeric" /></Field>)}
            </div>
            <div className="sm:col-span-2"><Field label="Materials and details"><Textarea name="spec" rows={2} maxLength={500} /></Field></div>
          </>
        )}
        <Field label="Photo you own (optional)"><Input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></Field>
      </div>
      <Say unit={type === "finish" ? "sqm" : "pieces"} first="available" />
    </ActionForm>
  );
}

export function ListForm({ token }: { token: string }) {
  return (
    <ActionForm action={sendMyList} hidden={{ token }} buttons={[{ label: "Send the list", variant: "secondary" }]} resetOnOk>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="It lists"><Select name="type"><option value="product">Furniture and other products</option><option value="finish">Fabrics and finishes</option></Select></Field>
        <Field label="CSV file"><Input type="file" name="file" accept=".csv,.tsv,text/csv,text/plain" required /></Field>
      </div>
      <p className="text-sm text-neutral-600">The first row holds the headings. Name, code and price are enough. Category, size, colour, availability and days to order are read too. Up to 2,000 rows can wait at a time.</p>
    </ActionForm>
  );
}

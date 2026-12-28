"use client";

import { useState } from "react";
import { addMyProduct, allStillRight, confirmMyStock, offerMyProduct, sendMyList, sendMyPaper } from "@/app/actions/supplier-portal";
import { shrink } from "@/lib/shrink";
import { KIND_LABEL, MATERIAL_KINDS, PATTERNS, PATTERN_LABEL, type Availability } from "@/lib/materials";
import { useTongue } from "@/components/say";
import { DESIGN_KIND_LABEL } from "@/lib/approvals";
import { PAPERS, type Paper } from "@/lib/papers";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";

const MM = { width: "Width mm", depth: "Depth mm", height: "Height mm" };
const SAY: Record<Availability, string> = { available: "In stock", order: "Can order it", unavailable: "Not available" };
function Say({ unit, first, quantity, days, price }: { /** Their price now, when it may be changed here. */ price?: boolean; unit: string; first: Availability | null; quantity?: number | null; days?: number | null }) {
  const { t } = useTongue();
  const [status, setStatus] = useState<Availability>(first ?? "available");
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div role="radiogroup" aria-label={t("Do you have it?")} className="grid grid-cols-[auto_auto_auto] rounded-xl bg-neutral-100 p-1 text-sm font-medium">
        {(Object.keys(SAY) as Availability[]).map((s) => (
          <label key={s} className={cx("press cursor-pointer whitespace-nowrap rounded-lg px-2 py-2 text-center has-focus-visible:outline-2", s === status && "bg-white shadow-card")}><input type="radio" name="status" value={s} checked={s === status} onChange={() => setStatus(s)} className="sr-only" />{t(SAY[s])}</label>
        ))}
      </div>
      {status === "available" && <label className="text-sm">{t("How many ({unit})", { unit: t(unit) })} <Input name="quantity" inputMode="decimal" defaultValue={quantity ?? ""} className="w-28" /></label>}
      {status === "order" && <label className="text-sm">{t("Days to get it")} <Input name="days" inputMode="numeric" defaultValue={days ?? ""} className="w-28" /></label>}
      {price && <label className="text-sm">{t("New price, AED before VAT")} <Input name="price" inputMode="decimal" placeholder={t("No change")} className="w-32" /></label>}
    </div>
  );
}

export function StockForm({ token, item, hold }: { /** The day they are asked to keep the price until, in words. */ hold?: string | null; token: string; item: { id: string; type: string; unit: string; status: Availability | null; quantity: number | null; days: number | null } }) {
  const { t, lang } = useTongue();
  return (
    <ActionForm action={confirmMyStock} hidden={{ token, l: lang, item: item.id, type: item.type }} buttons={[{ label: item.status ? "Update" : "Confirm" }]} className="space-y-3">
      <Say unit={item.unit} first={item.status} quantity={item.quantity} days={item.days} price />
      {hold && <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="holds" defaultChecked className="h-5 w-5" />{t("We keep the price until {day}", { day: hold })}</label>}
    </ActionForm>
  );
}

export const StillRight = ({ token }: { token: string }) => {
  const { lang } = useTongue();
  return <ActionForm action={allStillRight} hidden={{ token, l: lang }} buttons={[{ label: "Everything is still right" }]} />;
};

export function OfferForm({ token, item, running }: { token: string; item: string; running: string | null }) {
  const { t, lang } = useTongue();
  return (
    <ActionForm action={offerMyProduct} hidden={{ token, l: lang, item }} buttons={[{ label: "Offer it", variant: "secondary" as const }, ...(running ? [{ label: "End the offer", intent: "stop", variant: "ghost" as const }] : [])]} className="space-y-3">
      {running && <p className="text-sm font-medium">{running}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t("Offer price, AED before VAT")} <Input name="offer" inputMode="decimal" className="w-36" /></label>
        <label className="text-sm">{t("Last day")} <Input type="date" name="until" className="w-44" /></label>
      </div>
    </ActionForm>
  );
}

export function PaperForm({ token, item, kind }: { token: string; item: string; /** Set when they were asked for this one. */ kind?: Paper }) {
  const { t, lang } = useTongue();
  return (
    <ActionForm action={sendMyPaper} hidden={{ token, l: lang, item, ...(kind && { kind }) }} buttons={[{ label: "Send the paper", variant: "secondary" }]} resetOnOk className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {!kind && <label className="text-sm">{t("What is it?")} <Select name="kind">{PAPERS.map((k) => <option key={k} value={k}>{t(DESIGN_KIND_LABEL[k])}</option>)}</Select></label>}
        <label className="text-sm">{t("PDF or photo")} <Input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="max-w-72" /></label>
        <label className="text-sm">{t("Valid until, if it runs out")} <Input type="date" name="expiresOn" className="w-44" /></label>
      </div>
    </ActionForm>
  );
}

export function AddForm({ token, categories }: { token: string; categories: string[] }) {
  const { t, lang } = useTongue();
  const [type, setType] = useState<"finish" | "product">("finish");
  return (
    <ActionForm
      action={async (state, fd) => {
        const file = fd.get("photo");
        if (file instanceof File && file.size) fd.set("photo", await shrink(file));
        return addMyProduct(state, fd);
      }}
      hidden={{ token, l: lang, type }}
      buttons={[{ label: "Send to the studio" }]}
      resetOnOk
    >
      <div role="group" aria-label={t("What are you adding?")} className="grid max-w-md grid-cols-2 rounded-xl bg-neutral-100 p-1 text-sm font-medium">
        {(["finish", "product"] as const).map((k) => <button key={k} type="button" aria-pressed={k === type} onClick={() => setType(k)} className={cx("press rounded-lg px-3 py-2", k === type && "bg-white shadow-card")}>{k === "finish" ? t("Fabric or finish") : t("Furniture or other")}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")}><Input name="name" required maxLength={300} placeholder={type === "finish" ? t("Bouclé, cream") : t("Lounge chair, swivel")} /></Field>
        <Field label={t("Your code")}><Input name="code" maxLength={60} /></Field>
        <Field label={type === "finish" ? t("Your price per sqm or sheet (AED, before VAT)") : t("Your price (AED, before VAT)")}><Input name="price" inputMode="decimal" required /></Field>
        {type === "finish" ? (
          <>
            <Field label={t("Kind")}><Select name="kind" defaultValue="fabric">{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</Select></Field>
            <Field label={t("Look")}><Select name="pattern" defaultValue="weave">{PATTERNS.map((k) => <option key={k} value={k}>{t(PATTERN_LABEL[k])}</option>)}</Select></Field>
            <Field label={t("Main colour")}><input type="color" name="colour" defaultValue="#d8cbb8" className="h-11 w-full cursor-pointer rounded-xl border border-neutral-300" /></Field>
            <Field label={t("Sheet length mm (boards and laminates)")}><Input name="sheetL" inputMode="numeric" /></Field>
            <Field label={t("Sheet width mm")}><Input name="sheetW" inputMode="numeric" /></Field>
          </>
        ) : (
          <>
            <Field label={t("Category")}><Select name="category" required defaultValue=""><option value="" disabled>{t("Choose")}</option>{categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
            <Field label={t("Sold by")}><Input name="unit" defaultValue="pcs" maxLength={30} /></Field>
            <Field label={t("Brand")}><Input name="brand" maxLength={100} /></Field>
            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              {(["width", "depth", "height"] as const).map((k) => <Field key={k} label={t(MM[k])}><Input name={k} inputMode="numeric" /></Field>)}
            </div>
            <div className="sm:col-span-2"><Field label={t("Materials and details")}><Textarea name="spec" rows={2} maxLength={500} /></Field></div>
          </>
        )}
        <Field label={t("Photo you own (optional)")}><Input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></Field>
      </div>
      <Say unit={type === "finish" ? "sqm" : "pieces"} first="available" />
    </ActionForm>
  );
}

export function ListForm({ token }: { token: string }) {
  const { t, lang } = useTongue();
  return (
    <ActionForm action={sendMyList} hidden={{ token, l: lang }} buttons={[{ label: "Send the list", variant: "secondary" }]} resetOnOk>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("It lists")}><Select name="type"><option value="product">{t("Furniture and other products")}</option><option value="finish">{t("Fabrics and finishes")}</option></Select></Field>
        <Field label={t("CSV file")}><Input type="file" name="file" accept=".csv,.tsv,text/csv,text/plain" required /></Field>
      </div>
      <p className="text-sm text-neutral-600">{t("The first row holds the headings. Name, code and price are enough. Category, size, colour, availability and days to order are read too. Up to 2,000 rows can wait at a time.")}</p>
    </ActionForm>
  );
}

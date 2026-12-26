"use client";

import { useState } from "react";
import { productPhoto, saveProduct } from "@/app/actions/market";
import type { Listing } from "@/db/schema";
import { DEPARTMENTS } from "@/lib/departments";
import { UNITS } from "@/lib/procurement";
import { shrink } from "@/lib/shrink";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";

export function ProductForm({ l, vat }: { l?: Listing; vat: boolean }) {
  const [order, setOrder] = useState(l ? l.stock == null : false);
  return (
    <ActionForm action={saveProduct} hidden={l ? { id: l.id } : {}} buttons={[{ label: l ? "Save" : "Add the product", intent: "save" }, ...(l ? [{ label: "Delete", intent: "delete", variant: "danger" as const, confirm: `Delete "${l.name}"?` }] : [])]}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Name"><Input name="name" required maxLength={300} defaultValue={l?.name} placeholder="Lounge chair, swivel" /></Field></div>
        <Field label="Category"><Input name="category" required list="cats" maxLength={100} defaultValue={l?.category} placeholder="Start typing" /></Field>
        <datalist id="cats">{Object.values(DEPARTMENTS).flat().map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="Your code"><Input name="code" maxLength={100} defaultValue={l?.code} /></Field>
        <Field label={vat ? "Price in AED, with VAT" : "Price in AED"} hint="What the buyer pays"><Input name="price" inputMode="decimal" required defaultValue={l ? l.priceFils / 100 : ""} /></Field>
        <Field label="Sold by"><Input name="unit" list="units" required maxLength={30} defaultValue={l?.unit ?? "pcs"} /></Field>
        <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <Field label="Availability"><Select value={order ? "order" : "stock"} onChange={(e) => setOrder(e.target.value === "order")}><option value="stock">Kept in stock</option><option value="order">Made or ordered on request</option></Select></Field>
        {!order && <Field label="In stock now"><Input name="stock" inputMode="decimal" required defaultValue={l?.stock ?? ""} /></Field>}
        <Field label="Days to deliver"><Input name="leadDays" inputMode="numeric" defaultValue={l?.leadDays ?? 3} /></Field>
        <Field label="Smallest order"><Input name="minQty" inputMode="decimal" defaultValue={l?.minQty ?? 1} /></Field>
        <Field label="Brand"><Input name="brand" maxLength={100} defaultValue={l?.brand ?? ""} /></Field>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">{([["width", l?.widthMm], ["depth", l?.depthMm], ["height", l?.heightMm]] as const).map(([k, v]) => <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} mm`}><Input name={k} inputMode="numeric" defaultValue={v ?? ""} /></Field>)}</div>
        <div className="sm:col-span-2"><Field label="Description"><Textarea name="description" rows={3} maxLength={2000} defaultValue={l?.description ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Materials and details"><Textarea name="spec" rows={2} maxLength={500} defaultValue={l?.spec ?? ""} /></Field></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hidden" defaultChecked={l?.status === "hidden"} className="h-5 w-5 accent-neutral-900" />Hide it from buyers</label>
    </ActionForm>
  );
}
export function PhotoForm({ id }: { id: string }) {
  return (
    <ActionForm
      action={async (state, fd) => {
        const file = fd.get("photo");
        if (file instanceof File && file.size) fd.set("photo", await shrink(file));
        return productPhoto(state, fd);
      }}
      hidden={{ id }} buttons={[{ label: "Add the photo", variant: "secondary" }]} resetOnOk
    >
      <Field label="A photo you own" hint="Up to 6 for each product"><Input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required /></Field>
    </ActionForm>
  );
}

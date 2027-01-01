"use client";

import { useState } from "react";
import { startShop, updateShop } from "@/app/actions/market";
import type { Shop } from "@/db/schema";
import { AREAS, PAY_BY, PAY_LABEL } from "@/lib/marketplace";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Textarea } from "@/components/ui";

const aed = (fils?: number | null) => (fils ? String(fils / 100) : "");
const check = "flex items-center gap-2 rounded-full border border-neutral-300 px-3.5 py-2 text-sm has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white";

/** Opens a shop, or changes one. Someone new gets an account in the same step. */
export function ShopForm({ shop, account, start, from }: { shop?: Shop; account?: boolean; /** What their page at a studio says already. */ start?: Partial<Pick<Shop, "name" | "contactName" | "phone" | "email" | "licenceNo" | "licenceExpiry" | "trn">>; from?: string }) {
  const [transfer, setTransfer] = useState(shop?.payBy.includes("transfer") ?? false);
  const group = "space-y-4 border-t border-neutral-200 pt-6 first-of-type:border-0 first-of-type:pt-0";
  return (
    <ActionForm action={shop ? updateShop : startShop} hidden={from ? { from } : undefined} buttons={[{ label: shop ? "Save" : "Send for approval" }]} className="space-y-6">
      {account && (
        <fieldset className={group}>
          <legend className="float-left mb-3 w-full text-lg font-semibold">Your sign-in</legend>
          <div className="clear-both grid gap-4 sm:grid-cols-2"><Field label="Email"><Input name="loginEmail" type="email" autoComplete="email" required /></Field><Field label="Password" hint="At least 8 characters"><Input name="password" type="password" autoComplete="new-password" minLength={8} required /></Field></div>
        </fieldset>
      )}
      <fieldset className={group}>
        <legend className="float-left mb-3 w-full text-lg font-semibold">The shop</legend>
        <div className="clear-both grid gap-4 sm:grid-cols-2">
          <Field label="Shop name"><Input name="name" required maxLength={100} defaultValue={(shop ?? start)?.name} /></Field>
          <Field label="Colour"><input type="color" name="brandColor" defaultValue={shop?.brandColor ?? "#1d1d1f"} className="h-11 w-full cursor-pointer rounded-xl border border-neutral-300" /></Field>
          <div className="sm:col-span-2"><Field label="What you sell"><Textarea name="about" rows={3} maxLength={1000} defaultValue={shop?.about ?? ""} /></Field></div>
          <Field label="Contact person"><Input name="contactName" autoComplete="name" required defaultValue={(shop ?? start)?.contactName} /></Field>
          <Field label="Phone" hint="Buyers see it on their order"><Input name="phone" type="tel" autoComplete="tel" required defaultValue={(shop ?? start)?.phone} /></Field>
          <Field label="Shop email"><Input name="email" type="email" required defaultValue={(shop ?? start)?.email} /></Field>
        </div>
      </fieldset>
      <fieldset className={group}>
        <legend className="float-left mb-3 w-full text-lg font-semibold">Licence and VAT</legend>
        <div className="clear-both grid gap-4 sm:grid-cols-3">
          <Field label="Trade licence number"><Input name="licenceNo" required maxLength={60} defaultValue={(shop ?? start)?.licenceNo} /></Field>
          <Field label="Licence runs out"><Input name="licenceExpiry" type="date" required defaultValue={(shop ?? start)?.licenceExpiry ?? undefined} /></Field>
          <Field label="VAT number (TRN)" hint="Leave blank if not registered"><Input name="trn" inputMode="numeric" defaultValue={(shop ?? start)?.trn ?? ""} /></Field>
        </div>
      </fieldset>
      <fieldset className={group}>
        <legend className="float-left mb-3 w-full text-lg font-semibold">Delivery</legend>
        <div role="group" aria-label="You deliver to" className="clear-both flex flex-wrap gap-2">{AREAS.map((a) => <label key={a} className={check}><input type="checkbox" name="areas" value={a} defaultChecked={shop ? shop.areas.includes(a) : a === "Dubai"} className="accent-neutral-500" />{a}</label>)}</div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Delivery, AED with VAT"><Input name="delivery" inputMode="decimal" defaultValue={aed(shop?.deliveryFils)} placeholder="0" /></Field>
          <Field label="Free from, AED"><Input name="freeFrom" inputMode="decimal" defaultValue={aed(shop?.freeFromFils)} placeholder="Never" /></Field>
          <Field label="Smallest order, AED"><Input name="minOrder" inputMode="decimal" defaultValue={aed(shop?.minOrderFils)} placeholder="0" /></Field>
        </div>
        <Field label="Returns"><Textarea name="returnsNote" rows={2} maxLength={1000} defaultValue={shop?.returnsNote ?? ""} placeholder="Unused goods within 7 days" /></Field>
      </fieldset>
      <fieldset className={group}>
        <legend className="float-left mb-3 w-full text-lg font-semibold">How buyers pay you</legend>
        <div className="clear-both flex flex-wrap gap-2">{PAY_BY.map((p) => <label key={p} className={check}><input type="checkbox" name="payBy" value={p} defaultChecked={shop ? shop.payBy.includes(p) : p === "delivery"} onChange={(e) => p === "transfer" && setTransfer(e.target.checked)} className="accent-neutral-500" />{PAY_LABEL[p]}</label>)}</div>
        {transfer && <Field label="Bank details" hint="Shown to a buyer after you accept their order"><Textarea name="bankDetails" rows={3} maxLength={500} defaultValue={shop?.bankDetails ?? ""} placeholder="Account name, bank, IBAN" /></Field>}
      </fieldset>
      {!shop && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="agree" required className="mt-0.5 h-5 w-5 shrink-0 accent-neutral-900" />The licence is ours, we may sell what we list, and the photos and texts are our own. We pay the marketplace 10% of each delivered sale before VAT, unless agreed otherwise.</label>}
    </ActionForm>
  );
}

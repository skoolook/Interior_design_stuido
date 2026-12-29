import type { products } from "@/db/schema";
import { TRADES, TRADE_LABEL } from "@/lib/procurement";
import { SHAPES } from "@/lib/shapes";
import type { Say } from "@/lib/say";
import { Field, Input, Select, Textarea } from "@/components/ui";

export function ProductFields({ p, suppliers, categories, t }: { t: Say; p?: typeof products.$inferSelect; categories: string[]; suppliers: { id: string; name: string }[] }) {
  const aed = (f?: number) => (f == null ? "" : String(f / 100));
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Field label={t("Name")}><Input name="name" required defaultValue={p?.name} /></Field>
        <Field label={t("Code")}><Input name="code" required defaultValue={p?.code} /></Field>
        <Field label={t("Specification")}><Input name="spec" defaultValue={p?.spec ?? ""} /></Field>
        <Field label={t("Brand")}><Input name="brand" defaultValue={p?.brand ?? ""} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field label={t("Trade")}><Select name="trade" defaultValue={p?.trade ?? "furniture"}>{TRADES.map((k) => <option key={k} value={k}>{t(TRADE_LABEL[k])}</option>)}</Select></Field>
        <Field label={t("Unit")}><Input name="unit" required defaultValue={p?.unit ?? "pcs"} /></Field>
        <Field label={t("Cost (AED)")}><Input name="costFils" inputMode="decimal" required defaultValue={aed(p?.costFils)} /></Field>
        <Field label={t("Price (AED)")}><Input name="priceFils" inputMode="decimal" required defaultValue={aed(p?.priceFils)} /></Field>
        <Field label={t("Width (mm)")}><Input name="widthMm" inputMode="numeric" defaultValue={p?.widthMm ?? ""} /></Field>
        <Field label={t("Depth (mm)")}><Input name="depthMm" inputMode="numeric" defaultValue={p?.depthMm ?? ""} /></Field>
        <Field label={t("Height (mm)")}><Input name="heightMm" inputMode="numeric" defaultValue={p?.heightMm ?? ""} /></Field>
        <Field label={t("Reorder at")}><Input name="reorderAt" inputMode="decimal" defaultValue={p?.reorderAt ?? ""} /></Field>
        <Field label={t("Pack size")} hint={t("How many come in one pack")}><Input name="packSize" inputMode="decimal" defaultValue={p?.packSize ?? ""} /></Field>
        <Field label={t("Smallest order")} hint={t("The least they sell")}><Input name="minQty" inputMode="decimal" defaultValue={p?.minQty ?? ""} /></Field>
      </div>
      <div>
        <input type="hidden" name="imageUrl" value={p?.imageUrl ?? ""} />
        <Field label={t("Usual supplier")}><Select name="supplierId" defaultValue={p?.supplierId ?? ""}><option value="">{t("None")}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Category for customers")}><Input name="category" list="categories" defaultValue={p?.category ?? ""} /></Field>
        <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <Field label={t("Drawn in 3D as")}><Select name="shape" defaultValue={p?.shape ?? ""}><option value="">{t("Simple block")}</option>{Object.entries(SHAPES).filter(([k]) => k !== "block").sort((a, b) => t(a[1].label).localeCompare(t(b[1].label))).map(([k, s]) => <option key={k} value={k}>{t(s.label)}</option>)}</Select></Field>
      </div>
      <Field label={t("Description for customers")}><Textarea name="description" rows={3} maxLength={2000} defaultValue={p?.description ?? ""} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showcase" defaultChecked={p?.showcase ?? true} /> {t("Show it in the experience centre")}</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="labour" defaultChecked={p?.labour} /> {t("This is labour or a service, not a product")}</label>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { addStarterMaterials, importMaterials, saveMaterial } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import type { Say } from "@/lib/say";
import { AVAILABILITY, KIND_LABEL, MATERIAL_COLUMNS, MATERIAL_KINDS, PATTERNS, PATTERN_LABEL, availabilityText, soldBySheet, type Mat } from "@/lib/materials";
import { money } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listMaterials, materialUse } from "@/lib/room-service";
import { ActionForm } from "@/components/action-form";
import { swatch } from "@/components/room/swatch";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";
import { Section, Stat, linkClass } from "../procurement/parts";
import { PhotoForm } from "../photo-form";

export const metadata: Metadata = { title: "Materials" };
const STATUS: Record<(typeof AVAILABILITY)[number], string> = { available: "Available", order: "Made to order", unavailable: "Not available" };
const PER_PAGE = 60;

export default async function MaterialsPage({ searchParams }: PageProps<"/materials">) {
  const { studio, role } = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const f = { q: one("q").toLowerCase(), vendor: one("vendor"), kind: one("kind"), status: one("status") };
  const [all, use] = await Promise.all([listMaterials(studio.id), materialUse(studio.id)]);
  const rows = all.filter((m) => (!f.vendor || m.vendor === f.vendor) && (!f.kind || m.kind === f.kind) && (!f.status || m.status === f.status) && `${m.name} ${m.code} ${m.vendor}`.toLowerCase().includes(f.q));
  const page = Math.max(1, Number(one("page")) || 1);
  const manage = can(role, "manage_catalogue");
  const costs = can(role, "view_costs");
  const link = (n: number) => `/materials?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(n) })}`;
  const vendors = [...new Set(all.map((m) => m.vendor))].sort();
  const { t, around, list } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Materials")} description={t("Laminates, veneers, stone, tiles, fabrics and paints from your vendors' catalogues. What you mark here decides what clients can pick in 3D.")} actions={<Link href="/materials/prices" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">{t("UAE market prices")}</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Materials")} value={String(all.length)} />
        <Stat label={t("Vendors")} value={String(vendors.length)} />
        <Stat label={t("Made to order")} value={String(all.filter((m) => m.status === "order").length)} />
        <Stat label={t("Not available")} value={String(all.filter((m) => m.status === "unavailable").length)} alert={all.some((m) => m.status === "unavailable" && use.has(m.id))} hint={all.some((m) => m.status === "unavailable" && use.has(m.id)) ? t("Some are used in rooms") : undefined} />
      </div>
      <form className="mb-6 flex flex-wrap gap-2" role="search">
        <Input name="q" type="search" defaultValue={f.q} placeholder={t("Search name or code")} aria-label={t("Search materials")} className="min-w-44 flex-1" />
        <Select name="vendor" defaultValue={f.vendor} aria-label={t("Vendor")} className="w-auto max-w-full"><option value="">{t("All vendors")}</option>{vendors.map((v) => <option key={v}>{v}</option>)}</Select>
        <Select name="kind" defaultValue={f.kind} aria-label={t("Type")} className="w-auto"><option value="">{t("All types")}</option>{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</Select>
        <Select name="status" defaultValue={f.status} aria-label={t("Availability")} className="w-auto"><option value="">{t("Any availability")}</option>{AVAILABILITY.map((s) => <option key={s} value={s}>{t(STATUS[s])}</option>)}</Select>
        <Button>{t("Show")}</Button>
      </form>
      {all.length === 0 ? (
        <Card className="mb-6 text-center">
          <h2 className="text-xl font-semibold tracking-tight">{t("No materials yet")}</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">{t("Import a vendor's list below, or start with a sample set. The sample vendors are made up; replace them with your own.")}</p>
          {manage && <div className="mt-5 inline-block"><ActionForm action={addStarterMaterials} buttons={[{ label: "Add sample materials" }]} /></div>}
        </Card>
      ) : rows.length === 0 ? <p className="mb-6 text-neutral-600">{t("Nothing matches.")}</p> : (
        <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {rows.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((m) => (
            <li key={m.id} className="overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
              <span aria-hidden className="block h-24" style={swatch(m)} />
              <div className="p-3 sm:p-4">
                <p className="font-medium leading-snug"><bdi>{m.name}</bdi></p>
                <p className="text-xs text-neutral-600">{list([m.vendor, m.code])}</p>
                <p className="mt-2 flex flex-wrap gap-1.5"><Tag tone={m.status === "available" ? "quiet" : m.status === "order" ? "amber" : "red"}>{m.status === "order" && m.leadDays ? t("{n} days to order", { n: m.leadDays }) : t(availabilityText(m))}</Tag>{use.has(m.id) && <Tag tone="outline">{t(use.get(m.id) === 1 ? "In one room" : "In {n} rooms", { n: use.get(m.id)! })}</Tag>}</p>
                {costs && <p className="mt-2 text-xs tabular-nums text-neutral-600">{m.costFils ? t(soldBySheet(m) ? "{sum} per sheet" : "{sum} per sqm", { sum: money(m.costFils) }) : t("Adds {n}% to furniture", { n: m.upliftPct })}</p>}
                {manage && <details className="mt-3"><summary className="text-xs font-medium">{t("Change")}</summary><div className="mt-3 space-y-3"><ActionForm action={saveMaterial} hidden={{ id: m.id }} buttons={[{ label: "Save", intent: "save" }, { label: "Remove", intent: "retire", variant: "danger" }]}><MaterialFields t={t} m={m} /></ActionForm><PhotoForm target={{ materialId: m.id }} label={m.photo ? "Change photo" : "Add a photo"} /></div></details>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label={t("Pages")} className="mb-6 flex justify-between text-sm">{page > 1 ? <Link className={linkClass} href={link(page - 1)}>{t("Previous")}</Link> : <span />}{rows.length > page * PER_PAGE && <Link className={linkClass} href={link(page + 1)}>{t("Next")}</Link>}</nav>
      {manage && (
        <>
          <Section title={t("Import a vendor's list")}>
            <div className="p-5">
              <ActionForm action={importMaterials} buttons={[{ label: "Import" }]}>
                <p className="text-sm text-neutral-600">{t("A CSV file with a heading row, in any order: {words}. A vendor and code that already exist are updated, so send the same list again whenever availability changes.", { words: MATERIAL_COLUMNS.join(", ") })}</p>
                <Field label={t("File (CSV)")}><input type="file" name="file" accept=".csv,.tsv,.txt,text/csv" required className="block w-full text-sm" /></Field>
              </ActionForm>
            </div>
          </Section>
          <Section title={t("Add one material")}><details className="p-5"><summary className="text-sm font-medium">{t("New material")}</summary><ActionForm action={saveMaterial} buttons={[{ label: "Add material", intent: "save" }]} className="mt-4" resetOnOk><MaterialFields t={t} /></ActionForm></details></Section>
        </>
      )}
    </div>
  );
}

function MaterialFields({ m, t }: { m?: Mat; t: Say }) {
  return (
    <div className="grid gap-3">
      <Field label={t("Availability")}><Select name="status" defaultValue={m?.status ?? "available"}>{AVAILABILITY.map((s) => <option key={s} value={s}>{t(STATUS[s])}</option>)}</Select></Field>
      <Field label={t("Days to order")}><Input name="leadDays" inputMode="numeric" defaultValue={m?.leadDays ?? ""} /></Field>
      <Field label={t("Cost per sheet or sqm (AED)")}><Input name="costFils" inputMode="decimal" defaultValue={m ? m.costFils / 100 : ""} /></Field>
      <Field label={t("Added to furniture price (%)")}><Input name="upliftPct" inputMode="numeric" defaultValue={m?.upliftPct ?? 0} /></Field>
      <Field label={t("Name")}><Input name="name" required defaultValue={m?.name} /></Field>
      <Field label={t("Vendor")}><Input name="vendor" required defaultValue={m?.vendor} /></Field>
      <Field label={t("Code")}><Input name="code" required defaultValue={m?.code} /></Field>
      <Field label={t("Type")}><Select name="kind" defaultValue={m?.kind}>{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</Select></Field>
      <Field label={t("Look")}><Select name="pattern" defaultValue={m?.pattern}>{PATTERNS.map((p) => <option key={p} value={p}>{t(PATTERN_LABEL[p])}</option>)}</Select></Field>
      <Field label={t("Colour")}><Input name="colour" type="color" defaultValue={m?.colour ?? "#c9b79c"} className="h-10 p-1" /></Field>
      <Field label={t("Sheet length (mm)")}><Input name="sheetL" inputMode="numeric" defaultValue={m?.sheetL ?? ""} /></Field>
      <Field label={t("Sheet width (mm)")}><Input name="sheetW" inputMode="numeric" defaultValue={m?.sheetW ?? ""} /></Field>
    </div>
  );
}

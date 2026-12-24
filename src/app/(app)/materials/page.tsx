import type { Metadata } from "next";
import Link from "next/link";
import { addStarterMaterials, importMaterials, saveMaterial } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import { AVAILABILITY, KIND_LABEL, MATERIAL_COLUMNS, MATERIAL_KINDS, PATTERNS, availabilityText, soldBySheet, type Mat } from "@/lib/materials";
import { money, plural } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listMaterials, materialUse } from "@/lib/room-service";
import { ActionForm } from "@/components/action-form";
import { swatch } from "@/components/room/swatch";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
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
  return (
    <>
      <PageHeader title="Materials" description="Laminates, veneers, stone, tiles, fabrics and paints from your vendors' catalogues. What you mark here decides what clients can pick in 3D." actions={<Link href="/materials/prices" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">UAE market prices</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Materials" value={String(all.length)} />
        <Stat label="Vendors" value={String(vendors.length)} />
        <Stat label="Made to order" value={String(all.filter((m) => m.status === "order").length)} />
        <Stat label="Not available" value={String(all.filter((m) => m.status === "unavailable").length)} alert={all.some((m) => m.status === "unavailable" && use.has(m.id))} hint={all.some((m) => m.status === "unavailable" && use.has(m.id)) ? "Some are used in rooms" : undefined} />
      </div>
      <form className="mb-6 flex flex-wrap gap-2" role="search">
        <Input name="q" type="search" defaultValue={f.q} placeholder="Search name or code" aria-label="Search materials" className="min-w-44 flex-1" />
        <Select name="vendor" defaultValue={f.vendor} aria-label="Vendor" className="w-auto max-w-full"><option value="">All vendors</option>{vendors.map((v) => <option key={v}>{v}</option>)}</Select>
        <Select name="kind" defaultValue={f.kind} aria-label="Type" className="w-auto"><option value="">All types</option>{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select>
        <Select name="status" defaultValue={f.status} aria-label="Availability" className="w-auto"><option value="">Any availability</option>{AVAILABILITY.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</Select>
        <Button>Show</Button>
      </form>
      {all.length === 0 ? (
        <Card className="mb-6 text-center">
          <h2 className="text-xl font-semibold tracking-tight">No materials yet</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">Import a vendor&apos;s list below, or start with a sample set. The sample vendors are made up; replace them with your own.</p>
          {manage && <div className="mt-5 inline-block"><ActionForm action={addStarterMaterials} buttons={[{ label: "Add sample materials" }]} /></div>}
        </Card>
      ) : rows.length === 0 ? <p className="mb-6 text-neutral-600">Nothing matches.</p> : (
        <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {rows.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((m) => (
            <li key={m.id} className="overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
              <span aria-hidden className="block h-24" style={swatch(m)} />
              <div className="p-3 sm:p-4">
                <p className="font-medium leading-snug">{m.name}</p>
                <p className="text-xs text-neutral-600">{m.vendor}, {m.code}</p>
                <p className="mt-2 flex flex-wrap gap-1.5"><Tag tone={m.status === "available" ? "quiet" : m.status === "order" ? "amber" : "red"}>{availabilityText(m)}</Tag>{use.has(m.id) && <Tag tone="outline">In {plural(use.get(m.id)!, "room")}</Tag>}</p>
                {costs && <p className="mt-2 text-xs tabular-nums text-neutral-600">{m.costFils ? `${money(m.costFils)} per ${soldBySheet(m) ? "sheet" : "sqm"}` : `Adds ${m.upliftPct}% to furniture`}</p>}
                {manage && <details className="mt-3"><summary className="text-xs font-medium">Change</summary><div className="mt-3 space-y-3"><ActionForm action={saveMaterial} hidden={{ id: m.id }} buttons={[{ label: "Save", intent: "save" }, { label: "Remove", intent: "retire", variant: "danger" }]}><MaterialFields m={m} /></ActionForm><PhotoForm target={{ materialId: m.id }} label={m.photo ? "Change photo" : "Add a photo"} /></div></details>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Pages" className="mb-6 flex justify-between text-sm">{page > 1 ? <Link className={linkClass} href={link(page - 1)}>Previous</Link> : <span />}{rows.length > page * PER_PAGE && <Link className={linkClass} href={link(page + 1)}>Next</Link>}</nav>
      {manage && (
        <>
          <Section title="Import a vendor's list">
            <div className="p-5">
              <ActionForm action={importMaterials} buttons={[{ label: "Import" }]}>
                <p className="text-sm text-neutral-600">A CSV file with a heading row, in any order: {MATERIAL_COLUMNS.join(", ")}. A vendor and code that already exist are updated, so send the same list again whenever availability changes.</p>
                <Field label="File (CSV)"><input type="file" name="file" accept=".csv,.tsv,.txt,text/csv" required className="block w-full text-sm" /></Field>
              </ActionForm>
            </div>
          </Section>
          <Section title="Add one material"><details className="p-5"><summary className="text-sm font-medium">New material</summary><ActionForm action={saveMaterial} buttons={[{ label: "Add material", intent: "save" }]} className="mt-4" resetOnOk><MaterialFields /></ActionForm></details></Section>
        </>
      )}
    </>
  );
}

function MaterialFields({ m }: { m?: Mat }) {
  return (
    <div className="grid gap-3">
      <Field label="Availability"><Select name="status" defaultValue={m?.status ?? "available"}>{AVAILABILITY.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</Select></Field>
      <Field label="Days to order"><Input name="leadDays" inputMode="numeric" defaultValue={m?.leadDays ?? ""} /></Field>
      <Field label="Cost per sheet or sqm (AED)"><Input name="costFils" inputMode="decimal" defaultValue={m ? m.costFils / 100 : ""} /></Field>
      <Field label="Added to furniture price (%)"><Input name="upliftPct" inputMode="numeric" defaultValue={m?.upliftPct ?? 0} /></Field>
      <Field label="Name"><Input name="name" required defaultValue={m?.name} /></Field>
      <Field label="Vendor"><Input name="vendor" required defaultValue={m?.vendor} /></Field>
      <Field label="Code"><Input name="code" required defaultValue={m?.code} /></Field>
      <Field label="Type"><Select name="kind" defaultValue={m?.kind}>{MATERIAL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></Field>
      <Field label="Look"><Select name="pattern" defaultValue={m?.pattern}>{PATTERNS.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</Select></Field>
      <Field label="Colour"><Input name="colour" type="color" defaultValue={m?.colour ?? "#c9b79c"} className="h-10 p-1" /></Field>
      <Field label="Sheet length (mm)"><Input name="sheetL" inputMode="numeric" defaultValue={m?.sheetL ?? ""} /></Field>
      <Field label="Sheet width (mm)"><Input name="sheetW" inputMode="numeric" defaultValue={m?.sheetW ?? ""} /></Field>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { storageOf } from "@/lib/storage";
import { removeStudio } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Restore } from "./restore-form";

export const metadata: Metadata = { title: "Backup" };

export default async function BackupPage() {
  const { studio, studios } = await requirePermission("manage_settings");
  const [{ backedUpAt }, store] = await Promise.all([getStudioSettings(studio.id), storageOf(studio.id)]);
  const mb = (b: number) => (b < 1_048_576 ? `${Math.ceil(b / 1024)} KB` : `${(b / 1_048_576).toFixed(b < 10_485_760 ? 1 : 0)} MB`);
  const full = Math.min(100, Math.round((store.used / store.limit) * 100));
  const { t, ago, around, back } = await tongue();
  return (
    <div {...around}>
      <Link href="/settings" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Studio settings")}</Link>
      <div className="mt-3"><PageHeader title={t("Backup")} description={t("Keep a copy of your data on your own computer.")} /></div>
      <div className="grid max-w-5xl items-start gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-semibold tracking-tight">{t("Save a copy")}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{backedUpAt ? t("Last copy saved {ago}.", { ago: ago(backedUpAt) }) : t("No copy saved yet.")}</p>
          <a href="/settings/backup/file" download className="press inline-block rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700">{t("Download the backup")}</a>
          <h3 className="mt-6 text-sm font-semibold">{t("What is in it")}</h3>
          <p className="mt-1 text-sm text-neutral-600">{t("Leads, clients, quotations, 3D rooms, products, materials, suppliers, orders, bills, payments, stock, tasks, settings, and every photo and file.")}</p>
          <h3 className="mt-4 text-sm font-semibold">{t("What isn't")}</h3>
          <p className="mt-1 text-sm text-neutral-600">{t("Passwords, notifications, open invitations and marketplace shops.")}</p>
          <p className="mt-4 rounded-2xl bg-neutral-100 p-4 text-sm">{t("The file holds your costs and your clients' details, so keep it somewhere only you can open.")}</p>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold tracking-tight">{t("Put a copy back")}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{t("It opens as a new studio beside this one. Nothing you have now is changed.")}</p>
          <Restore />
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold tracking-tight">{t("Photos and files")}</h2>
          <p className="mt-1 text-sm text-neutral-600">{t("{a} of {b} used", { a: mb(store.used), b: mb(store.limit) })}</p>
          <span role="img" aria-label={t("{n}% full", { n: full })} className="mt-4 block h-2.5 rounded-full bg-neutral-200"><span className={`block h-2.5 rounded-full ${full >= 90 ? "bg-red-700" : "bg-neutral-900"}`} style={{ width: `${full}%` }} /></span>
          {store.used > 0 && <ul className="mt-4 space-y-1.5 text-sm">{store.parts.filter((p) => p.bytes).sort((a, b) => b.bytes - a.bytes).map((p) => <li key={p.label} className="flex justify-between gap-4"><span>{t(p.label)}</span><span className="tabular-nums text-neutral-600">{mb(p.bytes)}</span></li>)}</ul>}
          <p className="mt-4 text-sm text-neutral-600">{t("Photos are made smaller before they are kept. When it is full, new uploads stop and everything else goes on.")}</p>
        </Card>
        {studios.length > 1 && (
          <Card className="p-6 md:col-start-2">
            <h2 className="text-lg font-semibold tracking-tight">{t("Delete this studio")}</h2>
            <p className="mb-4 mt-1 text-sm text-neutral-600">{t("For a copy you only tried out. {name} and everything in it goes for the whole team, and only a backup can bring it back. Download one first.", { name: studio.name })}</p>
            <ActionForm action={removeStudio} buttons={[{ label: "Delete it for good", variant: "danger", confirm: t("Delete {name} and everything in it?", { name: studio.name }) }]}>
              <Field label={t("Type the studio's name")}><Input name="name" autoComplete="off" maxLength={200} required /></Field>
            </ActionForm>
          </Card>
        )}
      </div>
    </div>
  );
}

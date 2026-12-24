import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { timeAgo } from "@/lib/leads";
import { removeStudio } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { Restore } from "./restore-form";

export const metadata: Metadata = { title: "Backup" };

export default async function BackupPage() {
  const { studio, studios } = await requirePermission("manage_settings");
  const { backedUpAt } = await getStudioSettings(studio.id);
  return (
    <>
      <Link href="/settings" className="text-sm text-neutral-600 hover:text-neutral-900">← Studio settings</Link>
      <div className="mt-3"><PageHeader title="Backup" description="Keep a copy of your data on your own computer." /></div>
      <div className="grid max-w-5xl items-start gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-semibold tracking-tight">Save a copy</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{backedUpAt ? `The last copy was saved ${timeAgo(backedUpAt)}.` : "No copy has been saved yet."}</p>
          <a href="/settings/backup/file" download className="press inline-block rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700">Download the backup</a>
          <h3 className="mt-6 text-sm font-semibold">What is in it</h3>
          <p className="mt-1 text-sm text-neutral-600">Leads, clients, quotations, 3D rooms, products, materials, suppliers, orders, bills, payments, stock, tasks, settings, and every photo and file.</p>
          <h3 className="mt-4 text-sm font-semibold">What isn&apos;t</h3>
          <p className="mt-1 text-sm text-neutral-600">Passwords, notifications, open invitations and marketplace shops.</p>
          <p className="mt-4 rounded-2xl bg-neutral-100 p-4 text-sm">The file holds your costs and your clients&apos; details, so keep it somewhere only you can open.</p>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold tracking-tight">Put a copy back</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">It opens as a new studio beside this one. Nothing you have now is changed.</p>
          <Restore />
        </Card>
        {studios.length > 1 && (
          <Card className="p-6 md:col-start-2">
            <h2 className="text-lg font-semibold tracking-tight">Delete this studio</h2>
            <p className="mb-4 mt-1 text-sm text-neutral-600">For a copy you only tried out. &quot;{studio.name}&quot; and everything in it goes for the whole team, and only a backup can bring it back. Download one first.</p>
            <ActionForm action={removeStudio} buttons={[{ label: "Delete it for good", variant: "danger", confirm: `Delete "${studio.name}" and everything in it?` }]}>
              <Field label="Type the studio's name"><Input name="name" autoComplete="off" maxLength={200} required /></Field>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}

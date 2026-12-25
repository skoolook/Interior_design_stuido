import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { timeAgo } from "@/lib/leads";
import { Card, PageHeader } from "@/components/ui";
import { AccountsKeyForm, AccountsSettingsForm, ProcurementSettingsForm, SettingsForm, SpeedToLeadForm } from "./settings-form";

export const metadata: Metadata = { title: "Studio settings" };

export default async function SettingsPage() {
  const { studio } = await requirePermission("manage_settings");
  const settings = await getStudioSettings(studio.id);
  return (
    <>
      <PageHeader title="Studio settings" description="Your brand, your rules for money, and your data." />
      <Card className="max-w-xl">
        <SettingsForm
          name={studio.name}
          trn={studio.trn}
          address={studio.address}
          logoUrl={studio.logoUrl}
          brandColor={studio.brandColor}
          minMarginPct={studio.minMarginPct}
          paymentTerms={studio.paymentTerms}
        />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">Sales</h2>
        <SpeedToLeadForm minutes={settings.speedToLeadMinutes} />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">Procurement</h2>
        <ProcurementSettingsForm limit={settings.poApprovalLimitAed} minQuotes={settings.minQuotes} />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">Accounts</h2>
        <AccountsSettingsForm
          autoApproveBillsAed={settings.autoApproveBillsAed}
          codeMaterials={settings.codeMaterials}
          codeInputVat={settings.codeInputVat}
          codePayables={settings.codePayables}
          codeBank={settings.codeBank}
        />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-1 font-semibold">Backup</h2>
        <p className="mb-4 text-sm text-neutral-600">{settings.backedUpAt ? `Last copy saved ${timeAgo(settings.backedUpAt)}.` : "No copy saved yet."} One file holds everything in this studio, and can be put back.</p>
        <Link href="/settings/backup" className="press inline-block rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-neutral-100">Save or restore a copy</Link>
      </Card>
      <Card className="mt-6 max-w-xl" id="accounts-key">
        <h2 className="mb-1 font-semibold">Link your accounting software</h2>
        <AccountsKeyForm active={!!settings.accountsKeyHash} />
      </Card>
    </>
  );
}

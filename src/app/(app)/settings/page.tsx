import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { Card, PageHeader } from "@/components/ui";
import { AccountsKeyForm, AccountsSettingsForm, ProcurementSettingsForm, SettingsForm, SpeedToLeadForm } from "./settings-form";

export const metadata: Metadata = { title: "Studio settings" };

export default async function SettingsPage() {
  const { studio } = await requirePermission("manage_settings");
  const settings = await getStudioSettings(studio.id);
  return (
    <>
      <PageHeader title="Studio settings" description="Branding and commercial defaults for your studio." />
      <Card className="max-w-xl">
        <SettingsForm
          name={studio.name}
          trn={studio.trn}
          address={studio.address}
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
      <Card className="mt-6 max-w-xl" id="accounts-key">
        <h2 className="mb-1 font-semibold">Link your accounting software</h2>
        <AccountsKeyForm active={!!settings.accountsKeyHash} />
      </Card>
    </>
  );
}

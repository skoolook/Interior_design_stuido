import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm, SpeedToLeadForm } from "./settings-form";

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
          brandColor={studio.brandColor}
          minMarginPct={studio.minMarginPct}
          paymentTerms={studio.paymentTerms}
        />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">Sales</h2>
        <SpeedToLeadForm minutes={settings.speedToLeadMinutes} />
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Studio settings" };

export default async function SettingsPage() {
  const { studio } = await requirePermission("manage_settings");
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
    </>
  );
}

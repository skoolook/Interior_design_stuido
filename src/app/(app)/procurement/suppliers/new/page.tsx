import type { Metadata } from "next";
import { procurementContext } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { Card, PageHeader } from "@/components/ui";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Add supplier" };

export default async function NewSupplierPage() {
  await procurementContext("manage_procurement");
  const { t, around } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Add supplier")} />
      <Card><SupplierForm t={t} /></Card>
    </div>
  );
}

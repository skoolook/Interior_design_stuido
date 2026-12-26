import type { Metadata } from "next";
import { procurementContext } from "@/lib/procurement-data";
import { Card, PageHeader } from "@/components/ui";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Add supplier" };

export default async function NewSupplierPage() {
  await procurementContext("manage_procurement");
  return (
    <>
      <PageHeader title="Add supplier" />
      <Card><SupplierForm /></Card>
    </>
  );
}

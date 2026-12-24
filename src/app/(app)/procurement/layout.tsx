import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/roles";
import { Tabs } from "./tabs";

export default async function ProcurementLayout({ children }: LayoutProps<"/procurement">) {
  const { role } = await requirePermission("view_procurement");
  const tabs = [
    { href: "/procurement", label: "Overview" },
    { href: "/procurement/orders", label: "Orders" },
  ];
  if (can(role, "view_costs"))
    tabs.push(
      { href: "/procurement/suppliers", label: "Suppliers" },
      { href: "/procurement/invoices", label: "Invoices" },
      { href: "/procurement/prices", label: "Price book" },
    );
  return (
    <>
      <Tabs tabs={tabs} />
      {children}
    </>
  );
}

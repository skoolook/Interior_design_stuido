import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/roles";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function ProcurementLayout({ children }: LayoutProps<"/procurement">) {
  const { t, around } = await tongue();
  const { role } = await requirePermission("view_procurement");
  const tabs = [
    { href: "/procurement", label: t("Overview") },
    { href: "/procurement/orders", label: t("Orders") },
  ];
  if (can(role, "manage_procurement")) tabs.push({ href: "/procurement/desk", label: t("Supplier desk") }, { href: "/procurement/stock", label: t("Store") });
  if (can(role, "receive_goods") || can(role, "view_costs")) tabs.push({ href: "/procurement/workshop", label: t("Workshop") });
  if (can(role, "view_costs"))
    tabs.push(
      { href: "/procurement/checks", label: t("Order checks") },
      { href: "/procurement/suppliers", label: t("Suppliers") },
      { href: "/procurement/library", label: t("Living library") },
      { href: "/procurement/invoices", label: t("Invoices") },
      { href: "/procurement/prices", label: t("Price book") },
    );
  if (can(role, "approve_spend")) tabs.push({ href: "/procurement/profit", label: t("Profit") });
  return (
    <>
      <div {...around}><Tabs label={t("Procurement")} tabs={tabs} /></div>
      {children}
    </>
  );
}

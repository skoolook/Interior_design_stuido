import { requireStudio } from "@/lib/auth";
import { SALES_DESK, SELLING_ROLES } from "@/lib/leads";
import { can } from "@/lib/roles";
import { redirect } from "next/navigation";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function CustomersLayout({ children }: LayoutProps<"/customers">) {
  const { role } = await requireStudio();
  if (!SALES_DESK.includes(role)) redirect("/dashboard?denied=1");
  const { t, around } = await tongue();
  return (
    <>
      <div {...around}><Tabs label={t("Customers")} tabs={[{ href: "/customers", label: "Database" }, ...(SELLING_ROLES.includes(role) ? [{ href: "/customers/calls", label: "My call list" }] : []), { href: "/customers/funnel", label: "Sales funnel" }, { href: "/customers/forecast", label: "Forecast" }, { href: "/customers/partners", label: "Partners" }, ...(can(role, "manage_team") ? [{ href: "/customers/campaigns", label: "Campaigns" }, { href: "/customers/plans", label: "Follow-up plans" }, { href: "/customers/reviews", label: "Reviews" }] : [])].map((x) => ({ ...x, label: t(x.label) }))} /></div>
      {children}
    </>
  );
}

import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { seesMoves } from "@/lib/move-service";
import { can } from "@/lib/roles";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function LogisticsLayout({ children }: LayoutProps<"/logistics">) {
  const { t, around } = await tongue();
  const { role } = await requirePermission("view_procurement");
  if (!seesMoves({ role })) redirect("/dashboard?denied=1");
  const tabs = [{ href: "/logistics", label: t("Trips") }, { href: "/logistics/passes", label: t("Gate passes") }, ...(can(role, "manage_procurement") ? [{ href: "/logistics/setup", label: t("Trucks and papers") }] : [])];
  return (<><div {...around}><Tabs label={t("Trips and gates")} tabs={tabs} /></div>{children}</>);
}

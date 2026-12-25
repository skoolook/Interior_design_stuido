import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { seesMoves } from "@/lib/move-service";
import { can } from "@/lib/roles";
import { Tabs } from "../tabs";

export default async function LogisticsLayout({ children }: LayoutProps<"/logistics">) {
  const { role } = await requirePermission("view_procurement");
  if (!seesMoves({ role })) redirect("/dashboard?denied=1");
  const tabs = [{ href: "/logistics", label: "Trips" }, { href: "/logistics/passes", label: "Gate passes" }, ...(can(role, "manage_procurement") ? [{ href: "/logistics/setup", label: "Trucks and papers" }] : [])];
  return (<><Tabs label="Trips and gates" tabs={tabs} />{children}</>);
}

import { requireStudio } from "@/lib/auth";
import { SELLING_ROLES } from "@/lib/leads";
import { can } from "@/lib/roles";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function TeamLayout({ children }: LayoutProps<"/team">) {
  const { role } = await requireStudio();
  if (role === "partner") return children;
  const manage = can(role, "manage_team");
  const { t, around } = await tongue();
  return (
    <>
      <div {...around}><Tabs
        label={t("Team")}
        tabs={[
          { href: "/team", label: t("People") },
          { href: "/team/off", label: t("Time off") },
          ...(manage ? [{ href: "/team/departments", label: t("Departments") }] : []),
          { href: "/team/week", label: manage ? t("Weekly reports") : t("My week") },
          { href: "/team/day", label: manage ? t("Daily reports") : t("My daily report") },
          ...(manage || SELLING_ROLES.includes(role) ? [{ href: "/team/results", label: manage ? t("Sales results") : t("My results") }] : []),
          ...(manage ? [{ href: "/team/targets", label: t("Targets") }] : []),
        ]}
      /></div>
      {children}
    </>
  );
}

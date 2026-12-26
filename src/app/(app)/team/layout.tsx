import { requireStudio } from "@/lib/auth";
import { SELLING_ROLES } from "@/lib/leads";
import { can } from "@/lib/roles";
import { Tabs } from "../tabs";

export default async function TeamLayout({ children }: LayoutProps<"/team">) {
  const { role } = await requireStudio();
  if (role === "partner") return children;
  const manage = can(role, "manage_team");
  return (
    <>
      <Tabs
        label="Team"
        tabs={[
          { href: "/team", label: "People" },
          { href: "/team/off", label: "Time off" },
          ...(manage ? [{ href: "/team/departments", label: "Departments" }] : []),
          { href: "/team/week", label: manage ? "Weekly reports" : "My week" },
          { href: "/team/day", label: manage ? "Daily reports" : "My daily report" },
          ...(manage || SELLING_ROLES.includes(role) ? [{ href: "/team/results", label: manage ? "Sales results" : "My results" }] : []),
          ...(manage ? [{ href: "/team/targets", label: "Targets" }] : []),
        ]}
      />
      {children}
    </>
  );
}

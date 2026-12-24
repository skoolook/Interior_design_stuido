import { requirePermission } from "@/lib/auth";
import { Tabs } from "../tabs";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  await requirePermission("approve_spend");
  return (
    <>
      <Tabs
        label="Accounts"
        tabs={[
          { href: "/accounts", label: "Overview" },
          { href: "/accounts/audit", label: "Bill audit" },
          { href: "/accounts/export", label: "Export and link" },
        ]}
      />
      {children}
    </>
  );
}

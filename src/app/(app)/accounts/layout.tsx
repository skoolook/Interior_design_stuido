import { requirePermission } from "@/lib/auth";
import { Tabs } from "../tabs";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  await requirePermission("manage_money");
  return (
    <>
      <Tabs
        label="Accounts"
        tabs={[
          { href: "/accounts", label: "Overview" },
          { href: "/accounts/bank", label: "Bank" },
          { href: "/accounts/audit", label: "Bill audit" },
          { href: "/accounts/rewards", label: "Rewards" },
          { href: "/accounts/e-invoicing", label: "E-invoicing" },
          { href: "/accounts/export", label: "Export and link" },
        ]}
      />
      {children}
    </>
  );
}

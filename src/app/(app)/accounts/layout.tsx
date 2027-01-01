import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/roles";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  const ctx = await requirePermission("manage_money");
  const { t, around } = await tongue();
  return (
    <>
      <div {...around}><Tabs
        label={t("Accounts")}
        tabs={[
          { href: "/accounts", label: t("Overview") },
          { href: "/accounts/bank", label: t("Bank") },
          ...(can(ctx.role, "view_pay") ? [{ href: "/accounts/salaries", label: t("Salaries") }] : []),
          { href: "/accounts/audit", label: t("Bill audit") },
          ...(can(ctx.role, "view_pay") ? [{ href: "/accounts/tax", label: t("Corporate tax") }] : []),
          { href: "/accounts/rewards", label: t("Rewards") },
          { href: "/accounts/e-invoicing", label: t("E-invoicing") },
          { href: "/accounts/export", label: t("Export and link") },
        ]}
      /></div>
      {children}
    </>
  );
}

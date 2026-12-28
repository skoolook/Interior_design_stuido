import { requirePermission } from "@/lib/auth";
import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  await requirePermission("manage_money");
  const { t, around } = await tongue();
  return (
    <>
      <div {...around}><Tabs
        label={t("Accounts")}
        tabs={[
          { href: "/accounts", label: t("Overview") },
          { href: "/accounts/bank", label: t("Bank") },
          { href: "/accounts/audit", label: t("Bill audit") },
          { href: "/accounts/rewards", label: t("Rewards") },
          { href: "/accounts/e-invoicing", label: t("E-invoicing") },
          { href: "/accounts/export", label: t("Export and link") },
        ]}
      /></div>
      {children}
    </>
  );
}

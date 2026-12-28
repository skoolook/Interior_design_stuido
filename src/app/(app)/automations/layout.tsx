import { tongue } from "@/lib/tongue";
import { Tabs } from "../tabs";

export default async function AutomationsLayout({ children }: LayoutProps<"/automations">) {
  const { t, around } = await tongue();
  return (
    <div {...around}>
      <Tabs label={t("Automations")} tabs={[{ href: "/automations", label: "Ready-made" }, { href: "/automations/own", label: "Your own" }, { href: "/automations/messages", label: "Ready messages" }, { href: "/automations/enquiries", label: "Enquiry page and visits" }].map((x) => ({ ...x, label: t(x.label) }))} />
      {children}
    </div>
  );
}

import { Tabs } from "../tabs";

export default function AutomationsLayout({ children }: LayoutProps<"/automations">) {
  return (
    <>
      <Tabs label="Automations" tabs={[{ href: "/automations", label: "Reminders" }, { href: "/automations/messages", label: "Ready messages" }, { href: "/automations/enquiries", label: "Enquiry page and visits" }]} />
      {children}
    </>
  );
}

import { Tabs } from "../tabs";

export default function AutomationsLayout({ children }: LayoutProps<"/automations">) {
  return (
    <>
      <Tabs label="Automations" tabs={[{ href: "/automations", label: "Ready-made" }, { href: "/automations/own", label: "Your own" }, { href: "/automations/messages", label: "Ready messages" }, { href: "/automations/enquiries", label: "Enquiry page and visits" }]} />
      {children}
    </>
  );
}

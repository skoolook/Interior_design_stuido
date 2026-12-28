import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteItem, updateItem } from "@/app/actions/procurement";
import { putBack } from "@/app/actions/stock";
import { getItem, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { ItemFields } from "../../item-fields";

export const metadata: Metadata = { title: "Edit item" };

export default async function ItemPage({ params }: PageProps<"/procurement/items/[id]">) {
  const { studioId } = await procurementContext("manage_procurement");
  const item = await getItem(studioId, (await params).id);
  if (!item) notFound();
  const { t, qty, around, back } = await tongue();
  return (
    <div {...around}>
      <Link href={`/procurement/projects/${item.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Back to the job")}</Link>
      <div className="mt-2" />
      <PageHeader title={item.name} description={item.ordered > 0 ? t("{n} already on order or from your store. Orders and quote requests keep the wording they were sent with.", { n: qty(item.ordered, item.unit) }) : undefined} />
      <Card className="mb-6">
        <ActionForm action={updateItem} hidden={{ id: item.id }} buttons={[{ label: "Save item" }]}><ItemFields t={t} item={item} /></ActionForm>
      </Card>
      {item.stock > 0 && (
        <Card className="mb-6">
          <h2 className="mb-1 font-semibold">{t("From your store")}</h2>
          <p className="mb-4 text-sm text-neutral-600">{t("{n} is kept for this job.", { n: qty(item.stock, item.unit) })}</p>
          <ActionForm action={putBack} hidden={{ id: item.id }} buttons={[{ label: "Put it back on the shelf", variant: "secondary", confirm: t("Put it back? It will be on the list to buy again.") }]}>{null}</ActionForm>
        </Card>
      )}
      {item.ordered === 0 && (
        <Card>
          <ActionForm action={deleteItem} hidden={{ id: item.id }} buttons={[{ label: "Remove from schedule", variant: "danger", confirm: t("Remove {what} from the schedule?", { what: item.name }) }]} />
        </Card>
      )}
    </div>
  );
}

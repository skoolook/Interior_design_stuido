import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteItem, updateItem } from "@/app/actions/procurement";
import { putBack } from "@/app/actions/stock";
import { qtyText } from "@/lib/procurement";
import { getItem, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { ItemFields } from "../../item-fields";

export const metadata: Metadata = { title: "Edit item" };

export default async function ItemPage({ params }: PageProps<"/procurement/items/[id]">) {
  const { studioId } = await procurementContext("manage_procurement");
  const item = await getItem(studioId, (await params).id);
  if (!item) notFound();
  return (
    <>
      <Link href={`/procurement/projects/${item.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">← Back to the job</Link>
      <div className="mt-2" />
      <PageHeader title={item.name} description={item.ordered > 0 ? `${qtyText(item.ordered, item.unit)} already on order or from your store. Orders and quote requests keep the wording they were sent with.` : undefined} />
      <Card className="mb-6">
        <ActionForm action={updateItem} hidden={{ id: item.id }} buttons={[{ label: "Save item" }]}><ItemFields item={item} /></ActionForm>
      </Card>
      {item.stock > 0 && (
        <Card className="mb-6">
          <h2 className="mb-1 font-semibold">From your store</h2>
          <p className="mb-4 text-sm text-neutral-600">{qtyText(item.stock, item.unit)} is kept for this job.</p>
          <ActionForm action={putBack} hidden={{ id: item.id }} buttons={[{ label: "Put it back on the shelf", variant: "secondary", confirm: "Put it back? It will be on the list to buy again." }]}>{null}</ActionForm>
        </Card>
      )}
      {item.ordered === 0 && (
        <Card>
          <ActionForm action={deleteItem} hidden={{ id: item.id }} buttons={[{ label: "Remove from schedule", variant: "danger", confirm: `Remove ${item.name} from the schedule?` }]} />
        </Card>
      )}
    </>
  );
}

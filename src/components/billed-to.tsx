import type { BillTo } from "@/lib/billing";

/** The client on an invoice or a credit note. Older invoices were made without billing details. */
export function BilledTo({ billTo, client, place }: { billTo: BillTo | null; client: { name: string; company: string | null }; place: string }) {
  const name = billTo?.name || client.company || client.name;
  return (
    <>
      <p className="mt-1 text-lg font-semibold">{name}</p>
      {!billTo && client.company && <p>{client.name}</p>}
      {billTo && <p className="whitespace-pre-line">{[billTo.address, billTo.emirate !== "Outside the UAE" && billTo.emirate].filter(Boolean).join(", ")}</p>}
      {billTo?.trn && <p>TRN {billTo.trn}</p>}
      <p className={billTo ? "mt-2 text-neutral-600" : "text-neutral-600"}>{billTo && "For "}{place}</p>
    </>
  );
}

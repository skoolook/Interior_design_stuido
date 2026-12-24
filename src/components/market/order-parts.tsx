import type { marketEvents, marketOrderLines } from "@/db/schema";
import { timeAgo } from "@/lib/leads";
import { money, qtyText } from "@/lib/procurement";

export function OrderLines({ lines, deliveryFils, totalFils, vatFils }: { lines: (typeof marketOrderLines.$inferSelect)[]; deliveryFils: number; totalFils: number; vatFils: number }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">What was ordered</caption>
      <thead className="sr-only"><tr><th>Product</th><th>Quantity</th><th>Amount</th></tr></thead>
      <tbody className="divide-y divide-neutral-200">
        {lines.map((l) => <tr key={l.id}><td className="py-2 pr-3"><span className="font-medium">{l.name}</span> <span className="block text-xs text-neutral-600">{l.code}</span></td><td className="whitespace-nowrap py-2 pr-3 text-right">{qtyText(l.quantity, l.unit)}</td><td className="whitespace-nowrap py-2 text-right tabular-nums">{money(Math.round(l.quantity * l.priceFils))}</td></tr>)}
        <tr><td className="py-2" colSpan={2}>Delivery</td><td className="py-2 text-right tabular-nums">{deliveryFils ? money(deliveryFils) : "Free"}</td></tr>
        <tr className="font-semibold"><td className="py-2" colSpan={2}>Total<span className="block text-xs font-normal text-neutral-600">{vatFils ? `Including ${money(vatFils)} VAT` : "No VAT charged"}</span></td><td className="whitespace-nowrap py-2 text-right align-top tabular-nums">{money(totalFils)}</td></tr>
      </tbody>
    </table>
  );
}

const WHO = { buyer: "Buyer", shop: "Shop", market: "Marketplace" } as const;
export function OrderTalk({ events, me }: { events: (typeof marketEvents.$inferSelect)[]; me: "buyer" | "shop" }) {
  return (
    <ol className="space-y-2 text-sm">
      {events.map((e) => (
        <li key={e.id} className={e.message ? `max-w-[85%] rounded-2xl px-4 py-2.5 ${e.by === me ? "ml-auto bg-neutral-900 text-white" : "bg-neutral-100"}` : "text-neutral-600"}>
          {e.message && <span className="block text-xs opacity-80">{e.by === me ? "You" : WHO[e.by]}, {timeAgo(e.createdAt)}</span>}
          <span className="whitespace-pre-wrap break-words">{e.body}</span>{!e.message && `, ${timeAgo(e.createdAt)}`}
        </li>
      ))}
    </ol>
  );
}

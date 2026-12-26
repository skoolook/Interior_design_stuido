import { supplierLinkAction } from "@/app/actions/procurement";
import { timeAgo } from "@/lib/leads";
import { moneyShort } from "@/lib/procurement";
import type { supplierSide } from "@/lib/supplier-link";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, Input, Select } from "@/components/ui";
import { Section } from "../../parts";

type Props = { s: { id: string; name: string; token: string | null; seenAt: Date | null }; side: Awaited<ReturnType<typeof supplierSide>>; edit: boolean };
/** The page this supplier keeps up to date, what they sell, and what they added. */
export function LiveSide({ s, side, edit }: Props) {
  const message = `Please confirm your stock and add your products here: `;
  return (
    <>
      {(side.fresh.length > 0 || s.token) && (
        <div id="new" className="scroll-mt-20"><Section title="New from this supplier">
          <Card>
            <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={edit && side.fresh.length ? [{ label: "Add to the catalogue", intent: "accept" }, { label: "Turn down", intent: "refuse", variant: "ghost", confirm: "Turn down the ticked products? They are removed." }] : []}>
              {side.fresh.length === 0 && <p className="text-sm text-neutral-600">Nothing waiting for you. What they add shows here first.</p>}
              <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto" tabIndex={0} aria-label="New products">
                {side.fresh.map((x) => (
                  <li key={x.id}><label className="flex items-center gap-3 py-2.5">
                    <input type="checkbox" name="item" value={x.id} defaultChecked disabled={!edit} />
                    {/* eslint-disable-next-line @next/next/no-img-element -- a small stored photo */}
                    {x.image ? <img src={x.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span aria-hidden className="h-10 w-10 shrink-0 rounded-lg border border-black/10 bg-neutral-100" style={x.colour ? { background: x.colour } : undefined} />}
                    <span className="min-w-0 flex-1"><span className="block font-medium">{x.name}</span><span className="block truncate text-sm text-neutral-600">{x.code}, {x.detail}</span></span>
                    <span className="text-sm tabular-nums">{moneyShort(x.costFils)} per {x.unit === "pcs" ? "piece" : x.unit}</span>
                  </label></li>
                ))}
              </ul>
              {edit && side.fresh.length > 0 && <div className="max-w-56"><Field label="Your addition on their price, %"><Input name="markup" inputMode="numeric" defaultValue="45" /></Field></div>}
            </ActionForm>
          </Card>
        </Section></div>
      )}
      <Section title="Live stock">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h3 className="font-semibold">Their page</h3>
            <p className="mb-4 mt-1 text-sm text-neutral-600">{s.token ? `${s.seenAt ? `Last opened ${timeAgo(s.seenAt)}.` : "Not opened yet."} ${side.open ? `${side.open} waiting for an answer.` : "Nothing waiting."}` : "Give them a private page to add products and confirm what they have. No login needed. They see only their own products, never your prices or clients."}</p>
            {s.token && <div className="mb-3 flex flex-wrap gap-2"><CopyLink path={`/supplier/${s.token}`} /><CopyLink path={`/supplier/${s.token}`} share={`https://wa.me/?text=${encodeURIComponent(message)}`} label="WhatsApp" /></div>}
            {edit && <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={[s.token ? { label: "Close the page", intent: "close", variant: "ghost" } : { label: "Open a page for them", intent: "open" }]} />}
          </Card>
          <Card>
            <h3 className="font-semibold">What they supply</h3>
            <p className="mb-4 mt-1 text-sm text-neutral-600">{side.items ? `${side.items.toLocaleString("en-US")} products and finishes, ${side.confirmed.toLocaleString("en-US")} confirmed by them.` : "Nothing yet. Choose what you buy from them, so questions reach the right people."}</p>
            {edit && (
              <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={[{ label: "Add", intent: "supplies", variant: "secondary" }]}>
                <Field label="Everything in a category"><Select name="category"><option value="">None</option>{side.categories.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.n})</option>)}</Select></Field>
                <Field label="Every finish of a brand"><Select name="vendor"><option value="">None</option>{side.vendors.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.n})</option>)}</Select></Field>
              </ActionForm>
            )}
          </Card>
        </div>
      </Section>
    </>
  );
}

import { answerClient } from "@/app/actions/studio";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Textarea, cx } from "@/components/ui";
import { timeAgo } from "@/lib/leads";
import type { talkOf } from "@/lib/negotiation-service";
import { moneyShort } from "@/lib/procurement";
import { Tag } from "../../leads/badges";

type Row = Awaited<ReturnType<typeof talkOf>>[number] & { /** The margin at this price, for those who may see it. */ margin: number | null };
const SAYS = { open: "Waiting for you", manager: "Waiting for a manager", agreed: "Agreed", refused: "No", replaced: "Closed" } as const;

/** The conversation with the client about this quotation, and the prices in it. */
export function Talk({ id, rows, open, writes, manager, minPct, nowFils }: { id: string; rows: Row[]; open: boolean; writes: boolean; manager: boolean; minPct: number; nowFils: number }) {
  if (!rows.length && !(open && writes)) return null;
  return (
    <Card className="mt-6 p-5 text-sm">
      <h2 className="text-lg font-semibold tracking-tight">Conversation with the client</h2>
      <ol className="mt-4 space-y-3">
        {rows.map((m) => {
          const waits = open && writes && (m.offer === "open" || (m.offer === "manager" && manager));
          return (
            <li key={m.id} className={cx("max-w-xl rounded-2xl p-4", m.fromClient ? "bg-neutral-100" : "ml-auto border border-neutral-200 bg-white")}>
              <p className="text-xs text-neutral-600"><span className="font-medium text-neutral-900">{m.name}</span>, {timeAgo(m.createdAt)}{m.about && `, about ${m.about}`}</p>
              {m.offerFils && <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold tabular-nums">{moneyShort(m.offerFils)} {m.offer && <Tag tone={m.offer === "agreed" ? "solid" : m.offer === "open" || m.offer === "manager" ? "amber" : "outline"}>{SAYS[m.offer]}</Tag>}</p>}
              {m.offerFils && m.fromFils && <p className="text-neutral-600">instead of {moneyShort(m.fromFils)} before VAT{m.margin != null && (m.offer === "open" || m.offer === "manager") && <span className={cx(m.margin < minPct && "font-medium text-red-700")}>, {m.margin}% margin{m.margin < minPct && `, below your ${minPct}%`}</span>}</p>}
              {m.body && <p className="mt-1 whitespace-pre-wrap" dir="auto">{m.body}</p>}
              {waits && (
                <ActionForm action={answerClient} hidden={{ id, offerId: m.id }} className="mt-3" buttons={[{ label: `Agree to ${moneyShort(m.offerFils!)}`, intent: "yes", confirm: `The price becomes ${moneyShort(m.offerFils!)} before VAT, and the client sees it at once. Go on?` }, { label: "Say no", intent: "no" }]}>
                  <Input name="body" aria-label="A few words with your answer" placeholder="A few words with your answer (optional)" maxLength={2000} dir="auto" />
                </ActionForm>
              )}
            </li>
          );
        })}
      </ol>
      {open && writes && (
        <ActionForm action={answerClient} hidden={{ id }} className="mt-5 border-t border-neutral-200 pt-5" buttons={[{ label: "Send to the client", intent: "send" }]} resetOnOk>
          <Field label="Write to the client"><Textarea name="body" rows={2} maxLength={2000} dir="auto" /></Field>
          <Field label="Offer a lower price, AED before VAT (optional)" hint={`Now ${moneyShort(nowFils)}. Below your ${minPct}% minimum margin, a manager decides first.`}><Input name="price" inputMode="decimal" className="max-w-56" /></Field>
        </ActionForm>
      )}
    </Card>
  );
}

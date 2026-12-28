import { answerClient } from "@/app/actions/studio";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Textarea, cx } from "@/components/ui";
import type { Tongue } from "@/lib/say";
import type { talkOf } from "@/lib/negotiation-service";
import { moneyShort } from "@/lib/procurement";
import { Tag } from "../../leads/badges";

type Row = Awaited<ReturnType<typeof talkOf>>[number] & { /** The margin at this price, for those who may see it. */ margin: number | null };
const SAYS = { open: "Waiting for you", manager: "Waiting for a manager", agreed: "Agreed", refused: "No", replaced: "Closed" } as const;

/** The conversation with the client about this quotation, and the prices in it. */
export function Talk({ id, rows, open, writes, manager, minPct, nowFils, speaks: { t, ago } }: { speaks: Tongue; id: string; rows: Row[]; open: boolean; writes: boolean; manager: boolean; minPct: number; nowFils: number }) {
  if (!rows.length && !(open && writes)) return null;
  return (
    <Card className="mt-6 p-5 text-sm">
      <h2 className="text-lg font-semibold tracking-tight">{t("Conversation with the client")}</h2>
      <ol className="mt-4 space-y-3">
        {rows.map((m) => {
          const waits = open && writes && (m.offer === "open" || (m.offer === "manager" && manager));
          return (
            <li key={m.id} className={cx("max-w-xl rounded-2xl p-4", m.fromClient ? "bg-neutral-100" : "ms-auto border border-neutral-200 bg-white")}>
              <p className="text-xs text-neutral-600"><span className="font-medium text-neutral-900"><bdi>{m.name}</bdi></span> · {ago(m.createdAt)}{m.about && <> · {t("about {what}", { what: m.about })}</>}</p>
              {m.offerFils && <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold tabular-nums">{moneyShort(m.offerFils)} {m.offer && <Tag tone={m.offer === "agreed" ? "solid" : m.offer === "open" || m.offer === "manager" ? "amber" : "outline"}>{t(SAYS[m.offer])}</Tag>}</p>}
              {m.offerFils && m.fromFils && <p className="text-neutral-600">{t("instead of {sum} before VAT", { sum: moneyShort(m.fromFils) })}{m.margin != null && (m.offer === "open" || m.offer === "manager") && <span className={cx(m.margin < minPct && "font-medium text-red-700")}>{m.margin < minPct ? t(", {n}% margin, below your {m}%", { n: m.margin, m: minPct }) : t(", {n}% margin", { n: m.margin })}</span>}</p>}
              {m.body && <p className="mt-1 whitespace-pre-wrap rtl:text-right" dir="auto">{m.body}</p>}
              {waits && (
                <ActionForm action={answerClient} hidden={{ id, offerId: m.id }} className="mt-3" buttons={[{ label: t("Agree to {sum}", { sum: moneyShort(m.offerFils!) }), intent: "yes", confirm: t("The price becomes {sum} before VAT, and the client sees it at once. Go on?", { sum: moneyShort(m.offerFils!) }) }, { label: "Say no", intent: "no" }]}>
                  <Input name="body" aria-label={t("A few words with your answer")} placeholder={t("A few words with your answer (optional)")} maxLength={2000} dir="auto" />
                </ActionForm>
              )}
            </li>
          );
        })}
      </ol>
      {open && writes && (
        <ActionForm action={answerClient} hidden={{ id }} className="mt-5 border-t border-neutral-200 pt-5" buttons={[{ label: "Send to the client", intent: "send" }]} resetOnOk>
          <Field label={t("Write to the client")}><Textarea name="body" rows={2} maxLength={2000} dir="auto" /></Field>
          <Field label={t("Offer a lower price, AED before VAT (optional)")} hint={t("Now {sum}. Below your {n}% minimum margin, a manager decides first.", { sum: moneyShort(nowFils), n: minPct })}><Input name="price" inputMode="decimal" className="max-w-56" /></Field>
        </ActionForm>
      )}
    </Card>
  );
}

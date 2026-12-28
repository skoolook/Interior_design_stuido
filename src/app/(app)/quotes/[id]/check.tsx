import { askAboutQuote, swapLine } from "@/app/actions/library";
import type { QuoteCheck } from "@/lib/library-service";
import { money, moneyShort } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui";
import { WordTag } from "../../catalogue/word";

/** What to settle before a client chooses from this: old lists, open prices, things nobody has, and the budget. */
export function BeforeItGoes({ id, check, editing, speaks }: { id: string; check: QuoteCheck; editing: boolean; speaks: Tongue }) {
  const { t, day } = speaks, { lines, over, reach } = check;
  const todo = lines.filter((l) => l.word === "gone" || l.word === "ask" || l.open || l.dearerFils || l.swap);
  const ask = lines.filter((l) => l.word !== "gone" && l.word !== "shelf" && (l.word === "ask" || l.open) && !l.asked), waits = lines.filter((l) => l.asked).length;
  if (!lines.length && !over) return null;
  const sure = lines.filter((l) => l.word !== "gone" && l.word !== "ask" && !l.open).length;
  return (
    <Card className="mb-6 p-6" >
      <h2 id="check" className="scroll-mt-24 text-lg font-semibold tracking-tight">{todo.length || over ? t("Before the client chooses") : t("Everything on this is confirmed")}</h2>
      {lines.length > 0 && <p className="mt-1 text-neutral-600">{t("{n} of {m} products are confirmed, with a price that holds until {day}.", { n: sure, m: lines.length, day: day(check.until) })}</p>}
      {over > 0 && <p className="mt-3 rounded-xl bg-neutral-100 p-3 text-sm"><strong className="text-red-700">{t("{sum} over the client's budget.", { sum: moneyShort(over) })}</strong> {reach ? (reach >= over ? t("The cheaper choices below bring it inside.") : t("The cheaper choices below take off {sum}.", { sum: moneyShort(reach) })) : t("There is nothing cheaper of the same kind and size in the catalogue.")}</p>}
      {todo.length > 0 && (
        <ul className="mt-4 divide-y divide-neutral-100 border-t border-neutral-100 text-sm">
          {todo.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="flex flex-wrap items-center gap-2"><bdi className="font-medium">{l.name}</bdi><WordTag word={l.word} days={l.days} t={t} /></p>
                <p className="mt-0.5 text-neutral-600">{[l.asked ? t("The supplier has been asked.") : l.word === "ask" ? t("Its supplier hasn't confirmed it lately.") : l.word !== "gone" && l.open && t("The price isn't held yet."), l.dearerFils > 0 && t("The supplier's price is now {sum} higher than counted here.", { sum: money(l.dearerFils) })].filter(Boolean).join(" ")}</p>
                {l.swap && <p className="mt-1"><span className="text-neutral-600">{t("Instead:")}</span> <bdi className="font-medium">{l.swap.name}</bdi>, {money(l.swap.priceFils)}{l.swap.savesFils > 0 && `, ${t("saves {sum}", { sum: moneyShort(l.swap.savesFils) })}`}</p>}
              </div>
              {l.swap && editing && <ActionForm action={swapLine} hidden={{ id, line: l.id, productId: l.swap.id }} buttons={[{ label: "Change to this", variant: "secondary", confirm: "Change this line? Save what you typed below first, or it is lost." }]} />}
            </li>
          ))}
        </ul>
      )}
      {ask.length > 0 && <div className="mt-4 border-t border-neutral-100 pt-4"><p className="mb-3 text-sm text-neutral-600">{t("The suppliers are asked whether they have it and to keep the price until {day}. They aren't told that it was chosen, so you can still bargain.", { day: day(check.until) })}</p><ActionForm action={askAboutQuote} hidden={{ id }} buttons={[{ label: "Ask the suppliers" }]} /></div>}
      {!ask.length && waits > 0 && <p className="mt-4 text-sm text-neutral-600">{t("Waiting for answers on {n} product(s). They show here by themselves.", { n: waits })}</p>}
    </Card>
  );
}

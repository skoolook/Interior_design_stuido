import Link from "next/link";
import type { IdeaCard } from "@/lib/idea-service";
import { readMore } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { ideaAction } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";
import { IdeaArt } from "@/components/idea-art";

const SHOWN = 3, MOST = 27;
/** On a phone the cards are swiped, with the next one peeking in. On a wide screen they lie side by side. */
const DECK = "-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-6 pt-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3";
/** Work that is ready and only waits for a yes, with what is behind it. */
export function Ideas({ ideas, speaks }: { ideas: IdeaCard[]; speaks: Tongue }) {
  if (!ideas.length) return null;
  const { t } = speaks;
  return (
    <section aria-labelledby="ideas" className="mb-4">
      <div className="mb-3 flex items-baseline justify-between gap-4"><h2 id="ideas" className="text-2xl font-semibold tracking-tight">{t("Ready for your yes")}</h2><span className="text-neutral-600 tabular-nums">{ideas.length}</span></div>
      <ul className={DECK}>{ideas.slice(0, SHOWN).map((i, n) => <Tile key={i.key} i={i} n={n} speaks={speaks} />)}</ul>
      {ideas.length > SHOWN && (
        <details className="mb-4">
          <summary className="press mx-auto mb-4 w-fit gap-3 rounded-full border border-black/10 bg-white px-6 py-3 text-sm font-medium shadow-card">{t("{n} more", { n: ideas.length - SHOWN })}</summary>
          <ul className={DECK}>{ideas.slice(SHOWN, MOST).map((i, n) => <Tile key={i.key} i={i} n={n} speaks={speaks} />)}</ul>
          {ideas.length > MOST && <p className="mb-6 text-center text-sm text-neutral-600">{t("{n} more come up as you answer these.", { n: ideas.length - MOST })}</p>}
        </details>
      )}
    </section>
  );
}
function Tile({ i, n, speaks }: { i: IdeaCard; n: number; speaks: Tongue }) {
  const { t } = speaks;
  return (
    <li className="deal flex w-[82%] shrink-0 snap-center flex-col overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card sm:w-auto" style={{ animationDelay: `${n * 70}ms`, animationFillMode: "backwards" }}>
      <IdeaArt id={i.key} className="h-36 w-full" />
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-balance text-xl font-semibold leading-tight tracking-[-0.015em]"><bdi>{readMore(speaks, i.say)}</bdi></h3>
        <p className="mb-5 mt-2 text-pretty text-sm text-neutral-600"><bdi>{readMore(speaks, i.why)}</bdi> <Link href={i.href} className="font-medium text-neutral-900 underline underline-offset-4" aria-label={`${t("Look first")}: ${readMore(speaks, i.say)}`}>{t("Look first")}</Link></p>
        <ActionForm className="mt-auto" action={ideaAction} hidden={{ key: i.key }} buttons={[{ label: i.yes, intent: "yes" }, ...(i.must ? [] : [{ label: "No", intent: "no", variant: "ghost" as const }])]} />
      </div>
    </li>
  );
}

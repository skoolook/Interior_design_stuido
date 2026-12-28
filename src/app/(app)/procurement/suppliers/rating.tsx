import Link from "next/link";
import { choosePreferred, saveVendorWeights } from "@/app/actions/procurement";
import { TRADE_LABEL } from "@/lib/procurement";
import type { Trade } from "@/db/schema";
import { CRITERIA, CRITERION_KEYS, TIER, type Rating, type Tier, type Weights } from "@/lib/vendor-rating";
import type { vendorStory } from "@/lib/vendor-rating-service";
import type { Tongue } from "@/lib/say";
import { readMore } from "@/lib/made";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, cx } from "@/components/ui";
import { Tag } from "../../leads/badges";

const TONE: Record<Tier, "solid" | "outline" | "amber" | "red" | "quiet"> = { preferred: "solid", approved: "outline", new: "quiet", watch: "amber", avoid: "red", stopped: "quiet" };
export const TierTag = ({ tier, t }: { tier: Tier; t: Tongue["t"] }) => <Tag tone={TONE[tier]}>{t(TIER[tier].label)}</Tag>;

function Bar({ score }: { score: number | null }) {
  return <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-neutral-200">{score != null && <span className={cx("block h-full rounded-full", score < 50 ? "bg-red-600" : score < 65 ? "bg-amber-500" : "bg-neutral-900")} style={{ width: `${Math.max(3, score)}%` }} />}</span>;
}

/** Why a supplier stands where they stand, and what would change it. */
export function RatingCard({ id, rating: r, weights, story, why, by, decide, speaks }: { speaks: Tongue; id: string; rating: Rating; weights: Weights; story: NonNullable<Awaited<ReturnType<typeof vendorStory>>>; why: string | null; by: string | null; decide: boolean }) {
  const { t, day, lang } = speaks, read = (s: string) => readMore(speaks, s), low = (s: string) => (lang === "ar" ? t(s) : s.toLowerCase());
  const total = CRITERION_KEYS.reduce((s, k) => s + weights[k], 0), first = story.past[0], last = story.past.at(-1);
  const moved = first && last && first !== last ? last.points - first.points : 0;
  return (
    <Card className="mb-6" id="rating">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-neutral-600">{t("Vendor score")}</h2>
          <p className="mt-1 flex items-baseline gap-2"><span className="text-5xl font-semibold tracking-tight tabular-nums">{r.points ?? "—"}</span>{r.points != null && <span className="text-neutral-600">{t("of 100")}</span>}</p>
          <p className="mt-1 text-sm text-neutral-600">{r.points == null ? t("Scored after the first delivery") : <>{r.finished === 1 ? t("From one finished order") : t("From {n} finished orders", { n: r.finished })}{r.sure === "few" && t(", so it can still change a lot")}</>}{moved !== 0 && <>. {t(moved > 0 ? "{n} points up since {day}" : "{n} points down since {day}", { n: Math.abs(moved), day: day(first!.day) })}</>}</p>
        </div>
        <div className="max-w-sm text-sm sm:text-end">
          <TierTag t={t} tier={r.tier} /><p className="mt-2 text-neutral-600">{t(TIER[r.tier].what)}{r.byHand && <>. {t("Decided by {who}", { who: by ?? t("a manager") })}{why && <>: <bdi>{why}</bdi></>}</>}</p>
          {story.places.length > 0 && <ul className="mt-2">{story.places.map((p) => <li key={p.trade}>{t("Number {n} of {m} for {trade}", { n: p.place, m: p.of, trade: low(TRADE_LABEL[p.trade as Trade]) })}</li>)}</ul>}
        </div>
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        {r.parts.map((p) => (
          <div key={p.key}>
            <dt className="flex items-baseline justify-between gap-2 text-sm font-medium"><span>{t(CRITERIA[p.key].label)}</span><span className="tabular-nums">{p.score ?? "—"}</span></dt>
            <dd><Bar score={p.score} /><p className="mt-1.5 text-sm text-neutral-600">{read(p.say)}</p><p className="text-xs text-neutral-600">{t("Counts for {n}%", { n: Math.round((weights[p.key] / total) * 100) })}</p></dd>
          </div>
        ))}
      </dl>
      {(r.next && r.points != null || story.instead.length > 0) && (
        <div className="mt-6 space-y-2 border-t border-neutral-200 pt-4 text-sm">
          {r.next && r.points != null && r.tier !== "preferred" && <p><span className="font-medium">{t("To become preferred by their record:")} </span>{r.next.split(", ").map(read).join(lang === "ar" ? "، " : ", ")}.</p>}
          {story.instead.length > 0 && <p><span className="font-medium">{t("Better for the same work:")} </span>{story.instead.map((s, n) => <span key={s.id}>{n > 0 && (lang === "ar" ? "، " : ", ")}<Link className="link" href={`/procurement/suppliers/${s.id}`}><bdi>{s.name}</bdi></Link> ({s.points})</span>)}</p>}
        </div>
      )}
      {decide && (
        <details className="mt-5 border-t border-neutral-200 pt-4"><summary className="text-sm font-medium">{t("Decide it yourself")}</summary><div className="mt-4 max-w-xl">
          <ActionForm action={choosePreferred} hidden={{ id }} buttons={[{ label: "Always ask first", intent: "yes" }, { label: "Never buy from them", intent: "no", variant: "secondary" }]}>
            <Field label={t("Why")}><Input name="why" maxLength={300} defaultValue={why ?? ""} placeholder={t("Only one with this brand")} /></Field>
          </ActionForm>
          {r.byHand && <ActionForm action={choosePreferred} hidden={{ id }} buttons={[{ label: "Let the record decide again", intent: "auto", variant: "ghost" }]} className="mt-3" />}
        </div></details>
      )}
    </Card>
  );
}

export function WeightsForm({ weights, t }: { weights: Weights; t: Tongue["t"] }) {
  return (
    <Card className="mb-6 p-5"><details><summary className="font-medium">{t("What counts in the score")}</summary><div className="mt-4">
      <ActionForm action={saveVendorWeights} buttons={[{ label: "Save" }, { label: "Back to the usual", intent: "usual", variant: "ghost" }]}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{CRITERION_KEYS.map((k) => <Field key={k} label={t(CRITERIA[k].label)} hint={t(CRITERIA[k].what)}><Input name={k} type="number" min={0} max={100} required defaultValue={weights[k]} className="w-24" /></Field>)}</div>
        <p className="text-sm text-neutral-600">{t("A higher number counts more, and 0 leaves it out. Orders from a year ago count half as much as those of today. Preferred needs 80 points, three finished orders, and good delivery and quality.")}</p>
      </ActionForm>
    </div></details></Card>
  );
}

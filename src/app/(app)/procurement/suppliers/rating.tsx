import Link from "next/link";
import { choosePreferred, saveVendorWeights } from "@/app/actions/procurement";
import { TRADE_LABEL, dayText, plural } from "@/lib/procurement";
import type { Trade } from "@/db/schema";
import { CRITERIA, CRITERION_KEYS, TIER, type Rating, type Tier, type Weights } from "@/lib/vendor-rating";
import type { vendorStory } from "@/lib/vendor-rating-service";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, cx } from "@/components/ui";
import { Tag } from "../../leads/badges";

const TONE: Record<Tier, "solid" | "outline" | "amber" | "red" | "quiet"> = { preferred: "solid", approved: "outline", new: "quiet", watch: "amber", avoid: "red", stopped: "quiet" };
export const TierTag = ({ tier }: { tier: Tier }) => <Tag tone={TONE[tier]}>{TIER[tier].label}</Tag>;

function Bar({ score }: { score: number | null }) {
  return <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-neutral-200">{score != null && <span className={cx("block h-full rounded-full", score < 50 ? "bg-red-600" : score < 65 ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${Math.max(3, score)}%` }} />}</span>;
}

/** Why a supplier stands where they stand, and what would change it. */
export function RatingCard({ id, rating: r, weights, story, why, by, decide }: { id: string; rating: Rating; weights: Weights; story: NonNullable<Awaited<ReturnType<typeof vendorStory>>>; why: string | null; by: string | null; decide: boolean }) {
  const total = CRITERION_KEYS.reduce((s, k) => s + weights[k], 0), first = story.past[0], last = story.past.at(-1);
  const moved = first && last && first !== last ? last.points - first.points : 0;
  return (
    <Card className="mb-6" id="rating">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-neutral-600">Vendor score</h2>
          <p className="mt-1 flex items-baseline gap-2"><span className="text-5xl font-semibold tracking-tight tabular-nums">{r.points ?? "—"}</span>{r.points != null && <span className="text-neutral-600">of 100</span>}</p>
          <p className="mt-1 text-sm text-neutral-600">{r.points == null ? "Scored after the first delivery" : `From ${plural(r.finished, "finished order")}${r.sure === "few" ? ", so it can still change a lot" : ""}`}{moved ? `. ${Math.abs(moved)} points ${moved > 0 ? "up" : "down"} since ${dayText(first!.day)}` : ""}</p>
        </div>
        <div className="max-w-sm text-sm sm:text-end">
          <TierTag tier={r.tier} /><p className="mt-2 text-neutral-600">{TIER[r.tier].what}{r.byHand && `. Decided by ${by ?? "a manager"}${why ? `: ${why}` : ""}`}</p>
          {story.places.length > 0 && <ul className="mt-2">{story.places.map((p) => <li key={p.trade}>Number {p.place} of {p.of} for {TRADE_LABEL[p.trade as Trade].toLowerCase()}</li>)}</ul>}
        </div>
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        {r.parts.map((p) => (
          <div key={p.key}>
            <dt className="flex items-baseline justify-between gap-2 text-sm font-medium"><span>{CRITERIA[p.key].label}</span><span className="tabular-nums">{p.score ?? "—"}</span></dt>
            <dd><Bar score={p.score} /><p className="mt-1.5 text-sm text-neutral-600">{p.say}</p><p className="text-xs text-neutral-600">Counts for {Math.round((weights[p.key] / total) * 100)}%</p></dd>
          </div>
        ))}
      </dl>
      {(r.next && r.points != null || story.instead.length > 0) && (
        <div className="mt-6 space-y-2 border-t border-neutral-200 pt-4 text-sm">
          {r.next && r.points != null && r.tier !== "preferred" && <p><span className="font-medium">To become preferred by their record: </span>{r.next}.</p>}
          {story.instead.length > 0 && <p><span className="font-medium">Better for the same work: </span>{story.instead.map((s, n) => <span key={s.id}>{n > 0 && ", "}<Link className="link" href={`/procurement/suppliers/${s.id}`}>{s.name}</Link> ({s.points})</span>)}</p>}
        </div>
      )}
      {decide && (
        <details className="mt-5 border-t border-neutral-200 pt-4"><summary className="text-sm font-medium">Decide it yourself</summary><div className="mt-4 max-w-xl">
          <ActionForm action={choosePreferred} hidden={{ id }} buttons={[{ label: "Always ask first", intent: "yes" }, { label: "Never buy from them", intent: "no", variant: "secondary" }]}>
            <Field label="Why"><Input name="why" maxLength={300} defaultValue={why ?? ""} placeholder="Only one with this brand" /></Field>
          </ActionForm>
          {r.byHand && <ActionForm action={choosePreferred} hidden={{ id }} buttons={[{ label: "Let the record decide again", intent: "auto", variant: "ghost" }]} className="mt-3" />}
        </div></details>
      )}
    </Card>
  );
}

export function WeightsForm({ weights }: { weights: Weights }) {
  return (
    <Card className="mb-6 p-5"><details><summary className="font-medium">What counts in the score</summary><div className="mt-4">
      <ActionForm action={saveVendorWeights} buttons={[{ label: "Save" }, { label: "Back to the usual", intent: "usual", variant: "ghost" }]}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{CRITERION_KEYS.map((k) => <Field key={k} label={CRITERIA[k].label} hint={CRITERIA[k].what}><Input name={k} type="number" min={0} max={100} required defaultValue={weights[k]} className="w-24" /></Field>)}</div>
        <p className="text-sm text-neutral-600">A higher number counts more, and 0 leaves it out. Orders from a year ago count half as much as those of today. Preferred needs 80 points, three finished orders, and good delivery and quality.</p>
      </ActionForm>
    </div></details></Card>
  );
}

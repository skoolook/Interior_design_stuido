import "server-only";
import { and, asc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { supplierRatings, type Trade } from "@/db/schema";
import type { VendorAsk } from "./ask-vendor";
import type { AnswerRow, Reply } from "./ask-service";
import type { StudioContext } from "./auth";
import { TRADE_LABEL, addDays, dayText, plural, today } from "./procurement";
import { listSuppliers } from "./procurement-data";
import { can } from "./roles";
import { CRITERIA, TIER, byRating, moves } from "./vendor-rating";
import { vendorStory } from "./vendor-rating-service";

type Vendor = Awaited<ReturnType<typeof listSuppliers>>[number];
const href = (s: Vendor) => `/procurement/suppliers/${s.id}`, low = (s?: string) => s && s[0].toLowerCase() + s.slice(1);
const scored = (s: Vendor) => (s.rating.points == null ? "no score yet" : `${s.rating.points} out of 100`);
const inTrade = (trade: Trade | null) => (trade ? ` for ${TRADE_LABEL[trade].toLowerCase()}` : "");
const go = { href: "/procurement/suppliers", label: "Open the suppliers" };

/** How good the suppliers are, from the same scores that decide who is asked first. Only for those who see costs. */
export async function vendorReply(ctx: StudioContext, ask: VendorAsk): Promise<Reply> {
  if (!can(ctx.role, "view_costs")) return { say: "Buying is with your procurement team." };
  const all = (await listSuppliers(ctx.studio.id)).sort(byRating);
  if ("one" in ask) {
    const some = all.filter((s) => ask.one.includes(s.id));
    if (!some.length) return { say: "This supplier is no longer on your list.", go };
    return some.length === 1 ? about(ctx, some[0]) : compare(some);
  }
  const rows = ask.trade ? all.filter((s) => s.trades.includes(ask.trade!)) : all, where = inTrade(ask.trade);
  if (!rows.length) return { say: `You have no supplier${where} yet.`, go };
  const line = (s: Vendor, more?: string | null): AnswerRow => ({ title: s.name, detail: [scored(s), TIER[s.rating.tier].label.toLowerCase(), more].filter(Boolean).join(", "), href: href(s), hot: ["avoid", "stopped"].includes(s.rating.tier), ...(s.rating.points != null && { part: s.rating.points }) });
  switch (ask.list) {
    case "preferred": {
      const top = rows.filter((s) => s.rating.tier === "preferred");
      if (top.length) return { say: `${plural(top.length, "preferred supplier")}${where}: ${top.slice(0, 3).map((s) => s.name).join(", ")}${top.length > 3 ? ` and ${top.length - 3} more` : ""}`, detail: "They are asked first when you need prices.", rows: top.slice(0, 8).map((s) => line(s, low(s.rating.strong[0]))), go };
      const near = rows.filter((s) => s.rating.tier === "approved" || s.rating.tier === "new").filter((s) => s.rating.points != null).sort((a, b) => b.rating.points! - a.rating.points!);
      return { say: `No supplier${where} is preferred yet.`, detail: near[0] ? `${near[0].name} is closest${near[0].rating.next ? `. Still needed: ${near[0].rating.next}` : ""}.` : "It takes three finished orders and 80 points.", rows: near.slice(0, 5).map((s) => line(s, s.rating.next && `needs ${s.rating.next}`)), go };
    }
    case "careful": {
      const bad = rows.filter((s) => ["watch", "avoid", "stopped"].includes(s.rating.tier)).sort((a, b) => byRating(b, a));
      return bad.length ? { say: `${plural(bad.length, "supplier")}${where} to be careful with: ${bad.slice(0, 3).map((s) => s.name).join(", ")}`, detail: `${bad[0].name}: ${low(bad[0].rating.weak[0]) ?? low(TIER[bad[0].rating.tier].what)}.`, rows: bad.slice(0, 8).map((s) => line(s, low(s.rating.weak[0]))), go } : { say: `No supplier${where} is on watch.`, detail: "Everyone with a score is good enough to buy from.", go };
    }
    case "new": {
      const fresh = rows.filter((s) => s.rating.tier === "new");
      return fresh.length ? { say: `${plural(fresh.length, "supplier")}${where} without enough history`, detail: "A first small order shows how they do.", rows: fresh.slice(0, 8).map((s) => line(s)), go } : { say: `Every supplier${where} has enough history to judge.`, go };
    }
    case "moved": {
      const kept = await db.select({ id: supplierRatings.supplierId, day: supplierRatings.day, points: supplierRatings.points }).from(supplierRatings).where(and(eq(supplierRatings.studioId, ctx.studio.id), gte(supplierRatings.day, addDays(today(), -180)))).orderBy(asc(supplierRatings.day));
      const by = Map.groupBy(kept, (r) => r.id);
      const moved = rows.flatMap((s) => { const m = moves(by.get(s.id) ?? [], s.rating.points); return m ? [{ s, m, by: s.rating.points! - m.points }] : []; }).sort((a, b) => a.by - b.by);
      if (!moved.length) return { say: `No supplier's score${where} has changed lately.`, detail: "I keep every score, and tell you when one moves up or down.", go };
      const down = moved.filter((x) => x.by < 0), up = moved.filter((x) => x.by > 0);
      return {
        say: [down.length && `${plural(down.length, "supplier")} went down`, up.length && `${down.length ? up.length : plural(up.length, "supplier")} went up`].filter(Boolean).join(", ") + where,
        detail: down[0] ? `The biggest drop: ${down[0].s.name}, ${-down[0].by} points. ${down[0].s.rating.weak[0] ? `Weakest now: ${low(down[0].s.rating.weak[0])}.` : ""}`.trim() : undefined,
        rows: [...down, ...up.reverse()].slice(0, 8).map(({ s, m, by: d }) => ({ title: s.name, detail: `${m.points} to ${s.rating.points} since ${dayText(m.day)}, ${TIER[s.rating.tier].label.toLowerCase()}`, href: href(s), hot: d < 0, part: s.rating.points! })), go,
      };
    }
    case "best": {
      const known = rows.filter((s) => s.rating.points != null && s.rating.tier !== "stopped"), [top] = known;
      if (!top) return { say: `No supplier${where} has delivered yet, so I can't compare them.`, go };
      return { say: `${top.name}, ${scored(top)}`, detail: [top.rating.strong.join(". "), top.rating.weak[0] && `To watch: ${low(top.rating.weak[0])}`, `${known.filter((s) => s.rating.tier === "preferred").length || "None"} preferred, ${known.filter((s) => ["watch", "avoid"].includes(s.rating.tier)).length || "none"} to be careful with`].filter(Boolean).join(". ") + ".", rows: known.slice(0, 8).map((s) => line(s, low(s.rating.weak[0] ?? s.rating.strong[0]))), go };
    }
  }
}

async function about(ctx: StudioContext, s: Vendor): Promise<Reply> {
  const story = (await vendorStory(ctx.studio.id, s.id))!, r = s.rating, was = moves(story.past, r.points), place = story.places[0];
  const why = r.tier === "stopped" ? "They can't be used now: on hold, blocked, or the licence has run out" : r.byHand ? `${s.preferBy ?? "Somebody"} chose this${s.preferWhy ? `: ${s.preferWhy}` : ""}` : null;
  return {
    say: `${s.name}: ${scored(s)}, ${TIER[r.tier].label.toLowerCase()}`,
    detail: [
      why, `${TIER[r.tier].what}`,
      r.strong.length && `Strong: ${r.strong.map(low).join(", ")}`, r.weak.length && `Weak: ${r.weak.map(low).join(", ")}`,
      was && `The score was ${was.points} on ${dayText(was.day)}`,
      place && place.of > 1 && `Number ${place.place} of ${place.of}${inTrade(place.trade as Trade)}`,
      r.next && r.tier !== "stopped" && !r.byHand && `To be preferred: ${r.next}`,
      story.instead[0] && `Ask ${story.instead.map((x) => x.name).join(" or ")} instead`,
    ].filter((x): x is string => !!x).filter((x, n, l) => l.indexOf(x) === n && !(n && why && x === TIER[r.tier].what)).join(". ") + ".",
    rows: r.parts.map((p) => ({ title: CRITERIA[p.key].label, detail: p.say, href: href(s), hot: p.score != null && p.score < 60 && p.key !== "papers", ...(p.score != null && { part: p.score }) })),
    go: { href: href(s), label: "Open the supplier" },
  };
}

/** Side by side: who leads, and at what each one is better. */
function compare(some: Vendor[]): Reply {
  const [top, next] = some, gap = (top.rating.points ?? 0) - (next.rating.points ?? 0);
  const wins = (s: Vendor) => s.rating.parts.filter((p) => p.score != null && some.every((o) => o === s || (o.rating.parts.find((x) => x.key === p.key)?.score ?? 101) < p.score!)).map((p) => CRITERIA[p.key].label.toLowerCase());
  const better = some.flatMap((s) => { const w = wins(s); return w.length ? [`${s.name} is better at ${w.join(", ")}`] : []; });
  return {
    say: top.rating.points == null ? "None of them has a score yet." : next.rating.points == null ? `${top.name}. ${next.name} has no score yet.` : gap ? `${top.name} is ahead: ${top.rating.points} against ${next.rating.points}` : `They score the same: ${top.rating.points}`,
    detail: better.length ? `${better.join(". ")}.` : undefined,
    rows: some.map((s) => ({ title: s.name, detail: [scored(s), TIER[s.rating.tier].label.toLowerCase(), low(s.rating.weak[0] ?? s.rating.strong[0])].filter(Boolean).join(", "), href: href(s), ...(s.rating.points != null && { part: s.rating.points }) })),
  };
}

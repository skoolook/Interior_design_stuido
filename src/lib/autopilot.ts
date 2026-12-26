import "server-only";
import { gt, and, asc, eq, inArray } from "drizzle-orm";
import { UNFINISHED } from "./demo-account";
import { db } from "@/db";
import { autoRuns, deptRules, memberships, studios, users } from "@/db/schema";
import type { StudioContext } from "./auth";
import { departments } from "./department-service";
import { ideasOf } from "./idea-service";
import { plural, today } from "./procurement";
import { ProcurementError, recheckBills, type Actor } from "./procurement-service";
import { notify } from "./studio-service";

/**
 * Does the routine steps of the departments where the studio switched that on. They are the
 * same steps a person would say yes to. Money, approvals and whatever a client sees are never
 * among them: only ideas marked `auto` can run, and none of those is marked.
 */
const AT_ONCE = 10;

export async function autopilot(studioId: string) {
  // Has its own switch: the amount up to which matching bills are approved.
  await recheckBills(studioId).catch((e) => console.error("Checking bills again failed:", e instanceof Error ? e.message : e));
  const rules = await db.select().from(deptRules).where(and(eq(deptRules.studioId, studioId), eq(deptRules.auto, true)));
  const bosses = await db.select({ user: users, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, ["owner", "sales_manager"]))).orderBy(asc(memberships.role), asc(users.id));
  const boss = bosses.find((b) => b.role === "owner");
  const [studio] = await db.select().from(studios).where(eq(studios.id, studioId));
  if (!boss || !studio) return 0;
  const ctx: StudioContext = { user: boss.user, studio, role: "owner", studios: [] };
  let done = 0;
  if (rules.length) {
    const actor: Actor = { studioId, userId: boss.user.id, name: "Fitwise", role: "owner", auto: true };
    const on = new Set(rules.map((r) => r.dept));
    for (const i of (await ideasOf(ctx)).filter((x) => x.auto && !x.must && on.has(x.auto)).slice(0, AT_ONCE)) {
      // Written down first: two servers, or a crash half way, never do it twice.
      const [run] = await db.insert(autoRuns).values({ studioId, dept: i.auto!, key: i.key, say: i.say, href: i.href }).onConflictDoNothing().returning({ id: autoRuns.id });
      if (!run) continue;
      try {
        await i.run(actor);
        done++;
      } catch (e) {
        if (!(e instanceof ProcurementError)) console.error("Fitwise couldn't finish a step:", e instanceof Error ? e.message : e);
        // It stays on the list of what waits for a person's yes.
        await db.update(autoRuns).set({ problem: e instanceof ProcurementError ? e.message : "Something went wrong" }).where(eq(autoRuns.id, run.id));
      }
    }
  }
  await monday(ctx, bosses.map((b) => b.user.id));
  return done;
}

/** Once a week, in one line: which departments need a look. */
async function monday(ctx: StudioContext, to: string[]) {
  const D = today();
  if (new Date(`${D}T00:00:00Z`).getUTCDay() !== 1) return;
  const [have] = await db.select({ id: autoRuns.id }).from(autoRuns).where(and(eq(autoRuns.studioId, ctx.studio.id), eq(autoRuns.key, `week:${D}`)));
  if (have) return;
  const { rows } = await departments(ctx);
  const bad = rows.filter((r) => r.health.state !== "good");
  const say = bad.length ? `${plural(bad.length, "department needs", "departments need")} a look this week` : "Every department is on track";
  await db.transaction(async (tx) => {
    const [mine] = await tx.insert(autoRuns).values({ studioId: ctx.studio.id, dept: "all", key: `week:${D}`, say, href: "/team/departments" }).onConflictDoNothing().returning({ id: autoRuns.id });
    if (mine) await notify(tx, ctx.studio.id, to, null, { title: say, detail: bad.map((r) => `${r.label}: ${r.health.why}`).join(". ").slice(0, 200) || `${rows.reduce((n, r) => n + r.now, 0)} steps done in seven days`, href: "/team/departments" });
  });
}

export async function autopilotAll() {
  for (const { id } of await db.select({ id: studios.id }).from(studios).where(gt(studios.createdAt, UNFINISHED))) await autopilot(id).catch((e) => console.error("Routine steps failed for a studio:", e instanceof Error ? e.message : e));
}

/** The shared demo: one rebuild at a time, also with several servers, and one that was cut off is done again. */
/** Runs after all the others (see package.json): it sets the background jobs going for every studio, which would take a turn away from another test. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, it } from "node:test";
import { and, eq, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, memberships, studios, tasks, users } from "@/db/schema";
import { sweepAll } from "@/lib/automation-service";
import { autopilotAll } from "@/lib/autopilot";
import { eachStudio } from "@/lib/each-studio";
import { movesAll } from "@/lib/move-service";
import { DEMO_EMAIL } from "@/lib/demo-account";
import { freshDemoUser, renewDemo } from "@/lib/demo";

process.env.DEMO_PASSWORD ||= "only-for-this-test";
const server = () =>
  new Promise<string>((done) => {
    const p = spawn(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/demo.ts"], { env: process.env });
    let said = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (said += d));
    p.on("close", () => done(said));
  });
const look = async () => {
  const mine = await db.select({ id: studios.id, at: studios.createdAt }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).innerJoin(studios, eq(studios.id, memberships.studioId)).where(eq(users.email, DEMO_EMAIL));
  const jobs = mine.length ? await db.$count(leads, eq(leads.studioId, mine[0].id)) : 0;
  return { studios: mine.length, id: mine[0]?.id, at: mine[0]?.at.getTime(), jobs, people: await db.$count(users, like(users.email, "%@demo.fitwise.example")) };
};
after(() => db.$client.end());

it("two servers that rebuild it at once leave one whole demo", { timeout: 240_000 }, async () => {
  const said = await Promise.all([server(), server()]);
  for (const s of said) assert.match(s, /Demo studio ready/);
  const now = await look();
  assert.equal(now.studios, 1);
  assert.equal(await db.$count(tasks, and(eq(tasks.studioId, now.id!), like(tasks.autoKey, "backup:%"))), 0);
  assert.ok(now.jobs > 20 && now.people >= 9 && now.at! > Date.now() - 240_000, JSON.stringify(now));
});

it("isn't touched by the background jobs while it is being built", { timeout: 240_000 }, async () => {
  let over = false;
  const built = server().finally(() => (over = true));
  while (!over) for (const all of [sweepAll, movesAll, autopilotAll]) await all();
  const said = await built;
  assert.match(said, /Demo studio ready/);
  assert.doesNotMatch(said, /built again/);
  assert.ok((await look()).jobs > 20);
});

it("waits for background work that has begun, and new work leaves it alone", { timeout: 240_000 }, async () => {
  const { id } = await look(), pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  let built: Promise<string> | undefined, during = 0, passedBy = false;
  await eachStudio("The test failed", async (studio) => {
    if (studio !== id) return;
    built = freshDemoUser(true);
    for (;;) {
      // The rebuild stands in line for the studio.
      const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted`);
      if (n) break;
      await pause(50);
    }
    during = (await look()).jobs;
    const seen: string[] = [];
    await eachStudio("The test failed", async (other) => void seen.push(other));
    passedBy = !seen.includes(id!);
  });
  // A fault inside the work is only logged, so what was seen there is judged here.
  assert.ok(during > 20, "nothing is taken away under the work");
  assert.ok(passedBy, "new work passes it by");
  await built;
  assert.ok((await look()).jobs > 20);
});

it("hands out a finished demo at once, and finishes one that was cut off", { timeout: 240_000 }, async () => {
  const before = await look();
  await freshDemoUser();
  assert.equal((await look()).at, before.at);
  await db.delete(leads).where(eq(leads.studioId, before.id!));
  await db.update(studios).set({ createdAt: new Date(0) }).where(eq(studios.id, before.id!));
  assert.equal(await renewDemo(new Date("2026-03-01T10:00:00Z")), true);
  const now = await look();
  assert.deepEqual([now.studios, now.id, now.jobs, now.people], [1, before.id, before.jobs, before.people]);
  // Nobody holds the lock any more.
  const [{ free }] = await db.execute<{ free: boolean }>(sql`select pg_try_advisory_xact_lock(hashtext('demo')) as free`);
  assert.equal(free, true);
});

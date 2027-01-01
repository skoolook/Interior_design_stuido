/** Safety papers: the drafts, who may approve what, and what the building sees. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { approvals, clients, leads, memberships, milestones, quotationLines, quotations, studioSettings, studios, users, type Role } from "@/db/schema";
import type { StudioContext } from "@/lib/auth";
import { ideasOf } from "@/lib/idea-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { SAFETY_DOC, WORK_KEYS, draftPaper, isWork, levelOf, linesOf, paperProblem, peopleProblem, worksFor, type Paper } from "@/lib/safety";
import * as safety from "@/lib/safety-service";

const tag = `safe-${Date.now()}`, D = today(), U = {} as Record<Role, Actor>;
const PEOPLE = { lead: "Omar", leadPhone: "050", firstAider: "Imran", assembly: "Main gate", hospital: "City Hospital" };
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, job: typeof leads.$inferSelect;
const ctx = (role: Role) => ({ studio: S, role, user: { id: U[role].userId, name: role, email: "x@example.test" }, studios: [] }) as unknown as StudioContext;
const now = async () => (await safety.safetyOf(S.id, job.id))!;
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag }, { name: `${tag}b` }]).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const role of ["owner", "project_manager", "salesperson", "surveyor", "designer"] as Role[]) {
    const [u] = await db.insert(users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[role] = { studioId: S.id, userId: u.id, name: role, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", wonValueAed: 1000, ownerId: U.salesperson.userId } as never).returning();
  const [q] = await db.insert(quotations).values({ studioId: S.id, leadId: job.id, number: "QT-1", token: crypto.randomUUID(), status: "accepted" } as never).returning();
  await db.insert(quotationLines).values(["ceilings", "stone_tile"].map((trade, position) => ({ quotationId: q.id, position, name: "x", trade, unit: "m2", quantity: 1, costFils: 1, priceFils: 2 })) as never);
  await db.insert(milestones).values({ studioId: S.id, leadId: job.id, name: "Start", startOn: addDays(D, 5), dueOn: addDays(D, 9) });
  await db.insert(approvals).values({ studioId: S.id, leadId: job.id, name: "Building permission", authority: "Building", stage: "start", docs: [{ name: "Layout", done: false }, { name: SAFETY_DOC, done: false }] });
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("drafts papers that a person can approve, for every kind of work", () => {
  for (const k of WORK_KEYS) {
    const p = draftPaper(k, "Omar", D);
    assert.equal(paperProblem(p), null, k);
    assert.ok(p.hazards.every((h) => levelOf(h) !== "high"));
    assert.match(paperProblem(draftPaper(k, "", D)) ?? "", /by whom/, `${k}: somebody has to be named`);
  }
  assert.deepEqual([1, 2, 3, 4, 6, 9].map((n) => levelOf(n === 9 ? { p: 3, s: 3 } : n === 6 ? { p: 2, s: 3 } : n === 4 ? { p: 2, s: 2 } : { p: 1, s: n })), ["low", "low", "medium", "medium", "high", "high"]);
  assert.deepEqual(worksFor(["mep", "nonsense"]), ["power", "water", "ac", "fire", "move"]);
  assert.ok(worksFor([]).length > 2);
  assert.equal(isWork("constructor"), false);
  assert.deepEqual(linesOf("1. One\n\n- Two\n • Three\n30 mA device"), ["One", "Two", "Three", "30 mA device"]);
});
it("says what is missing", () => {
  const good = draftPaper("tile", "Omar", D);
  const bad = (x: Partial<Paper>) => paperProblem({ ...good, ...x }) ?? "";
  assert.match(bad({ scope: " " }), /what the work is/);
  assert.match(bad({ steps: ["One"] }), /steps/);
  assert.match(bad({ hazards: [] }), /could go wrong/);
  assert.match(bad({ hazards: [{ ...good.hazards[0], p: 3, s: 3 }] }), /still high/);
  assert.match(bad({ hazards: [{ ...good.hazards[0], now: "" }] }), /protects/);
  for (const k of Object.keys(PEOPLE)) assert.ok(peopleProblem({ ...PEOPLE, [k]: null }), k);
});
it("is drafted from the quotation after a yes, once", async () => {
  assert.ok(!(await ideasOf(ctx("salesperson"))).some((i) => i.key.startsWith("idea:safety")));
  const idea = (await ideasOf(ctx("project_manager"))).find((i) => i.key === `idea:safety:${job.id}`)!;
  assert.ok(idea);
  for (const r of ["salesperson", "surveyor", "designer"] as Role[]) await assert.rejects(safety.startSafety(U[r], job.id), /role/);
  await assert.rejects(safety.startSafety({ ...U.owner, studioId: B.id }, job.id), /not found/i);
  const both = await Promise.allSettled([idea.run(U.project_manager), idea.run(U.project_manager)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(!(await ideasOf(ctx("project_manager"))).some((i) => i.key.startsWith("idea:safety")));
  const { pack, papers } = await now();
  assert.deepEqual(papers.map((p) => p.work), ["partition", "tile", "move"]);
  assert.equal(pack.people.lead, "project_manager");
  assert.ok(papers[0].body.hazards.some((h) => h.by === addDays(D, 5)), "to be done before the work starts");
});
it("counts only what a person checked, in the version they saw", async () => {
  const pm = U.project_manager, { pack, papers: [a, b, c] } = await now();
  assert.deepEqual((await safety.safetyByToken(pack.token))!.papers, [], "drafts stay inside");
  await assert.rejects(safety.approvePaper(pm, a.id, 1, false), /Confirm/);
  await assert.rejects(safety.approvePaper(pm, a.id, 1, true), /phone/);
  await safety.saveSitePeople(pm, pack.id, PEOPLE);
  await assert.rejects(safety.approvePaper(U.surveyor, a.id, 1, true), /role/);
  await assert.rejects(safety.approvePaper({ ...U.owner, studioId: B.id }, a.id, 1, true), /not found/i);
  await assert.rejects(safety.brief(U.surveyor, a.id, 1, { on: D, names: ["Ali"] }), /Approve the paper first/);
  await safety.savePaper(pm, a.id, 1, { ...a.body, hazards: [{ ...a.body.hazards[0], p: 3, s: 3 }] });
  await assert.rejects(safety.approvePaper(pm, a.id, 1, true), /changed this paper/);
  await assert.rejects(safety.savePaper(pm, a.id, 1, a.body), /changed this paper/);
  await assert.rejects(safety.approvePaper(pm, a.id, 2, true), /still high/);
  await safety.savePaper(pm, a.id, 2, a.body);
  await safety.approvePaper(pm, a.id, 3, true);
  await assert.rejects(safety.saveSitePeople(pm, pack.id, { ...PEOPLE, hospital: null }), /hospital/);
  await assert.rejects(safety.removePaper(pm, a.id), /kept/);
  await assert.rejects(safety.addPaper(pm, pack.id, "tile"), /already/);
  await assert.rejects(safety.addPaper(pm, pack.id, "nope" as never), /Choose/);
  const doc = async () => (await db.select().from(approvals).where(eq(approvals.leadId, job.id)))[0].docs.map((d) => d.done);
  assert.deepEqual(await doc(), [false, false]);
  await safety.approvePaper(pm, b.id, 1, true);
  await safety.approvePaper(U.owner, c.id, 1, true);
  assert.deepEqual(await doc(), [false, true], "ticked off for the building's permission");

  await assert.rejects(safety.brief(U.salesperson, a.id, 3, { on: D, names: ["Ali"] }), /role/);
  await assert.rejects(safety.brief(U.surveyor, a.id, 3, { on: addDays(D, 1), names: ["Ali"] }), /future/);
  await assert.rejects(safety.brief(U.surveyor, a.id, 3, { on: addDays(D, -1), names: ["Ali"] }), /before/);
  await safety.brief(U.surveyor, a.id, 3, { on: D, names: ["Ali", "Ali", "Ravi"] });
  await safety.brief(U.surveyor, a.id, 3, { on: D, names: ["Ali", "Ravi"] });
  assert.deepEqual((await now()).papers[0].briefings.map((x) => x.names), [["Ali", "Ravi"]], "sent twice, noted once");
  const seen = (await safety.safetyByToken(pack.token))!;
  assert.equal(seen.papers.length, 3);
  assert.ok(!JSON.stringify(seen.papers).includes("Ravi"), "the crew's names stay inside");
  assert.equal(await safety.safetyByToken("nope"), null);

  await safety.savePaper(pm, a.id, 3, { ...a.body, scope: "Only the ceiling" });
  assert.equal((await now()).papers[0].approvedAt, null);
  assert.deepEqual(await doc(), [false, false], "changed, so not ready any more");
  assert.equal((await safety.safetyByToken(pack.token))!.papers.length, 2);
});

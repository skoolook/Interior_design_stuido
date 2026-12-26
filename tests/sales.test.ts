/** Enquiries, site visits, messages and market figures. The second half runs against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, count, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, clients, leads, memberships, notifications, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import * as svc from "@/lib/lead-service";
import { winChance } from "@/lib/leads";
import { FIELDS, MESSAGE_KEYS, fill, messageInfo, nextMessage, textsFrom } from "@/lib/messages";
import { SPACE_OF, briefFor, planSpace } from "@/lib/planner";
import type { Actor } from "@/lib/procurement-service";
import { FIT_OUT, MARKET_RATES, UAE_UNITS, budgetCheck, waNumber } from "@/lib/uae";
import { freeSlots, timeText, visitText } from "@/lib/visits";

const NOW = new Date("2027-01-04T06:30:00Z"); // Monday, 10:30 in Dubai
const HOURS = { days: [1, 2, 3, 4, 5, 6], from: 9, to: 18 };

it("offers free hours with notice, apart from other visits, on working days", () => {
  const free = freeSlots(HOURS, [new Date("2027-01-05T07:00:00Z")], NOW);
  assert.equal(free[0].day, "2027-01-04");
  assert.equal(timeText(free[0].slots[0]), "2:00 pm"); // three hours' notice
  assert.deepEqual(free[1].slots.map((s) => s.getUTCHours() + 4), [9, 13, 14, 15, 16, 17]);
  assert.ok(!free.some((d) => d.day === "2027-01-10"), "no Sunday");
  assert.equal(free.length, 12);
  assert.equal(visitText(new Date("2027-01-05T07:00:00Z")), "Tuesday 5 January, 11:00 am");
  // Just after midnight in Dubai it is already the next day.
  assert.equal(freeSlots(HOURS, [], new Date("2027-01-04T20:30:00Z"))[0].day, "2027-01-05");
  assert.deepEqual(freeSlots({ days: [], from: 9, to: 18 }, [], NOW), []);
});

it("fills in messages and picks the one that fits", () => {
  assert.equal(fill("Hi {client}, see {link} {other}", { client: "Noor" }), "Hi Noor, see {other}");
  assert.equal(fill("{client}", { client: "{me}", me: "x" }), "{me}", "what a client typed is never read as a field");
  for (const k of MESSAGE_KEYS)
    for (const lang of ["en", "ar"] as const) {
      const used = [...messageInfo(k)[lang].matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      assert.ok(used.every((f) => (FIELDS as readonly string[]).includes(f)), k);
      assert.equal(used.includes("link"), !!messageInfo(k).link, `${k} ${lang} link`);
    }
  assert.equal(textsFrom([{ key: "hello", lang: "en", body: "Mine" }]).hello.en, "Mine");
  const m = { stage: "qualified", contacted: true, visitAt: null, quote: null, quoteSentAt: null, quoteOpened: false, followUps: 0, room: false } as const;
  assert.equal(nextMessage({ ...m, stage: "new", contacted: false }, NOW), "hello");
  assert.equal(nextMessage({ ...m, visitAt: new Date(NOW.getTime() + 1e7) }, NOW), "visit");
  assert.equal(nextMessage({ ...m, visitAt: new Date(NOW.getTime() - 1e7) }, NOW), "after_visit");
  assert.equal(nextMessage({ ...m, quote: "sent", quoteSentAt: NOW }, NOW), "quote");
  assert.equal(nextMessage({ ...m, quote: "sent", quoteOpened: true }, NOW), "opened");
  assert.equal(nextMessage({ ...m, quote: "sent", followUps: 3 }, NOW), "last_try");
});

it("works out the chance of winning and says why", () => {
  const l = { stage: "quoted", score: 70, touchedAt: NOW, warm: false } as const;
  assert.equal(winChance(l, NOW).pct, 54);
  assert.equal(winChance({ ...l, quoteOpenedAt: NOW, warm: true }, NOW).pct, 69);
  assert.equal(winChance({ ...l, touchedAt: new Date(NOW.getTime() - 40 * 86_400_000) }, NOW).pct, 29);
  assert.equal(winChance({ ...l, stage: "new", score: 0, touchedAt: new Date(0) }, NOW).pct, 3);
  assert.equal(winChance({ ...l, stage: "won" }, NOW).pct, 100);
});

it("keeps market figures in order and checks a budget against them", () => {
  for (const r of MARKET_RATES) assert.ok(r.from > 0 && r.from < r.to, r.name);
  for (const f of Object.values(FIT_OUT)) assert.ok(f.budget[0] <= f.mid[0] && f.mid[0] <= f.premium[0] && f.budget[1] <= f.mid[1] && f.mid[1] <= f.premium[1]);
  assert.deepEqual(budgetCheck("restaurant", 2000, 400_000), { perFoot: 200, enough: false, from: 450, to: 2000, needsAed: 900_000, level: null });
  assert.equal(budgetCheck("apartment", 1000, 200_000)?.level, "mid");
  assert.equal(budgetCheck("clinic", 1000, 200_000), null);
  for (const [a, b] of [["050 123 4567", "971501234567"], ["+971 50 123 4567", "971501234567"], ["00971501234567", "971501234567"], ["501234567", "971501234567"], ["04 123 4567", "97141234567"], ["+91 98765 43210", "919876543210"], ["", ""]]) assert.equal(waNumber(a), b);
});

it("plans every common UAE size without leaving a room out", () => {
  for (const u of UAE_UNITS) {
    const b = briefFor(u.segment, u.sqft * 0.0929, u.style);
    const { missing } = planSpace({ ...b, rooms: { ...b.rooms, ...u.rooms } }, []);
    assert.equal(b.kind, SPACE_OF[u.segment]);
    assert.deepEqual(missing, [], u.name);
  }
});

const tag = `sales-${Date.now()}`;
let studioId: string, token: string;
const actors = {} as Record<Role, Actor>;
const people: string[] = [];
before(async () => {
  const [s] = await db.insert(studios).values({ name: tag }).returning();
  studioId = s.id;
  await db.insert(studioSettings).values({ studioId, visitDays: [0, 1, 2, 3, 4, 5, 6] });
  for (const role of ["owner", "salesperson", "designer"] as Role[]) {
    const [u] = await db.insert(users).values({ email: `${tag}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    people.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId, role });
    actors[role] = { studioId, userId: u.id, name: role, role };
  }
  await assert.rejects(svc.setEnquiryPage(actors.salesperson, true), /permission|role|can't/i);
  await svc.setEnquiryPage(actors.owner, true);
  token = (await db.select().from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0].enquiryToken!;
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, studioId));
  await db.delete(users).where(inArray(users.id, people));
  await db.$client.end();
});
const ask = (name: string, phone: string) => svc.enquire(token, { client: { name, phone, email: null, company: null }, title: `${name}, villa`, projectType: "villa", segment: null, scope: "full_fit_out", community: null, areaSqft: 2000, budgetMaxAed: 500_000, timelineWeeks: null, notes: null });
const byToken = async (t: string) => (await db.select().from(leads).where(eq(leads.visitToken, t)))[0];

it("turns an enquiry into a scored lead with an owner who is told", async () => {
  await svc.setEnquiryPage(actors.owner, true);
  const lead = await byToken(await ask("Noor", "050 123 4567"));
  assert.equal(lead.ownerId, actors.salesperson.userId);
  assert.equal(lead.channel, "website");
  assert.ok(lead.score > 0);
  assert.equal((await db.select().from(notifications).where(and(eq(notifications.userId, actors.salesperson.userId), like(notifications.title, "New enquiry%")))).length, 1);
  // The same person under another spelling of the number.
  const again = await byToken(await ask("Noor A", "+971 50 1234567"));
  assert.equal(again.channel, "repeat_client");
  assert.equal(again.ownerId, lead.ownerId);
  await assert.rejects(svc.enquire("nope", {} as never), /no longer/);
});

it("books a visit once, moves it, and has it confirmed the day before", async () => {
  const [one, two] = [await ask("Ali", "0501111111"), await ask("Hala", "0502222222")];
  const slot = (await svc.visitPage(one))!.slots.at(-1)!.slots[0];
  const both = await Promise.allSettled([svc.clientBooks(one, slot), svc.clientBooks(two, slot)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1, "one salesperson, one visit at a time");
  await assert.rejects(svc.clientBooks(one, new Date(slot.getTime() + 60_000)), /taken/);
  const lead = await byToken(both[0].status === "fulfilled" ? one : two);
  const visits = () => db.select().from(tasks).where(eq(tasks.autoKey, `visit:${lead.id}`));
  assert.equal((await visits()).length, 1);
  await assert.rejects(svc.teamBooks(actors.designer, lead.id, slot), /can't/);
  await assert.rejects(svc.teamBooks(actors.salesperson, lead.id, new Date(0)), /future/);
  const tomorrow = new Date(Date.now() + 86_400_000);
  await svc.teamBooks(actors.salesperson, lead.id, tomorrow);
  assert.equal((await visits()).length, 1, "moved, not added");
  await sweep(studioId);
  await sweep(studioId);
  assert.equal((await db.select().from(tasks).where(like(tasks.autoKey, `confirm:${lead.id}:%`))).length, 1);
  await db.update(leads).set({ stage: "lost" }).where(eq(leads.id, lead.id));
  await assert.rejects(svc.clientBooks(lead.visitToken, slot), /contact the studio/);
});

it("keeps a sent message on the lead as first contact", async () => {
  const lead = await byToken(await ask("Omar", "0503333333"));
  await svc.logMessage(actors.salesperson, lead.id, "whatsapp", "Hello Omar");
  assert.ok((await byToken(lead.visitToken)).firstContactAt);
  assert.equal((await db.select().from(activities).where(and(eq(activities.leadId, lead.id), eq(activities.type, "whatsapp")))).length, 1);
  await assert.rejects(svc.logMessage(actors.designer, lead.id, "whatsapp", "x"), /can't/);
  await assert.rejects(svc.saveMessage(actors.salesperson, "hello", "en", "x"), /permission|role|can't/i);
  await svc.saveMessage(actors.owner, "hello", "en", "Mine {client}");
  assert.equal(textsFrom(await svc.messageRows(studioId)).hello.en, "Mine {client}");
  await svc.saveMessage(actors.owner, "hello", "en", null);
  assert.equal((await svc.messageRows(studioId)).length, 0);
});

it("stops a flood of enquiries", async () => {
  const [{ n }] = await db.select({ n: count() }).from(leads).where(eq(leads.studioId, studioId));
  const [c] = await db.insert(clients).values({ studioId, name: "x" }).returning();
  await db.insert(leads).values(Array.from({ length: 30 - n }, () => ({ studioId, clientId: c.id, title: "x", projectType: "villa" as const })));
  await assert.rejects(ask("Late", "0504444444"), /try again/);
  await svc.setEnquiryPage(actors.owner, false);
  assert.equal(await svc.enquiryStudio(token), null);
});

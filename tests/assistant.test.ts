/** The personal assistant: rings on the minute, asks colleagues for what they promised, and reaches the phone. */
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, notifications, pushDevices, studioSettings, studios, tasks, users } from "@/db/schema";
import { understand, type Who } from "@/lib/ask";
import { answer, carryOut } from "@/lib/ask-service";
import { briefText, isTime, momentOf, spokenTime } from "@/lib/assistant";
import { addDevice, deviceSpeaks, assist, chaseNow, forgetDevice, shiftToday, waitingFor } from "@/lib/assistant-service";
import type { StudioContext } from "@/lib/auth";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { publicKey, realEndpoint, seal, send, vapid } from "@/lib/push";
import { readTask } from "@/lib/read-text";

const T = "2026-12-24"; // a Thursday

it("reads the time out of a sentence", () => {
  const is = (text: string, title: string, dueOn: string, at: string | null, clock = "10:00") => { const r = readTask(text, T, clock); assert.deepEqual([r.title, r.dueOn, r.at], [title, dueOn, at], text); };
  is("Remind me at 4 to call Noor", "Call Noor", T, "16:00");
  is("remind me to call Noor at 4:30 pm tomorrow", "Call Noor", "2026-12-25", "16:30");
  is("Remind me in 20 minutes to check the oven", "Check the oven", T, "10:20");
  is("remind me in 2 hours about the samples", "The samples", "2026-12-25", "01:10", "23:10");
  is("call Noor on Monday at noon", "Call Noor", "2026-12-28", "12:00");
  is("Visit the factory tomorrow 9am", "Visit the factory", "2026-12-25", "09:00");
  is("remind me at 9 to send the drawings", "Send the drawings", "2026-12-25", "09:00", "15:00");
  is("Remind me tomorrow at 8 in the evening to pay", "Pay", "2026-12-25", "20:00");
  is("Meet Omar at 5 o'clock", "Meet Omar", T, "17:00");
  // Not times.
  is("Deliver at 12 Marina Road", "Deliver at 12 Marina Road", T, null);
  is("Order handles by 5 January", "Order handles by 5 January", T, null);
  is("Order 24 am 5 bolts", "Order 24 am 5 bolts", T, null);
  is("Send 3 samples", "Send 3 samples", T, null);
});
const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Sara" }, { id: "omar", name: "Omar Aziz" }], leads: [{ id: "1", client: "Noor Haddad", title: "Palm", stage: "design" }] };
it("understands what one asks an assistant", () => {
  const is = (s: string, want: object) => { const r = understand(s, T, who) as never; assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, r[k]])), want, s); };
  is("Remind me at 4 to call Noor Haddad", { do: "task", at: "16:00", call: true, to: null });
  is("Remind Omar to send the plan at 3pm", { do: "task", at: "15:00", to: { id: "omar", name: "Omar Aziz" } });
  is("Remind me in 10 minutes to leave", { do: "task", title: "Leave", at: "10:10" });
  is("Brief me", { do: "show", what: "brief" });
  is("Good morning", { do: "show", what: "brief" });
  is("Who owes me something?", { do: "show", what: "waiting" });
  is("Move everything to tomorrow", { do: "shift" });
  is("Chase them", { do: "chase" });
  is("Remind everyone", { do: "chase" });
});
it("says the day in a few sentences", () => {
  assert.deepEqual(briefText({ tasks: [], reminders: [], waiting: [], ready: 0 }), ["Your list is empty."]);
  assert.equal(briefText({ tasks: [{ title: "Call Noor", late: true }, { title: "Send plan" }], reminders: [{ title: "Pay", at: "16:00" }], waiting: [{ who: "Omar", title: "Samples" }], ready: 2 }).join(" "),
    "You have 2 things today, 1 of them late. Start with this: call Noor. At 4 pm: pay. Omar still owes you this: samples. 2 things are ready for your yes.");
  assert.deepEqual([spokenTime("00:05"), spokenTime("12:00"), isTime("ring", 6), isTime("ring", 7), isTime("ring", 21)], ["12:05 am", "12 pm", false, true, false]);
});

it("seals a message as the standard says, for the browsers' own services only", async () => {
  // The example in RFC 8291, appendix A.
  const un = (s: string) => Buffer.from(s, "base64url");
  const got = seal("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { priv: un("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), salt: un("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(got.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  const [, jwt, k] = vapid("https://fcm.googleapis.com/fcm/send/x").match(/^vapid t=([^,]+), k=(.+)$/)!;
  assert.equal(k, publicKey());
  const [h, p, s] = jwt.split(".");
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: un(k).subarray(1, 33).toString("base64url"), y: un(k).subarray(33).toString("base64url") } });
  assert.ok(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, un(s)));
  assert.equal(JSON.parse(un(p).toString()).aud, "https://fcm.googleapis.com");
  for (const ok of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/Q", "https://updates.push.services.mozilla.com/wpush/v2/g", "https://wns2-par02p.notify.windows.com/w/?token=1"]) assert.ok(realEndpoint(ok), ok);
  for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://localhost/x", "https://169.254.169.254/", "https://evilpush.apple.com/", "https://fcm.googleapis.com:8443/x", "x"]) assert.ok(!realEndpoint(bad), bad);
  const d = { endpoint: "https://fcm.googleapis.com/x", p256dh: publicKey(), auth: "BTBZMqHH6r4Tts7J_aSIgg" };
  const says = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
  assert.deepEqual([await send(d, { title: "a", href: "/", tag: "1" }, says(201)), await send(d, { title: "a", href: "/", tag: "1" }, says(410)), await send(d, { title: "a", href: "/", tag: "1" }, says(500))], ["sent", "gone", "failed"]);
});

const tag = `pa-${Date.now()}`;
let S: typeof studios.$inferSelect;
const U: Record<string, Actor> = {};
before(async () => {
  [S] = await db.insert(studios).values({ name: tag, slug: tag } as never).returning();
  await db.insert(studioSettings).values({ studioId: S.id } as never).onConflictDoNothing();
  for (const [name, role] of [["Omar", "owner"], ["Lina", "designer"]] as const) {
    const [u] = await db.insert(users).values({ name, email: `${tag}-${name}@example.test`, passwordHash: "x" } as never).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role, briefedOn: "2999-01-01", wrappedOn: "2999-01-01" });
    U[name] = { studioId: S.id, userId: u.id, name, role };
  }
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, S.id));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});
const go = (now: Date, call: typeof fetch) => assist(now, call, S.id);
const ctx = (a: Actor) => ({ studio: S, role: a.role, user: { id: a.userId, name: a.name }, studios: [] }) as unknown as StudioContext;
const told = (a: Actor) => db.select().from(notifications).where(and(eq(notifications.studioId, S.id), eq(notifications.userId, a.userId)));
const D = today();
/** Noon on a day people work. */
const noon = momentOf(new Date(`${D}T00:00:00Z`).getUTCDay() === 0 ? addDays(D, 1) : D, "12:00");
const quiet = (async () => { throw new Error("no device, no call"); }) as unknown as typeof fetch;

it("rings once, on the minute, also on the phone, and in words only that phone can read", async () => {
  const phone = createECDH("prime256v1"); phone.generateKeys();
  const auth = Buffer.alloc(16, 7);
  const endpoint = `https://fcm.googleapis.com/fcm/send/${tag}`;
  await assert.rejects(addDevice(U.Lina.userId, { endpoint: "https://example.test/x", p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") }), /can't receive/);
  await addDevice(U.Omar.userId, { endpoint, p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") });
  await addDevice(U.Lina.userId, { endpoint, p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") });
  assert.equal((await db.select().from(pushDevices).where(eq(pushDevices.endpoint, endpoint)))[0].userId, U.Lina.userId, "a browser rings for one person");
  const r = await answer(ctx(U.Lina), "Remind me in 10 minutes to call the tile shop");
  assert.match(r.detail!, / at \d/);
  await assert.rejects(carryOut(ctx(U.Lina), { do: "task", title: "Late", dueOn: addDays(D, -1), at: "10:00", lead: null, to: null, call: false }), /has passed/);
  const { taskId } = await carryOut(ctx(U.Lina), r.plan as never);
  const got: string[] = [];
  const call = (async (_: string, o: RequestInit) => {
    const b = Buffer.from(o.body as Uint8Array), salt = b.subarray(0, 16), theirs = b.subarray(21, 86), body = b.subarray(86);
    const ikm = Buffer.from(hkdfSync("sha256", phone.computeSecret(theirs), auth, Buffer.concat([Buffer.from("WebPush: info\0"), phone.getPublicKey(), theirs]), 32));
    const c = createDecipheriv("aes-128-gcm", Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16)), Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12)));
    c.setAuthTag(body.subarray(-16));
    got.push(Buffer.concat([c.update(body.subarray(0, -16)), c.final()]).subarray(0, -1).toString());
    return new Response(null, { status: got.length > 1 ? 410 : 201 });
  }) as unknown as typeof fetch;
  await go(new Date(), call);
  assert.equal(got.length, 0, "not before its time");
  const later = new Date(Date.now() + 11 * 60_000);
  await Promise.all([go(later, call), go(later, call)]);
  assert.equal(got.length, 1);
  assert.equal(JSON.parse(got[0]).title, "Call the tile shop");
  assert.equal((await told(U.Lina)).length, 1);
  // Put forward it rings again; a phone that is gone is forgotten.
  await db.update(tasks).set({ remindedAt: null }).where(eq(tasks.id, taskId!));
  await go(later, call);
  assert.equal(got.length, 2);
  assert.equal((await db.select().from(pushDevices).where(eq(pushDevices.endpoint, endpoint))).length, 0);
  // A phone in Arabic reads it in Arabic. Names stay as they are.
  const mine = { endpoint, p256dh: phone.getPublicKey("base64url"), auth: auth.toString("base64url") };
  await addDevice(U.Lina.userId, mine);
  await deviceSpeaks(endpoint, U.Omar.userId, "ar");
  const lang = async () => (await db.select().from(pushDevices).where(eq(pushDevices.endpoint, endpoint)))[0]?.lang;
  assert.equal(await lang(), "en", "only whoever it rings for");
  await deviceSpeaks(endpoint, U.Lina.userId, "ar");
  assert.equal(await lang(), "ar");
  const clean = (s: string) => s.replace(/[\u200f\u2068\u2069]/g, "");
  await db.update(tasks).set({ remindedAt: null }).where(eq(tasks.id, taskId!));
  await go(later, call);
  assert.equal(clean(JSON.parse(got[2]).title), "اتصل: the tile shop");
  assert.match(clean(JSON.parse(got[2]).body), /^طلبت التذكير الساعة \d\d:\d\d$/);
  await addDevice(U.Lina.userId, mine, "ar");
  const eight = new Date(noon.getTime() + 8 * 3_600_000); // Only ringing is done at that hour.
  await db.insert(notifications).values(["Measure Villa 7", "To fix: Oak door", "Measure Villa 8", "Measure Villa 9"].map((title) => ({ studioId: S.id, userId: U.Lina.userId, title, href: "/tasks", createdAt: eight })));
  await go(eight, call);
  assert.equal(clean(JSON.parse(got[3]).title), "الجديد لديك: 4");
  assert.match(clean(JSON.parse(got[3]).body), /قياس Villa [789]/);
  await forgetDevice(undefined);
  await db.update(tasks).set({ doneAt: new Date() }).where(eq(tasks.id, taskId!));
  await db.delete(notifications).where(eq(notifications.studioId, S.id));
});

it("asks a colleague for what they promised, kindly and not forever", async () => {
  const base = { studioId: S.id, assigneeId: U.Lina.userId, createdById: U.Omar.userId };
  await db.insert(tasks).values([{ ...base, title: "Send the plan", dueOn: addDays(D, -1) }, { ...base, title: "Pick the oak", dueOn: addDays(D, -2) }, { ...base, title: "Not yet due", dueOn: addDays(D, 9) }, { ...base, title: "Own thing", createdById: U.Lina.userId, dueOn: addDays(D, -1) }]);
  await go(new Date(noon.getTime() - 5 * 3_600_000), quiet);
  assert.equal((await told(U.Lina)).length, 0, "nobody is chased at seven in the morning");
  await Promise.all([go(noon, quiet), go(noon, quiet)]);
  let l = await told(U.Lina);
  assert.equal(l.length, 1, "one message for two things");
  assert.match(l[0].title, /^Omar is waiting for 2 things$/);
  assert.equal(await chaseNow(U.Omar), 1, "the third thing hadn't been asked for yet");
  assert.equal(await chaseNow(U.Omar), 0, "not twice on one day");
  assert.deepEqual((await waitingFor(U.Omar)).map((w) => [w.title, w.chased, w.late]), [["Pick the oak", 1, true], ["Send the plan", 1, true], ["Not yet due", 1, false]]);
  for (let n = 0; n < 5; n++) { await db.update(tasks).set({ chasedOn: addDays(D, -4) }).where(eq(tasks.studioId, S.id)); await go(noon, quiet); }
  l = await told(U.Lina);
  assert.equal(l.filter((x) => /2 things/.test(x.title)).length, 3, "three times at most");
  assert.equal((await told(U.Omar)).filter((x) => /hasn't finished/.test(x.title)).length, 2, "after two times the one who asked hears it");
  assert.match((await answer(ctx(U.Omar), "who owes me something?")).say, /3 things with others/);
});

it("says good morning once, looks back once, and moves what is left", async () => {
  await db.delete(notifications).where(eq(notifications.studioId, S.id));
  await db.update(memberships).set({ briefedOn: null, wrappedOn: null }).where(eq(memberships.studioId, S.id));
  await db.update(tasks).set({ chased: 9 }).where(eq(tasks.studioId, S.id));
  const at = (h: number) => new Date(noon.getTime() + (h - 12) * 3_600_000);
  await go(at(6), quiet);
  assert.equal((await told(U.Lina)).length, 0);
  await Promise.all([go(at(8), quiet), go(at(8), quiet)]);
  await go(at(9), quiet);
  const [m, ...more] = await told(U.Lina);
  assert.equal(more.length, 0);
  assert.match(m.title, /^Your day: 3 things$/);
  assert.match(m.detail!, /all late\. Start with this/);
  await go(at(17), quiet); await go(at(18), quiet);
  assert.equal((await told(U.Lina)).filter((x) => /3 left today/.test(x.title)).length, 1);
  assert.equal(await shiftToday(U.Lina), 3);
  assert.equal(await shiftToday(U.Lina), 0);
  assert.equal(await shiftToday(U.Omar), 0, "nobody's list but one's own");
  assert.match((await answer(ctx(U.Lina), "brief me")).say, /^(You have|Your list)/);
});

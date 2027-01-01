import assert from "node:assert/strict";
import { it } from "node:test";
import http from "node:http";
import { setTimeout as nap } from "node:timers/promises";
import { Line, keepStanding, passes } from "@/lib/rush";

it("makes a fixed number of pages at a time, in the order people came", () => {
  const line = new Line(2, 2, 1000), said: string[] = [];
  const come = (who: string, sure = false) => line.enter(() => said.push(who), () => said.push(`${who} no`), sure);
  come("a"); come("b"); come("c"); const quit = come("d"); come("e"); come("open page", true);
  assert.deepEqual(said, ["a", "b", "e no"], "only the one the line had no room for is turned away");
  quit!();
  line.leave(); line.leave();
  assert.deepEqual(said, ["a", "b", "e no", "c", "open page"]);
  line.leave(); line.leave();
  assert.deepEqual(line.state, { busy: 0, waiting: 0 });
});

it("doesn't keep anybody waiting for ever, except a page that is open already", async () => {
  const line = new Line(1, 5, 20), said: string[] = [];
  line.enter(() => said.push("a"), () => {});
  line.enter(() => said.push("b"), () => said.push("b no"));
  line.enter(() => said.push("c"), () => said.push("c no"), true);
  await nap(50);
  assert.deepEqual(said, ["a", "b no"]);
  line.leave();
  assert.deepEqual(said, ["a", "b no", "c"]);
});

it("never holds up saving, files or the health check", () => {
  for (const [m, u] of [["POST", "/leads"], ["GET", "/_next/static/a.js"], ["GET", "/api/health"], ["GET", "/icon.png?x=1"]]) assert.ok(passes(m, u), u);
  for (const u of ["/leads", "/api/pulse", "/photo/1", "/quotes?file=a.png"]) assert.ok(!passes("GET", u), u);
});

it("stays up in a crowd, and lets the line go when people leave", async () => {
  Object.assign(process.env, { PAGES_AT_ONCE: "2", PAGES_WAITING: "3" });
  keepStanding();
  let now = 0, most = 0;
  const server = http.createServer((_, res) => { now++; most = Math.max(most, now); setTimeout(() => { now--; res.end("ok"); }, 250); }).listen(0);
  const { port } = server.address() as { port: number }, get = (path = "/", init?: RequestInit) => fetch(`http://127.0.0.1:${port}${path}`, init);
  const all = await Promise.all(Array.from({ length: 12 }, () => get()));
  assert.equal(most, 2);
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 503).length], [5, 7]);
  assert.match(await all.find((r) => r.status === 503)!.text(), /http-equiv="refresh"/);
  const open = await Promise.all(Array.from({ length: 12 }, () => get("/", { headers: { rsc: "1" } })));
  assert.ok(open.every((r) => r.status === 200), "a page that is open is never made to load afresh");
  await Promise.all(Array.from({ length: 5 }, () => get("/", { signal: AbortSignal.timeout(60) }).catch(() => null)));
  await nap(700);
  assert.equal((await get()).status, 200, "nobody who left still holds a place");
  server.close();
  server.closeAllConnections();
});

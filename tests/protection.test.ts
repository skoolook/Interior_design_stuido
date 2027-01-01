import assert from "node:assert/strict";
import { after, it } from "node:test";
import robots from "@/app/robots";
import { db } from "@/db";
import { counted } from "@/lib/crowd";
import { clearFailures, isThrottled, recordFailure } from "@/lib/throttle";

after(() => db.$client.end());
it("counts wrong tries per person and per place, apart from a browser they know", async () => {
  const who = `t${Date.now()}@example.com`;
  for (let i = 0; i < 10; i++) await recordFailure(who, `login@${who}`);
  assert.deepEqual([await isThrottled(who), await isThrottled(`known:${who}`), await isThrottled(`login@${who}`, 60)], [true, false, false]);
  await clearFailures(who);
  assert.equal(await isThrottled(who), false);
  await recordFailure(null);
  await clearFailures(`login@${who}`);
});
it("lets people read and stops a robot", () => {
  const now = 1_000_000;
  for (let i = 0; i < 5; i++) assert.ok(counted("a", now, 5));
  assert.ok(!counted("a", now, 5) && counted("b", now, 5) && counted("a", now + 16 * 60_000, 5));
  for (let i = 0; i < 20_100; i++) counted(`x${i}`, now);
  assert.ok(counted("fresh", now));
});
it("keeps robots out of everything but the front page and the marketplace", () => {
  const rules = robots().rules as { userAgent: string | string[]; disallow: string | string[] }[];
  assert.ok(rules[0].userAgent.includes("GPTBot") && rules[0].disallow === "/" && rules[1].disallow.includes("/"));
});

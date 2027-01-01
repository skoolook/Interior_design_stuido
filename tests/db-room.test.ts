import assert from "node:assert/strict";
import { test } from "node:test";
import { drainLogs } from "../src/lib/db-room";

/** A database whose logs shrink by `step` with each checkpoint. */
const pretend = (size: number, step: number) => {
  const said: string[] = [];
  return { said, ask: async (text: string) => {
    said.push(text);
    if (text === "checkpoint") size -= step;
    return [{ n: String(size) }];
  } };
};

test("clears old logs until they are small, leaves small ones alone, and does not go on for ever", async () => {
  const count = (said: string[]) => said.filter((s) => s === "checkpoint").length;
  const big = pretend(285e6, 50e6), small = pretend(60e6, 50e6), stuck = pretend(285e6, 0);
  await drainLogs(big.ask);
  await drainLogs(small.ask);
  await drainLogs(stuck.ask);
  assert.deepEqual([big, small, stuck].map((d) => count(d.said)), [4, 0, 40]);
});

/** What the voice agent hears, when a yes counts, and what it reads out. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { aloud, chosen, heard, spoken, verdict } from "@/lib/voice";

it("leaves politeness out of the request", () => {
  assert.equal(heard("Hey Fitwise, can you please draft the price for Atlas?"), "draft the price for Atlas?");
  assert.equal(heard("Fit wise what is late"), "what is late");
  assert.equal(heard("What can you do for me?"), "What can you do for me?");
  assert.equal(heard("Call Noor tomorrow, please."), "Call Noor tomorrow");
  assert.equal(heard("hey fitwise"), "");
});
it("takes only a plain answer for a yes", () => {
  for (const s of ["Yes", "yes please.", "Go ahead!", "OK", "do it"]) assert.equal(verdict(s), "yes", s);
  for (const s of ["No", "don’t do it", "never mind", "not now"]) assert.equal(verdict(s), "no", s);
  for (const s of ["yes but on Thursday", "no idea what is late", "yes and call Noor", "okay what is late", "yesterday", "right now", "send it to Omar"]) assert.equal(verdict(s), null, s);
  for (const s of ["Stop", "that's all", "thank you", "No thanks", "bye bye"]) assert.equal(verdict(s), "stop", s);
  assert.equal(verdict("skip this"), "next");
});
it("reads an answer out, with the question last", () => {
  const card = { key: "idea:po:1:1", why: "x", yes: "Approve", href: "/", must: true };
  assert.equal(aloud({ say: "Order 12", detail: "AED 10,620.50 · before VAT", plan: { do: "none" } }), "Order 12. 10,620.50 dirhams, before VAT. Shall I do it?");
  const money = aloud({ say: "2 things are ready", ideas: [{ ...card, say: "Order from “Stone” for AED 1.4m" }, { ...card, say: "Other" }] });
  assert.match(money, /1\.4 million dirhams/);
  assert.match(money, /needs your finger/);
  assert.doesNotMatch(money, /Other|Shall I/);
  assert.match(aloud({ say: "x", ideas: [{ ...card, must: false, say: "Make it" }] }), /Shall I do it\?$/);
  assert.match(aloud({ say: "Which one?", choices: [{ leadId: "1", name: "Atlas" }, { leadId: "2", name: "Cove" }] }), /Atlas, or Cove\?$/);
  assert.match(aloud({ say: "Late", rows: Array.from({ length: 7 }, (_, n) => ({ title: `Job ${n}`, detail: "", href: "/" })) }), /And 2 more\. Say “?tell me more”? to hear them\.$/);
  assert.ok(aloud({ say: "Long. ".repeat(300) }).length < 1_150);
});
it("knows which one was meant, or asks again", () => {
  const from = [{ name: "Atlas Offices" }, { name: "Atlas Villa" }, { name: "Cove Café" }];
  assert.equal(chosen("the villa", from)?.name, "Atlas Villa");
  assert.equal(chosen("the second one", from)?.name, "Atlas Villa");
  assert.equal(chosen("Atlas", from), null);
  assert.equal(chosen("something else", from), null);
});

it("stops however someone says it, and never by accident", () => {
  for (const t of ["Stop", "Okay, hang up.", "Hang up", "I said stop", "please stop", "stop it now", "Stop talking please", "can you stop", "OK stop", "That's enough", "Alright, goodbye", "shut up", "That's it. Okay, hang up"]) assert.equal(verdict(t), "stop", t);
  for (const t of ["Stop the work at Harbour Office", "Hang up the curtains at Palm Villa tomorrow", "Tell Omar to stop the delivery", "Is there enough tile glue", "End of month report", "How is my day"]) assert.equal(verdict(t), null, t);
});

it("reads money out as words", () => {
  assert.equal(spoken("AED 1,425,000 of AED 2,000,000 won, AED 1.4m open, AED 90k late."), "1,425,000 dirhams of 2,000,000 dirhams won, 1.4 million dirhams open, 90 thousand dirhams late.");
});

it("tells the whole of it when asked for more, and always offers a step", () => {
  for (const t of ["Tell me more", "more details please", "Go on", "in detail", "explain it", "give me everything", "the rest"]) assert.equal(verdict(t), "more", t);
  for (const t of ["more tiles for Palm Villa", "explain why Noor said no", "the rest of the tiles tomorrow"]) assert.equal(verdict(t), null, t);
  const r = { say: "9 things late", rows: Array.from({ length: 9 }, (_, n) => ({ title: `Job ${n}`, detail: "held up", href: "/" })), next: [{ say: "Shall I go on?", ask: "What is late?" }] };
  assert.match(aloud(r), /Job 4, held up\. And 4 more\. .* Shall I go on\?$/); assert.match(aloud(r, true), /Job 8, held up\. Shall I go on\?$/);
  assert.match(aloud({ ...r, detail: "Long one. ".repeat(300) }), /on your screen\. Shall I go on\?$/);
});

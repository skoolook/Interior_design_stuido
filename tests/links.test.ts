import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { it } from "node:test";
import { ARABIC } from "@/lib/arabic";
import { FRONT } from "@/lib/front";
import { isInside } from "@/lib/inside";

const code = readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => join("src", f)).filter((f) => /\.tsx?$/.test(f));
/** Every page and file the app can answer with, as the parts of its address. Folders in brackets aren't part of it. */
const pages = code.filter((f) => /^src\/app\/(.*\/)?(page|route)\.tsx?$/.test(f)).map((f) => ({ f, parts: relative("src/app", dirname(f)).split("/").filter((p) => p && !p.startsWith("(")) }));
const find = (path: string) => {
  const parts = path.split("/").filter(Boolean);
  return pages.find((p) => p.parts.length === parts.length && p.parts.every((a, i) => a.startsWith("[") || parts[i].includes("*") || a === parts[i]));
};
/** Beginnings of addresses that the code finishes itself, and the insides of an Excel file. */
const STARTS = /^\/(po|rfq|supplier|trip|photo\/|xl\/.*)$/;

it("only points at pages that are there", () => {
  let n = 0;
  for (const f of code) {
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(/["'`](\/[a-zA-Z](?:\$\{[^{}]*\}|[^"'`\s<>])*)["'`]/g)) {
      const path = m[1].replace(/\$\{[^{}]*\}/g, "*").split(/[?#]/)[0];
      if (path.includes("\\") || path.includes("${") || STARTS.test(path) || /\.(js|png|svg)$/.test(path)) continue;
      n++;
      // A gap at the end can be the rest of the address, or nothing.
      const ok = find(path) ?? (path.endsWith("*") ? find(path.replace(/\/?\*+$/, "")) : undefined);
      assert.ok(ok, `${f}:${text.slice(0, m.index).split("\n").length} points at ${m[1]}, and there is no such page`);
    }
  }
  assert.ok(n > 900, `found only ${n}`);
});
it("has Arabic for the public first page", () => {
  const parts = ["src/app/page.tsx", "src/components/hall.tsx", "src/components/demo-button.tsx"].map((f) => readFileSync(f, "utf8"));
  const said = [...parts.join("\n").matchAll(/\bt\((?:pending \? "([^"]+)" : )?"([^"]+)"/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean), rooms = [...parts[0].matchAll(/name: "([^"]+)", text: "([^"]+)"/g)].flatMap((m) => [m[1], m[2]]);
  assert.ok(said.length > 25 && rooms.length === 12);
  for (const s of [...said, ...rooms, ...FRONT, ...[...parts[0].matchAll(/\["\w+", "(\w+)"\]/g)].map((m) => m[1])]) assert.ok(Object.hasOwn(ARABIC, s), `No Arabic for "${s}"`);
  // The part that runs in the browser gets only what is on this list.
  for (const m of parts.slice(1).join("\n").matchAll(/\bt\("([^"]+)"/g)) assert.ok(FRONT.includes(m[1]), `"${m[1]}" isn't sent to the visitor`);
});
it("has Arabic for signing in and signing up", () => {
  const files = ["layout", "login/page", "login/login-form", "signup/signup-form", "forgot/page", "reset/[token]/page"].map((f) => readFileSync(`src/app/(auth)/${f}.tsx`, "utf8")).join("\n");
  const said = [...files.matchAll(/\bt\((?:[^()"]+ \? "([^"]+)" : )?"([^"]+)"/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean), more = [...files.matchAll(/(?:title|text|label): "([^"]+)"/g)].map((m) => m[1]);
  const back = [...readFileSync("src/app/actions/auth.ts", "utf8").split("async function findOpenInvite")[0].matchAll(/(?:error: |email\(|min\(\d, )"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(said.length > 30 && back.length > 7);
  for (const s of [...said, ...more, ...back]) assert.ok(Object.hasOwn(ARABIC, s), `No Arabic for "${s}"`);
});
it("never sends anyone outside after signing in", () => {
  for (const s of ["/dashboard", "/leads/1?tab=a&b=%20c#notes", "/"]) assert.ok(isInside(s), s);
  for (const s of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "evil", "", " /x", "javascript:alert(1)"]) assert.ok(!isInside(s), JSON.stringify(s));
});

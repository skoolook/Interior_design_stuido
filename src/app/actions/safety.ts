"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formDay, formInt, formText, numberedFields } from "@/lib/form-values";
import { readMore } from "@/lib/made";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, fail, type Actor } from "@/lib/procurement-service";
import { linesOf, type Hazard, type Score, type WorkKey } from "@/lib/safety";
import * as safety from "@/lib/safety-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const text = (v: unknown) => formText.parse(v ?? "") ?? "";
async function save(work: (actor: Actor) => Promise<string>): Promise<FormState> {
  try {
    const ok = await work(actorOf(await requireStudio()));
    revalidatePath("/", "layout");
    return { ok: readMore(await tongue(), ok) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readMore(await tongue(), e.message) };
    if (e instanceof z.ZodError) return { error: readMore(await tongue(), e.issues[0].message) };
    throw e;
  }
}
function hazardsOf(fd: FormData): Hazard[] {
  const f = numberedFields(fd, "h"), out: Hazard[] = [];
  for (let n = 0; n < 40 && f[`${n}.hazard`] !== undefined; n++) {
    if (f[`${n}.out`]) continue;
    const at = (k: string) => text(f[`${n}.${k}`]), score = (k: string) => (formInt("The score", 1, 3).parse(f[`${n}.${k}`]) ?? 3) as Score;
    const now = linesOf(at("now")).join("\n");
    if (at("hazard")) out.push({ hazard: at("hazard").slice(0, 300), who: at("who").slice(0, 300), now, p: score("p"), s: score("s"), more: at("more"), person: at("person").slice(0, 200), by: formDay("date").parse(f[`${n}.by`]) });
    else if (now || at("more")) fail("Say what could go wrong, or empty the rest of that row");
  }
  return out;
}
export async function safetyAction(_: FormState, fd: FormData): Promise<FormState> {
  const to = () => id.parse(fd.get("id")), rev = () => formInt("The version", 1, 1e6).parse(fd.get("rev")) ?? 0;
  switch (fd.get("intent")) {
    case "start": return save(async (a) => `${await safety.startSafety(a, to())} papers drafted. Check each one against the site.`);
    case "people": return save(async (a) => { await safety.saveSitePeople(a, to(), { lead: text(fd.get("lead")) || null, leadPhone: text(fd.get("leadPhone")) || null, firstAider: text(fd.get("firstAider")) || null, assembly: text(fd.get("assembly")) || null, hospital: text(fd.get("hospital")) || null }); return "Saved"; });
    case "save": return save(async (a) => { await safety.savePaper(a, to(), rev(), { scope: text(fd.get("scope")), steps: linesOf(text(fd.get("steps"))), tools: linesOf(text(fd.get("tools"))), ppe: linesOf(text(fd.get("ppe"))), permits: linesOf(text(fd.get("permits"))), hazards: hazardsOf(fd) }); return "Saved. It needs an approval before work starts."; });
    case "approve": return save(async (a) => { await safety.approvePaper(a, to(), rev(), fd.get("checked") === "on"); return "Approved"; });
    case "brief": return save(async (a) => { await safety.brief(a, to(), rev(), { on: formDay("date").parse(fd.get("on")) ?? fail("Enter the day"), names: linesOf(text(fd.get("names"))) }); return "Noted"; });
    case "add": return save(async (a) => { await safety.addPaper(a, to(), String(fd.get("work")) as WorkKey); return "Drafted. Check it against the site."; });
    case "remove": return save(async (a) => { await safety.removePaper(a, to()); return "Removed"; });
    default: return { error: "Something went wrong. Reload the page and try again." };
  }
}

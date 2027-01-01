import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { TransactionRollbackError, and, eq, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { assistantUse, studioSettings } from "@/db/schema";
import { understand, type Who } from "./ask";
import { answer, whoIs, type Reply } from "./ask-service";
import { clockOf } from "./assistant";
import type { StudioContext } from "./auth";
import { COMMANDS, LIMITS, SYSTEM, costOf, dailyMicro, mostOf, offers, toReply, toolText, wantsClaude, whoText } from "./claude";
import { isDemo } from "./demo-account";
import { getStudioSettings } from "./lead-data";
import { dayText, today } from "./procurement";
import { ProcurementError, fail, type Actor } from "./procurement-service";
import { can } from "./roles";

type Ask = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Send = (p: Ask, o: { signal: AbortSignal }) => Promise<Anthropic.Beta.Messages.BetaMessage>;
export type Past = { you: string; back: string }[];

const modelName = () => process.env.CLAUDE_MODEL ?? "";
const limits = () => ({ CLAUDE_DAILY_USD: process.env.CLAUDE_DAILY_USD, CLAUDE_DEMO_USD: process.env.CLAUDE_DEMO_USD });
export const claudeReady = () => !!process.env.ANTHROPIC_API_KEY && !!modelName();
let client: Anthropic | undefined;
/** No second try: after a lost line the first one may have been paid for already. */
const claude = () => (client ??= new Anthropic({ timeout: 45_000, maxRetries: 0 }));
const send: Send = (p, o) => claude().beta.messages.create(p, o);

const TOOL: Anthropic.Beta.Messages.BetaTool = {
  name: "fitwise", description: COMMANDS, strict: true,
  input_schema: { type: "object", properties: { command: { type: "string", description: "One command, in English" } }, required: ["command"], additionalProperties: false },
};

/** Money is set aside before a request and settled after it, so that many at once can't go over the day's limit. */
async function setAside(day: string, own: string, most: number, cap: { all: number; own: number }) {
  return db.transaction(async (tx) => {
    for (const [key, max] of [["all", cap.all], [own, cap.own]] as const) {
      const got = most > max ? [] : await tx.insert(assistantUse).values({ day, key, micro: most, calls: 1 })
        .onConflictDoUpdate({ target: [assistantUse.day, assistantUse.key], set: { micro: sql`${assistantUse.micro} + ${most}`, calls: sql`${assistantUse.calls} + 1` }, setWhere: sql`${assistantUse.micro} + ${most} <= ${max}` }).returning({ key: assistantUse.key });
      if (!got.length) tx.rollback();
    }
    return true;
  }).catch((e) => { if (e instanceof TransactionRollbackError) return false; throw e; });
}
const settle = (day: string, own: string, by: number) =>
  db.update(assistantUse).set({ micro: sql`greatest(0, ${assistantUse.micro} + ${by})` }).where(and(eq(assistantUse.day, day), inArray(assistantUse.key, ["all", own])));

/** The rules first. Claude for the rest, when the owner switched it on. If it can't answer, the rules' answer stands. */
export async function converse(ctx: StudioContext, text: string, o: { chosen?: string; near?: string; past?: Past } = {}, by: Send | null = claudeReady() ? send : null): Promise<Reply> {
  const plain = () => answer(ctx, text, o.chosen, o.near);
  if (!by || o.chosen || ctx.role === "partner") return plain();
  const who = await whoIs(ctx);
  if (!wantsClaude(text, understand(text, today(), who, undefined, o.near)) || !(await getStudioSettings(ctx.studio.id)).useClaude) return plain();
  return (await think(ctx, text, o, who, by)) ?? plain();
}

async function think(ctx: StudioContext, text: string, o: { near?: string; past?: Past }, who: Who, by: Send): Promise<Reply | null> {
  const near = who.leads.find((l) => l.id === o.near);
  const day = today(), own = ctx.studio.id, cap = dailyMicro(limits(), isDemo(ctx.user.email));
  const signal = AbortSignal.timeout(LIMITS.seconds * 1000);
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    ...(o.past ?? []).slice(-LIMITS.past).filter((p) => p.you.trim() && p.back.trim()).flatMap((p) => [{ role: "user" as const, content: p.you.slice(0, 1000) }, { role: "assistant" as const, content: p.back.slice(0, 1500) }]),
    { role: "user", content: text.slice(0, 4000) },
  ];
  let shown: Reply | null = null, go: Reply["go"];
  for (let turn = 1; turn <= LIMITS.turns; turn++) {
    const p: Ask = {
      model: modelName(), max_tokens: LIMITS.answer, output_config: { effort: "low" }, cache_control: { type: "ephemeral" },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }, { type: "text", text: whoText({ name: ctx.user.name.split(" ")[0], role: ctx.role, day: dayText(day), clock: clockOf(new Date()), near: near && `${near.client}, ${near.title}` }) }],
      tools: [TOOL], messages,
      // The last time round it has to answer with what it knows.
      ...(turn === LIMITS.turns ? { tool_choice: { type: "none" as const } } : {}),
    };
    const most = mostOf(JSON.stringify(p));
    if (!(await setAside(day, own, most, cap))) return turn === 1 ? { ...(await answer(ctx, text, undefined, o.near)), text: "Claude has reached today's spending limit, so I answer with what I know by myself." } : null;
    let r: Anthropic.Beta.Messages.BetaMessage;
    try {
      r = await by(p, { signal });
    } catch (e) {
      // Refused before any work was done: nothing was spent. After a lost line nobody knows, so it stays counted.
      if (e instanceof Anthropic.APIError && e.status) await settle(day, own, -most);
      if (e instanceof Anthropic.AnthropicError || signal.aborted) { console.error("claude:", e instanceof Anthropic.APIError ? `${e.status ?? "no line"} ${e.constructor.name}` : "no answer in time"); return null; }
      throw e;
    }
    await settle(day, own, costOf(r.usage, r.model !== p.model) - most);
    const words = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (r.stop_reason === "end_turn") return words ? toReply(words, shown, go) : null;
    // Cut off or declined: a half answer is worse than the plain one.
    if (r.stop_reason !== "tool_use") return null;
    messages.push({ role: "assistant", content: r.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
    const calls = r.content.filter((b) => b.type === "tool_use");
    messages.push({
      role: "user",
      content: await Promise.all(calls.map(async (c) => {
        const command = (c.input as { command?: unknown } | null)?.command;
        if (c.name !== "fitwise" || typeof command !== "string" || !command.trim()) return { type: "tool_result" as const, tool_use_id: c.id, is_error: true, content: "Send one command as text." };
        try {
          const found = await answer(ctx, command.slice(0, 1500), undefined, o.near);
          const offer = offers(understand(command, day, who, undefined, o.near), found);
          if (offer) shown = found.choices ? { ...found, again: command } : found;
          go ??= found.go;
          return { type: "tool_result" as const, tool_use_id: c.id, content: toolText(found, offer) };
        } catch (e) {
          if (!(e instanceof ProcurementError)) throw e;
          return { type: "tool_result" as const, tool_use_id: c.id, is_error: true, content: e.message };
        }
      })),
    });
  }
  return null;
}

/** For the settings page: is it there, is it on, and what did it cost. */
export async function claudeState(studioId: string, email: string) {
  const [[u], s] = await Promise.all([db.select().from(assistantUse).where(and(eq(assistantUse.day, today()), eq(assistantUse.key, studioId))), getStudioSettings(studioId)]);
  return { ready: claudeReady(), on: s.useClaude, usd: (u?.micro ?? 0) / 1e6, calls: u?.calls ?? 0, capUsd: dailyMicro(limits(), isDemo(email)).own / 1e6 };
}
/** Asks for the model's name only, which costs nothing. */
export async function claudeCheck(): Promise<string | null> {
  if (!claudeReady()) return "There is no key yet";
  try {
    await claude().models.retrieve(modelName());
    return null;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return "The key was refused. Copy it again from your Anthropic account.";
    if (e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return "This key can't use the model. Check the key's workspace in your Anthropic account.";
    if (e instanceof Anthropic.RateLimitError) return "Too many requests just now. Try again in a minute.";
    if (e instanceof Anthropic.APIError) return "Claude couldn't be reached. Try again in a minute.";
    throw e;
  }
}
export async function switchClaude(actor: Actor, on: boolean) {
  if (!can(actor.role, "manage_settings")) fail("Your role can't do that");
  if (on) { const problem = await claudeCheck(); if (problem) fail(problem); }
  await db.insert(studioSettings).values({ studioId: actor.studioId, useClaude: on }).onConflictDoUpdate({ target: studioSettings.studioId, set: { useClaude: on } });
}

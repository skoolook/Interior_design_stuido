"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ask, doPlan, sayYes, undoTask, type Did } from "@/app/actions/day";
import type { Reply } from "@/lib/ask-service";
import type { Next } from "@/lib/next";
import { IdeaArt } from "@/components/idea-art";
import { useArabic, useSay } from "@/components/say";
import { cx } from "@/components/ui";
import { NO_SIGNAL, lostSignal } from "@/components/use-saving";
import { NoMic, useVoice, type VoiceState } from "@/components/use-voice";
import { aloud, chosen as pick, heard, spoken, verdict } from "@/lib/voice";

/** Said once a day on this device: whoever comes back in an hour wants to talk, not to hear it all again. */
function briefed(set?: string): string | null {
  try { if (set) localStorage.setItem("fitwise-briefed", set); return localStorage.getItem("fitwise-briefed"); } catch { return set ?? null; }
}
function ByClaude() { const t = useSay(); return <p className="mt-3 text-xs text-neutral-600">{t("Written by Claude, an AI. Check what matters before you rely on it.")}</p>; }
/** One box for everything. It says what it is going to do, and does it only after a yes. */
export function Ask({ chips, panel = false, near, hello, children }: { chips: string[]; /** The first page: the assistant greets, in the middle of it. */ hello?: { date: string; title: string; lines: string[]; ring: React.ReactNode; start?: string };  children?: React.ReactNode; /** In the window that opens on every other page. */ panel?: boolean; /** The lead on screen. */ near?: string }) {
  const t = useSay(), arabic = useArabic();
  const [text, setText] = useState("");
  const [said, setSaid] = useState<{ you: string; back: string }[]>([]);
  const [asked, setAsked] = useState("");
  const [about, setAbout] = useState<string>();
  const [reply, setReply] = useState<Reply | null>(null);
  const [did, setDid] = useState<Did | null>(null);
  const waiting = useRef(false);
  /** What was said before, so that "and why?" makes sense. */
  const past = useRef<{ you: string; back: string }[]>([]);
  const kept = (you: string, r: Reply) => { past.current = [...past.current.slice(-5), { you: you.slice(0, 1000), back: [r.text, r.say, r.detail].filter(Boolean).join("\n").slice(0, 1500) }]; return r; };
  const [pending, begin] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const yes = useRef<HTMLButtonElement>(null);

  // Enter once more says yes. It can only be focused once the wait is over.
  useEffect(() => { if (reply?.plan && !pending) yes.current?.focus(); }, [reply, pending]);

  useEffect(() => { if (!pending && waiting.current) { waiting.current = false; box.current?.form?.requestSubmit(); } }, [pending]);

  const guard = (work: () => Promise<void>) =>
    begin(async () => {
      try { await work(); } catch (e) {
        if (!lostSignal(e)) throw e;
        setDid({ error: t(NO_SIGNAL) });
      }
    });
  /** What was said stays readable above, short. */
  const remember = () => {
    const back = did?.ok ?? did?.error ?? reply?.say;
    if (panel && back) setSaid((x) => [...x.slice(-7), { you: asked, back }]);
  };
  const send = (words: string, chosen?: string, shown = words) => {
    if (!words.trim()) return;
    // "Tell me more" goes on where the last answer stopped.
    if (!chosen && reply?.next?.[0] && verdict(words) === "more") return send(reply.next[0].ask);
    // Typed faster than the answer came: it goes as soon as the last one is done.
    if (pending) { waiting.current = true; return; }
    remember();
    setDid(null);
    setAsked(shown);
    guard(async () => {
      const r = kept(words, await ask(words, chosen, about ?? near, past.current));
      setReply(r);
      if (r.near) setAbout(r.near);
      if (panel) setText((x) => (x === words ? "" : x));
    });
  };
  const carryOut = () => guard(async () => {
    const r = await doPlan(reply!.plan!);
    setDid(r);
    if (r.ok) { setReply(null); setText((x) => (x === asked ? "" : x)); box.current?.focus(); }
  });
  /** The others stay, so a list can be worked through one yes at a time. */
  const accept = (key: string) => guard(async () => {
    const r = await sayYes(key);
    setDid(r);
    if (r.ok) setReply((x) => { const left = x?.ideas?.filter((i) => i.key !== key) ?? []; return x && left.length ? { ...x, say: left.length === 1 ? t("One more is ready") : t("{n} more are ready", { n: left.length }), ideas: left } : null; });
  });
  const undo = () => guard(async () => {
    const u = did!.undo!;
    const r: Did = u.task ? await undoTask(u.task) : await doPlan(u.plan!);
    setDid(r.error ? { error: r.error } : { ok: t("Taken back.") });
  });
  const heardWell = useVoice();
  // It listens in English only, so in Arabic one types and it reads the day aloud.
  const voice = { ...heardWell, able: heardWell.able && !arabic };
  const router = useRouter();
  // Closing the window closes the microphone.
  const { stop } = heardWell;
  useEffect(() => {
    const sheet = box.current?.closest("[popover]");
    const shut = (e: Event) => { if ((e as ToggleEvent).newState === "closed") stop(); };
    sheet?.addEventListener("toggle", shut);
    return () => sheet?.removeEventListener("toggle", shut);
  }, [stop]);
  /** Talks until someone says stop or stays silent. Every step also shows on screen, where it can be tapped instead. */
  const converse = async (greet?: string) => {
    voice.start();
    setReply(null); setDid(null); setText("");
    /** Things worth hearing that nobody asked about yet. */
    let ahead: Next[] = [];
    let now: Reply | null = null, told: Reply | null = null, talkingAbout = about ?? near, before = "", quiet = 0;
    const show = (r: Reply | null) => { now = r; setReply(r); };
    const tell = async (x: Did) => { setDid(x); await voice.say(x.ok ?? x.error ?? ""); };
    try {
      // The first talk of a day starts with what it noticed. Tapping it, or "stop", cuts that short.
      const day = new Date().toDateString();
      if (greet || briefed() !== day) {
        voice.think();
        const b = await ask("Brief me", undefined, undefined, []);
        briefed(day);
        if (!voice.on()) return;
        kept("Brief me", b); setAsked("Brief me"); show(b);
        ahead = b.next?.slice(1) ?? [];
        await voice.say(`${greet ?? "Before you start."} ${aloud(b)}${b.next?.length ? "" : " What shall we do first?"}`);
      }
      while (voice.on()) {
        const raw = await voice.listen();
        if (!voice.on()) break;
        if (!raw) {
          if (++quiet > 1) break;
          // Silence: it brings up the next thing by itself, once.
          const n = ahead.shift();
          if (n) { show({ say: n.say, next: [n] }); await voice.say(`Something else. ${n.say}`); }
          continue;
        }
        quiet = 0;
        voice.think();
        const v = verdict(raw);
        const r = now as Reply | null;
        if (v === "stop") break;
        if (v === "no" || (v === "next" && !r?.ideas?.length)) {
          const n = ahead.shift();
          show(n ? { say: n.say, next: [n] } : null); setDid(null);
          await voice.say(n ? `Fine. ${n.say}` : "Fine. What else?");
          continue;
        }
        if (v === "more" && r && (r.rows?.length || r.detail || r.ideas?.length) && told !== r) { told = r; await voice.say(aloud(r, true)); continue; }
        const idea = r?.ideas?.[0];
        if (r && idea && (v === "yes" || v === "next")) {
          // Money and approvals are never settled by something that may have been misheard.
          if (v === "yes" && idea.must) { await voice.say("I need your finger for that one. Press the button, or say next."); continue; }
          if (v === "yes") { const x = await sayYes(idea.key); setDid(x); if (x.error) { await voice.say(x.error); continue; } } else setDid(null);
          const left = r.ideas!.slice(1);
          const next: Reply | null = left.length ? { ...r, detail: undefined, say: left.length === 1 ? "One more is ready" : `${left.length} more are ready`, ideas: left } : null;
          show(next);
          await voice.say(`${v === "yes" ? "Done. " : ""}${next ? aloud(next) : "That was the last one."}`);
          continue;
        }
        if (r?.plan && v === "yes") { const x = await doPlan(r.plan); show(null); await tell(x); continue; }
        const on = !r?.choices && !r?.plan && (v === "yes" || v === "more") ? r?.next?.[0] : undefined;
        if (r?.go && v === "yes" && !on) { voice.stop(); router.push(r.go.href); break; }
        if (v && !on) { await voice.say("There is nothing to answer yet. Tell me what you need."); continue; }
        const one = r?.choices && pick(raw, r.choices);
        const words = on ? on.ask : one ? r.again ?? before : heard(raw);
        if (!words) continue;
        before = words;
        setDid(null); setAsked(words);
        const a = kept(words, await ask(words, one ? one.leadId : undefined, talkingAbout, past.current));
        if (!voice.on()) break;
        show(a);
        if (a.next) ahead = [...a.next.slice(1), ...ahead].filter((x, n, all) => x.ask !== words && x.ask !== a.next![0].ask && all.findIndex((y) => y.ask === x.ask) === n).slice(0, 5);
        if (a.near) { talkingAbout = a.near; setAbout(a.near); }
        await voice.say(aloud(a));
      }
    } catch (e) {
      if (e instanceof NoMic) setDid({ error: e.message }); else if (lostSignal(e)) setDid({ error: NO_SIGNAL }); else { voice.stop(); throw e; }
    }
    voice.stop();
  };
  const small = "press rounded-full px-5 py-2.5 text-sm font-medium";

  /** The first tap of a visit: a greeting and the day, then it listens. */
  const meet = () => {
    if (voice.state === "speaking" && voice.able) return voice.interrupt();
    if (voice.state !== "off") return voice.stop();
    const greet = arabic ? `${hello!.title}. ${hello!.lines.join(" ")}`.replace(/[\u200f\u2066-\u2069]/g, "") : `${hello!.title}. ${spoken(hello!.lines.join(" "))}`;
    if (voice.able) { void converse(`${hello!.title}.`); return; }
    if (!("speechSynthesis" in window)) { box.current?.focus(); return; }
    voice.start();
    void voice.say(greet, arabic ? "ar" : undefined).then(voice.stop);
  };

  const talk = (
    <div aria-live="polite">
        {said.length > 0 && <ul className="mb-4 space-y-3">{said.map((x, n) => <li key={n} className="space-y-1.5"><You>{x.you}</You><p className="text-neutral-700">{x.back}</p></li>)}</ul>}
        {panel && asked && (reply || did || pending) && <You>{asked}</You>}
        {did && (
          <div className="deal mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-3xl bg-neutral-900 px-6 py-4 text-white">
            <p className="min-w-0 flex-1 font-medium">{did.ok ?? did.error}</p>
            {did.undo && <button type="button" disabled={pending} onClick={undo} className="rounded-full border border-neutral-500 px-4 py-1.5 text-sm font-medium">{t("Undo")}</button>}
          </div>
        )}
        {reply && (
          <div className="deal mt-3 rounded-3xl border border-black/5 bg-white p-6 shadow-card">
            {reply.text && <div className="mb-5 border-b border-neutral-100 pb-5"><p className="whitespace-pre-line text-pretty">{reply.text}</p>{reply.by && <ByClaude />}</div>}
            <p className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em]"><bdi>{reply.say}</bdi></p>
            {reply.detail && <p className="mt-1.5 whitespace-pre-line text-pretty text-neutral-600"><bdi>{reply.detail}</bdi></p>}
            {reply.choices && <div className="mt-4 flex flex-wrap gap-2">{reply.choices.map((c) => <button key={c.leadId} type="button" onClick={() => send(reply.again ?? asked, c.leadId)} className={cx(small, "border border-neutral-300 hover:bg-neutral-50")}>{c.name}</button>)}</div>}
            {reply.rows && reply.rows.length > 0 && (
              <ul className="-mx-2 mt-4">
                {reply.rows.map((r, n) => (
                  <li key={n}>
                    <Link href={r.href} className="block rounded-2xl px-2 py-2.5 hover:bg-neutral-50">
                      <span className="flex flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-baseline sm:justify-between"><span className="min-w-0 text-pretty font-medium"><bdi>{r.title}</bdi></span><span className={cx("text-sm tabular-nums sm:max-w-[60%] sm:shrink-0 sm:text-end", r.hot ? "font-medium text-red-700" : "text-neutral-600")}><bdi>{r.detail}</bdi></span></span>
                      {r.part != null && <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-neutral-200"><span className="grow-x block h-full rounded-full bg-neutral-900" style={{ width: `${Math.min(100, r.part)}%` }} /></span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {reply.ideas && (
              <ul className="mt-4 divide-y divide-neutral-100">
                {reply.ideas.map((i) => (
                  <li key={i.key} className="flex gap-4 py-4 first:pt-1 last:pb-0">
                    <IdeaArt id={i.key} className="h-16 w-16 shrink-0 rounded-2xl" />
                    <div className="min-w-0 flex-1">
                    <Link href={i.href} className="font-medium underline-offset-4 hover:underline">{i.say}</Link>
                    <p className="mt-0.5 text-sm text-neutral-600">{i.why}</p>
                    <button type="button" disabled={pending} onClick={() => accept(i.key)} aria-label={`${i.yes}: ${i.say}`} className={cx(small, "mt-3 bg-neutral-900 text-white hover:bg-neutral-700")}>{i.yes}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {(reply.plan || reply.go) && (
              <div className="mt-5 flex flex-wrap gap-2">
                {reply.plan && <button ref={yes} type="button" disabled={pending} onClick={carryOut} className={cx(small, "bg-neutral-900 text-white hover:bg-neutral-700")}>{reply.yes}</button>}
                {reply.go && <Link href={reply.go.href} className={cx(small, "bg-neutral-900 text-white hover:bg-neutral-700")}>{reply.go.label}</Link>}
                {reply.plan && <button type="button" onClick={() => { setReply(null); box.current?.focus(); }} className={cx(small, "text-neutral-700 hover:bg-neutral-100")}>{t("No")}</button>}
              </div>
            )}
            {reply.next && !reply.choices && <ul aria-label={t("What next?")} className="mt-5 flex flex-wrap gap-2 border-t border-neutral-100 pt-4">{reply.next.slice(0, 3).map((n) => <li key={n.ask}><button type="button" disabled={pending} onClick={() => send(n.ask, undefined, arabic ? n.say : n.ask)} className="press rounded-full border border-neutral-300 px-4 py-2 text-start text-sm hover:bg-neutral-50"><bdi>{arabic ? n.say : n.ask}</bdi></button></li>)}</ul>}
            {reply.by && !reply.text && <ByClaude />}
          </div>
        )}
        {pending && !reply && !did && <p role="status" className="mt-4 flex items-center justify-center gap-3 text-neutral-700"><span aria-hidden data-state="thinking" className="orb h-6 w-6 rounded-full"><span /><span /><span /></span>{t("Thinking")}</p>}
      </div>
  );
  const hints = voice.state === "off" && !reply && !did && !text && !pending && (
        <ul aria-label={t("Try one of these")} className={cx("mt-4 flex gap-2", hello ? "-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" : "flex-wrap justify-center")}>
          {(hello ? chips.filter((c) => c !== "Brief me").slice(0, 4) : chips).map((c) => <li key={c} className="shrink-0"><button type="button" onClick={() => { setText(t(c)); send(t(c)); }} className="press rounded-full border border-black/10 bg-white/70 px-4 py-2 text-sm text-neutral-800 hover:bg-white">{t(c)}</button></li>)}
        </ul>
      );

  return (
    <section aria-label={t("Ask Fitwise")} className={panel ? "flex min-h-0 flex-1 flex-col" : "stage relative mb-8 flex flex-col items-center overflow-hidden rounded-[2.5rem] text-center shadow-card"}>
      {panel && <div className="min-h-0 flex-1 overflow-y-auto p-4">{voice.state !== "off" && <Orb state={voice.state} words={voice.words} onTap={voice.interrupt} onStop={voice.stop} />}{talk}{hints}</div>}
      {hello && (
        <div className={cx("flex w-full max-w-5xl flex-col items-center px-5 pt-6 sm:pt-10", voice.state === "off" && "sm:flex-row sm:gap-9 sm:px-10 sm:text-start")}>
          <div className="relative h-28 w-28 shrink-0 sm:h-44 sm:w-44">
            {hello.ring}
            <div className="absolute inset-[13%]"><button type="button" data-state={voice.state} aria-label={voice.state === "off" ? (arabic ? t("Hear my day") : "Talk to me") : arabic ? t("Stop") : voice.state === "speaking" ? "Interrupt" : DOES[voice.state]} onClick={meet} className="orb press h-full w-full rounded-full"><span aria-hidden /><span aria-hidden /><span aria-hidden /></button></div>
          </div>
          {voice.state === "off" ? (
            <div className="relative z-[1] min-w-0">
              <p className="mt-3 text-sm font-medium text-neutral-700 sm:mt-0">{hello.date}</p>
              <h1 className="mt-1 text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.045em] sm:text-6xl">{hello.title}</h1>
              <p className="mt-3 max-w-xl text-pretty text-lg leading-snug text-neutral-800 sm:text-xl">{hello.lines[0]}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5 sm:justify-start">
                <button type="button" onClick={meet} className={cx(small, "bg-neutral-900 text-white hover:bg-neutral-700")}>{voice.able ? "Talk to me" : t("Hear my day")}</button>
                {hello.start && <Link href="/focus" className={cx(small, "border border-black/15 bg-white/70 hover:bg-white")}>{hello.start}</Link>}
              </div>
            </div>
          ) : (
            <div className="mt-5 flex min-h-40 max-w-xl flex-col items-center">
              <h1 className="sr-only">{hello.title}</h1>
              <p role="status" className="text-2xl font-semibold tracking-tight">{arabic ? t("Your day") : DOES[voice.state]}</p>
              <p className="mt-2 line-clamp-3 text-pretty text-lg text-neutral-800">{voice.words || (voice.state === "listening" ? "Try “How is my day?”" : "")}</p>
              <button type="button" onClick={voice.stop} className={cx(small, "mt-4 bg-neutral-900 text-white hover:bg-neutral-700")}>{t("Stop")}</button>
              {voice.able && <p className="mt-3 text-pretty text-xs text-neutral-700">Say “stop” or “hang up” at any time. Your browser turns speech into text, and may use its maker&apos;s service for that. Fitwise gets only the words.</p>}
            </div>
          )}
        </div>
      )}
      <div className={panel ? "contents" : "relative z-[1] w-full max-w-5xl px-4 pb-4 pt-6 text-start sm:px-10 sm:pb-6"}>
      <form
        onSubmit={(e) => { e.preventDefault(); send(text); }}
        className={cx("rounded-[1.75rem] border bg-white p-2 transition-shadow focus-within:ring-2 focus-within:ring-neutral-900", panel ? "m-3 mt-0 border-neutral-300" : "border-black/5 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.35)]")}
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={box} value={text} rows={1} maxLength={4000} aria-label={t("What do you need?")} placeholder={t("What do you need?")}
            onChange={(e) => { setText(e.target.value); if (!panel) { setReply(null); setDid(null); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }}
            className="field-sizing-content max-h-48 min-h-12 min-w-0 flex-1 resize-none bg-transparent px-3 py-3 text-base text-neutral-900 outline-none sm:px-4 sm:text-lg placeholder:text-neutral-500"
          />
          {voice.able && !text.trim() && (
            <button type="button" aria-label="Talk to Fitwise" aria-pressed={voice.state !== "off"} disabled={pending} onClick={() => (voice.state === "off" ? void converse() : voice.stop())} className="press grid h-12 w-12 shrink-0 place-items-center rounded-full bg-neutral-100 text-neutral-900 hover:bg-neutral-200">
              <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0013 0M12 18v3" /></svg>
            </button>
          )}
          <button aria-label={t("Ask")} disabled={pending || !text.trim()} className={cx("press grid h-12 w-12 shrink-0 place-items-center rounded-full", text.trim() ? "bg-neutral-900 text-white" : "bg-neutral-200 text-neutral-600")}>
            <svg viewBox="0 0 24 24" aria-hidden className={cx("h-5 w-5", pending && "animate-pulse")} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5.500 11.500L12 5l6.500 6.500" /></svg>
          </button>
        </div>
      </form>

      {!panel && !hello && voice.state !== "off" && <Orb state={voice.state} words={voice.words} onTap={voice.interrupt} onStop={voice.stop} />}
      {!panel && talk}
      {!panel && hints}
      </div>
      {children}
    </section>
  );
}

const DOES: Record<Exclude<VoiceState, "off">, string> = { listening: "I'm listening", thinking: "One moment", speaking: "Tap to interrupt" };
function Orb({ state, words, onTap, onStop }: { state: Exclude<VoiceState, "off">; words: string; onTap: () => void; onStop: () => void }) {
  return (
    <div className="deal mb-3 mt-3 rounded-3xl bg-[var(--brand-deep)] p-4 text-[#fff]">
      <div className="flex items-center gap-4">
        <button type="button" onClick={onTap} aria-label={state === "speaking" ? "Interrupt" : DOES[state]} data-state={state} className="orb press h-16 w-16 shrink-0 rounded-full"><span aria-hidden /><span aria-hidden /><span aria-hidden /></button>
        <div className="min-w-0 flex-1">
          <p role="status" className="font-medium">{DOES[state]}</p>
          <p className="line-clamp-2 text-sm text-[#c7c7cc]">{state === "listening" ? words || "Try “What needs my yes?”" : words}</p>
        </div>
        <button type="button" onClick={onStop} className="press shrink-0 rounded-full border border-[#8e8e93] px-4 py-2 text-sm font-medium">Stop</button>
      </div>
      <p className="mt-3 text-pretty text-xs text-[#c7c7cc]">Your browser turns speech into text, and may use its maker&apos;s service for that. Fitwise gets only the words.</p>
    </div>
  );
}

const You = ({ children }: { children: React.ReactNode }) => <p className="ms-auto w-fit max-w-[85%] whitespace-pre-line rounded-3xl bg-neutral-200 px-4 py-2">{children}</p>;

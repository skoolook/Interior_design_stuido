"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { pauseAfter, verdict } from "@/lib/voice";

/** The browser's own ears and voice. Nothing is recorded or kept here. */
type Result = { isFinal: boolean; 0: { transcript: string } };
type Ear = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; abort(): void; stop(): void; onresult: ((e: { results: ArrayLike<Result> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
type Win = Window & { SpeechRecognition?: new () => Ear; webkitSpeechRecognition?: new () => Ear };
const earOf = () => (window as Win).SpeechRecognition ?? (window as Win).webkitSpeechRecognition;

export type VoiceState = "off" | "listening" | "thinking" | "speaking";
export class NoMic extends Error {}
const never = () => () => {};

export function useVoice() {
  const able = useSyncExternalStore(never, () => !!earOf(), () => false);
  const [state, setState] = useState<VoiceState>("off");
  const [words, setWords] = useState("");
  const ear = useRef<Ear | null>(null);
  const hush = useRef<(() => void) | null>(null);
  const alive = useRef(false);

  const stop = useCallback(() => {
    alive.current = false;
    ear.current?.abort();
    hush.current?.();
    setState("off");
    setWords("");
  }, []);
  // Leaving the page, or putting the phone away, switches the microphone off.
  useEffect(() => {
    const away = () => document.hidden && stop();
    document.addEventListener("visibilitychange", away);
    return () => { document.removeEventListener("visibilitychange", away); alive.current = false; ear.current?.abort(); hush.current?.(); };
  }, [stop]);

  /** One sentence, or null when nothing was said. */
  const listen = useCallback(() => new Promise<string | null>((done, fail) => {
    const Ear = earOf();
    if (!Ear || !alive.current) return done(null);
    const e = new Ear();
    ear.current = e;
    e.lang = navigator.language.startsWith("en") ? navigator.language : "en-GB";
    e.interimResults = true; e.continuous = false; e.maxAlternatives = 1;
    let text = "", problem = "", still: ReturnType<typeof setTimeout> | undefined;
    e.onresult = (x) => {
      const said = Array.from(x.results).map((r) => r[0].transcript).join(" ").trim();
      // Browsers wait long before they decide that someone has finished. A sentence that stops changing is finished.
      if (said !== text) { clearTimeout(still); if (said) still = setTimeout(() => e.stop(), pauseAfter(said)); }
      text = said;
      setWords(text);
    };
    e.onerror = (x) => { problem = x.error; };
    e.onend = () => {
      clearTimeout(still);
      ear.current = null;
      if (problem === "not-allowed" || problem === "service-not-allowed" || problem === "audio-capture") fail(new NoMic("Allow the microphone for this site in your browser, then try again."));
      else if (problem === "network") fail(new NoMic("Your browser couldn't turn speech into text just now. Type it instead."));
      else done(text || null);
    };
    setWords("");
    setState("listening");
    try { e.start(); } catch { done(null); }
  }), []);

  const say = useCallback((text: string, tongue?: "ar") => new Promise<void>((done) => {
    const voice = window.speechSynthesis;
    if (!voice || !alive.current || !text) return done();
    setState("speaking");
    setWords(text);
    voice.cancel();
    // Some browsers go silent in the middle of a long text, so it is handed over sentence by sentence.
    const bits = (text.match(/[^.!?؟]+[.!?؟]+(?=\s|$)\s*|.+$/g) ?? [text]).reduce<string[]>((a, x) => { if (a.length && a[a.length - 1].length + x.length < 160) a[a.length - 1] += x; else a.push(x); return a; }, []);
    const all = bits.map((x) => { const u = new SpeechSynthesisUtterance(x.trim()); u.lang = tongue === "ar" ? "ar-SA" : "en-GB"; u.rate = tongue ? 1 : 1.04; return u; }), u = all[all.length - 1];
    const theirs = tongue && voice.getVoices().find((v) => v.lang.toLowerCase().startsWith(tongue));
    if (theirs) for (const x of all) x.voice = theirs;
    // Some phones never say that they have finished.
    const late = setTimeout(() => finish(), 3000 + text.length * 95);
    // On a computer, "stop" is heard while it still talks. On a phone the microphone would cut the voice off, so there it is a tap.
    let guard: Ear | null = null, over = false;
    const go = () => { if (!over) { over = true; done(); } };
    const Ear = earOf();
    if (Ear && !tongue && !/iPhone|iPad|Android/i.test(navigator.userAgent) && !/stop|hang up|quiet|enough|bye/i.test(text)) {
      try {
        guard = new Ear();
        guard.lang = "en-GB"; guard.interimResults = true; guard.continuous = true; guard.maxAlternatives = 1;
        guard.onresult = (x) => { if (Array.from(x.results).some((r) => verdict(r[0].transcript) === "stop")) { finish(); stop(); } };
        guard.onerror = () => {};
        guard.start();
      } catch { guard = null; }
    }
    const finish = () => {
      clearTimeout(late); hush.current = null; voice.cancel();
      if (!guard) return go();
      // The next sentence can only be heard once this microphone is let go.
      guard.onend = go; setTimeout(go, 400); guard.abort(); guard = null;
    };
    hush.current = finish;
    u.onend = finish;
    for (const x of all) { x.onerror = finish; voice.speak(x); }
  }), [stop]);

  /** Called from the tap itself: phones only let a page speak after one. */
  const start = useCallback(() => {
    alive.current = true;
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    setState("listening");
  }, []);
  const think = useCallback(() => { if (alive.current) setState("thinking"); }, []);
  /** Stops the talking and starts to listen. */
  const interrupt = useCallback(() => hush.current?.(), []);
  const on = useCallback(() => alive.current, []);
  return { able, state, words, start, stop, listen, say, think, interrupt, on };
}

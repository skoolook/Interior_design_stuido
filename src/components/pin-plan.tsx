"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { FormState } from "@/app/actions/auth";
import type { PinPlan as PlanInfo } from "@/lib/question-service";
import { toPin } from "@/lib/questions";
import { ActionForm, type SubmitButton } from "./action-form";
import { Plan, paper } from "./room/plan";
import { useSay } from "./say";
import { Field, Input, cx } from "./ui";

export type PinOn = { no: number; title: string; plan: string; x: number; y: number; done: boolean; /** Fixed, and waiting for someone to look. */ check: boolean; late?: boolean };

/** Where the floor lies in the picture of a plan, as parts of its width and height. */
function floorOf(p: PlanInfo) {
  if (!p.data) return { x: 0, y: 0, w: 1, h: 1 };
  const { w, d } = p.data.room;
  const { edge, below } = paper(p.data);
  const [all, tall] = [w + edge * 2, d + edge + below];
  return { x: edge / all, y: edge / tall, w: w / all, h: d / tall };
}
/** The room a point lies in. Rooms inside a room come last, so the smallest wins. */
function roomAt(p: PlanInfo, x: number, y: number) {
  const d = p.data;
  if (!d) return "";
  const [mx, mz] = [(x / 10_000) * d.room.w, (y / 10_000) * d.room.d];
  const hit = (d.zones ?? []).filter((z) => mx >= z.x && mx <= z.x + z.w && mz >= z.z && mz <= z.z + z.d).sort((a, b) => a.w * a.d - b.w * b.d)[0];
  return hit?.name ?? p.name;
}

/** The floor plan with what is to be fixed, and the form to add to it: a tap says where. Without a plan it is only the form. */
export function PinPlan({ plans, pins, action, hidden, buttons, children, summary, open, adds = true, keepAs }: {
  plans: PlanInfo[]; pins: PinOn[]; action: (s: FormState, fd: FormData) => Promise<FormState>; hidden: Record<string, string>; buttons: SubmitButton[]; children: ReactNode; summary: string; open?: boolean; /** This person may add to it. */ adds?: boolean; keepAs?: ComponentProps<typeof ActionForm>["keepAs"];
}) {
  const say = useSay();
  const [at, setAt] = useState(0);
  const [tap, setTap] = useState<{ plan: string; x: number; y: number; after: number } | null>(null);
  const [shown, setShown] = useState(!!open);
  const place = useRef<HTMLInputElement>(null);
  const plan = plans[Math.min(at, plans.length - 1)];
  // Once it is saved there is one more pin, and the next one starts without a place.
  const mark = tap && tap.after === pins.length ? tap : null;
  const floor = plan && floorOf(plan);
  const spot = (x: number, y: number) => ({ left: `${(floor!.x + (x / 10_000) * floor!.w) * 100}%`, top: `${(floor!.y + (y / 10_000) * floor!.h) * 100}%` });
  const here = plan ? pins.filter((p) => p.plan === plan.id) : [];
  const dot = "absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-[#fff] text-xs font-semibold tabular-nums shadow-md";
  return (
    <>
      {plan && (
        <div className="p-5">
          {plans.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={say("Which plan")}>
              {plans.map((p, n) => <button key={p.id} type="button" aria-pressed={p === plan} onClick={() => { setAt(n); setTap(null); }} className={cx("press rounded-full border px-4 py-1.5 text-sm font-medium", p === plan ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>{p.name}</button>)}
            </div>
          )}
          <div
            dir="ltr" className={cx("relative mx-auto max-w-3xl", adds && "cursor-crosshair")}
            onClick={(e) => {
              if (!adds || (e.target as HTMLElement).closest("a")) return;
              const box = e.currentTarget.getBoundingClientRect();
              const f = floorOf(plan);
              const { x, y } = toPin({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }, f);
              setTap({ plan: `${plan.kind}:${plan.id}:${x}:${y}`, x, y, after: pins.length });
              setShown(true);
              const name = roomAt(plan, x, y);
              if (place.current && name) place.current.value = name;
            }}
          >
            {plan.data ? <Plan data={plan.data} mats={plan.mats ?? {}} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={plan.src} alt={plan.name} className="w-full rounded-2xl border border-neutral-200" />}
            {here.map((p) => (
              <a key={p.no} href={`#snag-${p.no}`} style={spot(p.x, p.y)} title={p.title} aria-label={`${p.no}. ${p.title}`}
                className={cx(dot, "press h-6 w-6 sm:h-8 sm:w-8", p.done ? "bg-[#4b5563] text-[#fff]" : p.check ? "bg-[#fde68a] text-[#451a03]" : p.late ? "bg-[#b91c1c] text-[#fff]" : "bg-[#1f1b18] text-[#fff]")}>{p.no}</a>
            ))}
            {mark && <span aria-hidden style={spot(mark.x, mark.y)} className={cx(dot, "h-7 w-7 animate-pulse sm:h-9 sm:w-9 bg-[#ab4727] text-base text-[#fff]")}>+</span>}
          </div>
          <p className="mt-3 text-sm text-neutral-600">{[adds && say("Tap the plan where something is wrong."), here.length > 0 && (here.some((p) => p.late) ? say("Dark is to fix, yellow is fixed and to be checked, red is late, grey is done.") : say("Dark is to fix, yellow is fixed and to be checked, grey is done."))].filter(Boolean).join(" ")}</p>
        </div>
      )}
      {adds && (
        <details className="border-t border-neutral-200 p-5" open={shown} onToggle={(e) => setShown(e.currentTarget.open)} onReset={() => setTap(null)}>
          <summary className="text-sm font-semibold">{summary}</summary>
          <ActionForm action={action} hidden={{ ...hidden, pin: mark?.plan ?? "" }} keepAs={keepAs} className="mt-4" buttons={buttons} resetOnOk>
            <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
              <Field label={say("Where is it?")} hint={mark ? say("Marked on the plan") : undefined}><Input ref={place} name="place" required maxLength={120} placeholder={say("Master bathroom")} /></Field>
              <Field label={say("What is wrong?")}><Input name="title" required maxLength={300} placeholder={say("Chipped tile behind the door")} /></Field>
            </div>
            {children}
          </ActionForm>
        </details>
      )}
    </>
  );
}

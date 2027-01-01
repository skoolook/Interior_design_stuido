"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type DragEvent, type ReactNode } from "react";
import { changeStage } from "@/app/actions/leads";
import { useSay } from "@/components/say";
import { NO_SIGNAL, lostSignal } from "@/components/use-saving";

type Move = { id: string; name: string; from: string; to: string };

/** Lets cards be dragged to another step. The cards stay links, and the lead's own page does the same without a mouse. */
export function Board({ children, labels }: { children: ReactNode; labels: Record<string, string> }) {
  const say = useSay();
  const router = useRouter();
  const held = useRef<Move | null>(null);
  const [last, setLast] = useState<{ move: Move; error?: string } | null>(null);
  const [pending, begin] = useTransition();
  const column = (e: DragEvent) => (e.target as Element).closest<HTMLElement>("[data-stage]");
  const light = (el: HTMLElement | null) => document.querySelectorAll<HTMLElement>("[data-stage]").forEach((c) => c.toggleAttribute("data-over", c === el));

  function move(m: Move) {
    // Winning needs a price and losing a reason. The lead's page asks for them.
    if (m.to === "won" || m.to === "lost") return router.push(`/leads/${m.id}`);
    begin(async () => {
      const fd = new FormData();
      fd.set("leadId", m.id);
      fd.set("stage", m.to);
      let r: Awaited<ReturnType<typeof changeStage>>;
      try { r = await changeStage(undefined, fd); } catch (e) {
        if (!lostSignal(e)) throw e;
        r = { error: NO_SIGNAL };
      }
      setLast({ move: m, error: r?.error });
    });
  }
  return (
    <>
      <div
        className="flex gap-3 overflow-x-auto px-4 pb-4 md:px-10" tabIndex={0} role="region" aria-label={say("Pipeline board")} aria-busy={pending}
        onDragStart={(e) => { const card = (e.target as Element).closest<HTMLElement>("[data-lead]"); if (!card) return; held.current = { id: card.dataset.lead!, name: card.dataset.name!, from: column(e)!.dataset.stage!, to: "" }; e.dataTransfer.effectAllowed = "move"; }}
        onDragOver={(e) => { const c = column(e); if (!held.current || !c) return; e.preventDefault(); light(c); }}
        onDragEnd={() => { held.current = null; light(null); }}
        onDrop={(e) => { const c = column(e); const m = held.current; held.current = null; light(null); if (!m || !c) return; e.preventDefault(); if (c.dataset.stage !== m.from) move({ ...m, to: c.dataset.stage! }); }}
      >
        {children}
      </div>
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-28 z-20 flex justify-center px-4 md:bottom-8">
        {(pending || last) && (
          <p className="rise pointer-events-auto flex items-center gap-4 rounded-full bg-neutral-900 py-3 ps-6 pe-4 text-sm font-medium text-white shadow-2xl">
            {pending ? say("Moving…") : last!.error ? say(last!.error) : say("{who} is now in {stage}", { who: last!.move.name, stage: labels[last!.move.to] })}
            {!pending && !last!.error && last!.move.from !== "won" && last!.move.from !== "lost" && <button type="button" className="rounded-full border border-neutral-500 px-3 py-1" onClick={() => move({ ...last!.move, from: last!.move.to, to: last!.move.from })}>{say("Undo")}</button>}
            {!pending && <button type="button" className="rounded-full px-2 py-1" onClick={() => setLast(null)}>{say("Close")}</button>}
          </p>
        )}
      </div>
    </>
  );
}

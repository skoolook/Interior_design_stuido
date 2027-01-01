"use client";

import { startTransition, useCallback, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/app/actions/auth";
import { Alert, Button, cx } from "@/components/ui";
import { KEPT_EVENT, dropSame, keep, type KeptKind } from "@/lib/kept";
import { useMe } from "./me";
import { useSay } from "./say";
import { useSaving } from "./use-saving";

/**
 * React clears a form's fields after its action runs, even when the action
 * returns an error. Submitting through this handler keeps what was typed. Set it
 * as onSubmit next to `action`, which still works before JavaScript loads.
 */
export function keepValues(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => action(fd));
  };
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
export type SubmitButton = { label: string; intent?: string; variant?: Variant; confirm?: string };

/** A form bound to a server action, with its messages and submit buttons. */
export function ActionForm({
  action,
  id,
  hidden = {},
  buttons,
  children,
  className,
  resetOnOk = false,
  keepAs,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  id?: string;
  hidden?: Record<string, string>;
  buttons: SubmitButton[];
  children?: ReactNode;
  className?: string;
  /** Clears the fields after a successful save, for forms that add records. */
  resetOnOk?: boolean;
  /** Without a signal, keep it on the phone and send it later. Only inside KeptForms. */
  keepAs?: { kind: KeptKind; label: string; same?: string; /** Names for its fields, to show what was written if it can't be saved. */ says?: Record<string, string> };
}) {
  const me = useMe();
  const say = useSay();
  const last = useRef<{ print: string; id: string } | null>(null);
  const { kind, label, same } = keepAs ?? {};
  const says = useRef(keepAs?.says);
  useEffect(() => { says.current = keepAs?.says; });
  const aside = useCallback(async (fd: FormData) => {
    if (!kind || !label || !me) return false;
    const id = String(fd.get("sendId"));
    await keep({ id, kind, label, same: same ?? id, userId: me, at: Date.now(), fields: [...fd.entries()], text: Object.entries(says.current ?? {}).filter(([n]) => fd.get(n)).map(([n, l]) => `${l}: ${fd.get(n)}`).join("\n") || undefined });
    dispatchEvent(new Event(KEPT_EVENT));
    return true;
  }, [kind, label, same, me]);
  const send = useCallback(async (s: FormState, fd: FormData) => {
    // The same form pressed again has the same number, so what already arrived isn't saved twice.
    const print = JSON.stringify([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : [v.name, v.size, v.lastModified]]));
    if (last.current?.print !== print) last.current = { print, id: crypto.randomUUID() };
    fd.set("sendId", last.current.id);
    const said = await action(s, fd);
    last.current = null;
    if (!said?.error && me && kind && same) await dropSame(me, kind, same).catch(() => {});
    return said;
  }, [action, me, kind, same]);
  const [state, dispatch, pending, formAction] = useSaving(kind ? send : action, aside);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state?.ok) ref.current?.reset();
  }, [state, resetOnOk]);
  return (
    <form id={id} ref={ref} action={formAction} onSubmit={keepValues(dispatch)} className={cx("space-y-4", className)}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      {state?.error && <Alert kind="error">{say(state.error)}</Alert>}
      {state?.ok && !pending && <Alert kind="ok">{say(state.ok)}</Alert>}
      <div className="flex flex-wrap gap-2">
        {buttons.map((b, i) => (
          <Button
            key={b.label}
            type="submit"
            name={b.intent ? "intent" : undefined}
            value={b.intent}
            variant={b.variant ?? (i === 0 ? "primary" : "secondary")}
            disabled={pending}
            onClick={(e) => {
              if (b.confirm && !window.confirm(say(b.confirm))) e.preventDefault();
            }}
          >
            {pending && buttons.length === 1 ? say("Saving…") : say(b.label)}
          </Button>
        ))}
      </div>
    </form>
  );
}

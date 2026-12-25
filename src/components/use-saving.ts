"use client";

import { startTransition, useActionState, useCallback, useState, useTransition } from "react";

export const NO_SIGNAL = "No connection. What you typed is still here. Check your signal and press again.";
export const KEPT = "No signal. It is kept on this phone and will be sent by itself.";
/** The request never got an answer. Anything else is a real error, or a redirect, and goes on as it is. */
export const lostSignal = (e: unknown) => !navigator.onLine || (e instanceof TypeError && /fetch|load failed|network/i.test(e.message));

/**
 * useActionState for forms used on a building site. When the signal drops, the
 * form stays as it is and says so, where React would replace the page with an error.
 * The last value goes into the form's `action`, which works before JavaScript loads.
 */
export function useSaving<S extends { error?: string }>(action: (state: S | undefined, fd: FormData) => Promise<S | undefined>, /** Puts the form aside until there is a signal. True when it could. */ aside?: (fd: FormData) => Promise<boolean>) {
  const [first, formAction, busy] = useActionState<S | undefined, FormData>(action as never, undefined);
  const [later, setLater] = useState<{ state: S | undefined } | null>(null);
  const [pending, start] = useTransition();
  const send = useCallback(
    (fd: FormData) =>
      start(async () => {
        let state: S | undefined;
        try {
          state = await action(undefined, fd);
        } catch (e) {
          if (!lostSignal(e)) throw e;
          state = (await aside?.(fd).catch(() => false)) ? ({ ok: KEPT } as unknown as S) : ({ error: NO_SIGNAL } as S);
        }
        startTransition(() => setLater({ state }));
      }),
    [action, aside],
  );
  return [later ? later.state : first, send, busy || pending, formAction] as const;
}

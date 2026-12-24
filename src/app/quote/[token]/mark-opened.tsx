"use client";

import { useEffect } from "react";
import { markQuoteOpened } from "@/app/actions/studio";

/** Runs in the browser, so link previews in chat apps don't count as the client opening it. */
export function MarkOpened({ token }: { token: string }) {
  useEffect(() => {
    void markQuoteOpened(token);
  }, [token]);
  return null;
}

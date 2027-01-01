"use client";

import { useEffect } from "react";
import { markOptionsOpened } from "@/app/actions/survey";

/** Runs in the browser, so link previews in chat apps don't count as the client opening it. */
export function MarkOpened({ token }: { token: string }) {
  useEffect(() => {
    void markOptionsOpened(token);
  }, [token]);
  return null;
}

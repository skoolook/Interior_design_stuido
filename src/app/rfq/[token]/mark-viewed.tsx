"use client";

import { useEffect } from "react";
import { markQuoteViewed } from "@/app/actions/supplier-portal";

/** Runs in the browser, so chat apps that fetch the link for a preview don't count as a view. */
export function MarkViewed({ token }: { token: string }) {
  useEffect(() => {
    void markQuoteViewed(token);
  }, [token]);
  return null;
}

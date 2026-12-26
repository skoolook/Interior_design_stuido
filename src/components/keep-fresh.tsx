"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks for news every 15 seconds while the page is on screen. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

"use client";

import { useEffect, useRef } from "react";

/** Keeps the newest message in view, without moving the page around it. */
export function Newest() {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const list = ref.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, []);
  return <li ref={ref} aria-hidden />;
}

"use client";

import { useState, useTransition } from "react";
import { doPlan } from "@/app/actions/day";

export function MoveRest({ left }: { left: number }) {
  const [busy, go] = useTransition();
  const [said, setSaid] = useState("");
  if (said) return <p role="status" className="self-center text-sm">{said}</p>;
  return <button type="button" disabled={busy} onClick={() => go(async () => { const r = await doPlan({ do: "shift" }); setSaid(r.ok ?? r.error ?? ""); })} className="press rounded-full bg-[#e3b45a] px-5 py-2.5 text-sm font-medium text-[#1d1d1f] disabled:opacity-60">{left === 1 ? "Move what is left to tomorrow" : `Move ${left} left to tomorrow`}</button>;
}

"use client";

import { useState, useTransition } from "react";
import { doPlan } from "@/app/actions/day";
import { useSay } from "@/components/say";

export function MoveRest({ left }: { left: number }) {
  const t = useSay();
  const [busy, go] = useTransition();
  const [said, setSaid] = useState("");
  if (said) return <p role="status" className="self-center text-sm">{said}</p>;
  return <button type="button" disabled={busy} onClick={() => go(async () => { const r = await doPlan({ do: "shift" }); setSaid(r.ok ?? r.error ?? ""); })} className="press rounded-full bg-[#e3b45a] px-5 py-2.5 text-sm font-medium text-[#1d1d1f] disabled:opacity-60">{left === 1 ? t("Move what is left to tomorrow") : t("Move {n} left to tomorrow", { n: left })}</button>;
}

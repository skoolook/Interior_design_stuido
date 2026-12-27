"use client";

import { useState } from "react";
import { useSay } from "@/components/say";
import { Field, Input, cx } from "@/components/ui";

type Approved = { title: string; detail: string | null; on: string; photo: string | null };
/** The client chose this one. Whoever unloads it compares it before it counts as delivered. */
export function SameCheck({ lineId, name, approved }: { lineId: string; name: string; approved: Approved }) {
  const t = useSay();
  const [same, setSame] = useState<"" | "yes" | "no">("");
  return (
    <fieldset className="col-span-2 rounded-xl bg-neutral-50 p-4 text-sm sm:col-span-4">
      <legend className="sr-only">{t("Is it what the client approved?")} <bdi>{name}</bdi></legend>
      <div className="flex gap-4">
        {approved.photo && (
          <a href={`/site-photo/${approved.photo}`} target="_blank" className="press block shrink-0 overflow-hidden rounded-xl bg-neutral-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/site-photo/${approved.photo}`} alt={t("What the client approved: {what}", { what: approved.title })} className="h-20 w-20 object-cover" />
          </a>
        )}
        <div className="min-w-0">
          <p className="text-neutral-600">{t("The client approved on {day}", { day: approved.on })}</p>
          <p className="font-medium"><bdi>{approved.title}</bdi></p>
          {approved.detail && <p className="mt-0.5 text-neutral-600"><bdi>{approved.detail}</bdi></p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {([["yes", "This is what came"], ["no", "Something else came"]] as const).map(([v, says]) => (
          <label key={v} className={cx("press cursor-pointer rounded-full border px-4 py-2 font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2", same === v ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>
            <input type="radio" name={`same:${lineId}`} value={v} checked={same === v} onChange={() => setSame(v)} className="sr-only" />{t(says)}
          </label>
        ))}
      </div>
      {same === "no" && (
        <div className="mt-3">
          <Field label={t("What came instead?")} hint={t("All of it is set aside. A buyer sends it back or asks the client. Don't fit it yet.")}>
            <Input name={`instead:${lineId}`} required maxLength={200} placeholder={t("Brand, colour or code on the box")} />
          </Field>
        </div>
      )}
    </fieldset>
  );
}

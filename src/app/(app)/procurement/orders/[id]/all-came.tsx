"use client";

import { useSay } from "@/components/say";
import { Button } from "@/components/ui";

/** Fills in everything that was still due, so only what is wrong has to be typed. */
export function AllCame({ due }: { due: Record<string, number> }) {
  const t = useSay();
  const fill = (form: HTMLFormElement | null) => {
    if (!form) return;
    for (const [id, n] of Object.entries(due)) for (const [kind, v] of [["accepted", String(n)], ["rejected", ""], ["reason", ""]]) {
      const field = form.elements.namedItem(`${kind}:${id}`);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = v;
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="secondary" onClick={(e) => fill(e.currentTarget.form)}>{t("Everything came")}</Button>
      <p className="text-sm text-neutral-600">{t("Fills in what is still due. Change only what is short or damaged.")}</p>
    </div>
  );
}

"use client";

import { startTransition } from "react";
import { addPhoto } from "@/app/actions/rooms";
import { shrink } from "@/lib/shrink";
import { useSay } from "@/components/say";
import { Alert, cx } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function PhotoForm({ target, label = "Add a photo" }: { target: { productId: string } | { materialId: string }; label?: string }) {
  const t = useSay();
  const [state, dispatch, pending] = useSaving(addPhoto);
  return (
    <div className="space-y-2">
      <label className={cx("press inline-block cursor-pointer rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium focus-within:outline-2", pending && "opacity-60")}>
        {t(pending ? "Uploading…" : label)}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={async (e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            const fd = new FormData();
            for (const [k, v] of Object.entries(target)) fd.set(k, v);
            fd.set("file", await shrink(file));
            input.value = "";
            startTransition(() => dispatch(fd));
          }}
        />
      </label>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
    </div>
  );
}

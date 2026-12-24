"use client";

import { useState } from "react";
import { shrink } from "@/lib/shrink";
import { Field, Input } from "./ui";

/** Photos from a phone, made small before they are sent. The form waits until they are ready. */
export function PhotosField({ label = "Photos", max = 6 }: { label?: string; max?: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <Field label={label} hint={busy ? "Getting the photos ready…" : `Up to ${max}, from the camera or the gallery`}>
      <Input
        type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp"
        onChange={async (e) => {
          const input = e.currentTarget;
          const files = [...(input.files ?? [])];
          if (!files.length) return input.setCustomValidity("");
          input.setCustomValidity("Getting the photos ready. Try again in a moment.");
          setBusy(true);
          const small = new DataTransfer();
          for (const f of files.slice(0, max)) small.items.add(await shrink(f));
          input.files = small.files;
          input.setCustomValidity("");
          setBusy(false);
        }}
      />
    </Field>
  );
}

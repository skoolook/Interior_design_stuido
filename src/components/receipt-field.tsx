"use client";

import { useState } from "react";
import { shrink } from "@/lib/shrink";
import { Field, Input } from "./ui";

/** One receipt: a photo, made small before it is sent, or a PDF. */
export function ReceiptField({ required }: { required?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Field label="Receipt" hint={busy ? "Getting the photo ready…" : "A photo or a PDF"}>
      <Input
        type="file" name="receipt" required={required} accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={async (e) => {
          const input = e.currentTarget, file = input.files?.[0];
          if (!file || file.type === "application/pdf") return input.setCustomValidity("");
          input.setCustomValidity("Getting the photo ready. Try again in a moment.");
          setBusy(true);
          const small = new DataTransfer();
          small.items.add(await shrink(file, 1800, 0.8));
          input.files = small.files;
          input.setCustomValidity("");
          setBusy(false);
        }}
      />
    </Field>
  );
}

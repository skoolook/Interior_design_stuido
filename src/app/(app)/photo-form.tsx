"use client";

import { startTransition, useActionState } from "react";
import { addPhoto } from "@/app/actions/rooms";
import { Alert, cx } from "@/components/ui";

/** Photos are made smaller in the browser, so pages stay quick for customers too. */
async function shrink(file: File) {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function PhotoForm({ target, label = "Add a photo" }: { target: { productId: string } | { materialId: string }; label?: string }) {
  const [state, dispatch, pending] = useActionState(addPhoto, undefined);
  return (
    <div className="space-y-2">
      <label className={cx("press inline-block cursor-pointer rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium focus-within:outline-2", pending && "opacity-60")}>
        {pending ? "Uploading…" : label}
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
      {state?.error && <Alert kind="error">{state.error}</Alert>}
    </div>
  );
}

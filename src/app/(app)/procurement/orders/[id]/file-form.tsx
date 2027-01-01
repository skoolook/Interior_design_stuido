"use client";

import { startTransition, useEffect, useRef, useState, type FormEvent } from "react";
import { addFile } from "@/app/actions/procurement";
import type { FileKind } from "@/db/schema";
import { FILE_ACCEPT, FILE_KIND_LABEL, MAX_FILE_BYTES } from "@/lib/files";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";

const MAX_SIDE = 2000;

/** Shrinks phone photos before upload, so they go through on a weak site signal. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 1_000_000) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file; // The server decides whether the original is acceptable.
  }
}

export function FileForm({ poId, kinds }: { poId: string; kinds: FileKind[] }) {
  const [state, dispatch, pending, formAction] = useSaving(addFile);
  const t = useSay();
  const [preparing, setPreparing] = useState(false);
  const [tooBig, setTooBig] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setTooBig(false);
    setPreparing(true);
    const file = await shrink(fd.get("file") as File);
    setPreparing(false);
    if (file.size > MAX_FILE_BYTES) return setTooBig(true);
    fd.set("file", file);
    startTransition(() => dispatch(fd));
  }

  const busy = pending || preparing;
  return (
    <form ref={ref} action={formAction} onSubmit={submit} className="space-y-4">
      <input type="hidden" name="id" value={poId} />
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label={t("Kind")}>
          <Select name="kind">{kinds.map((k) => <option key={k} value={k}>{t(FILE_KIND_LABEL[k])}</option>)}</Select>
        </Field>
        <Field label={t("File")} hint={t("PDF, JPG, PNG or WebP, up to 5 MB. Large photos are made smaller for you.")}>
          <Input name="file" type="file" accept={FILE_ACCEPT} required />
        </Field>
      </div>
      {tooBig && !busy && <Alert kind="error">{t("Files can be up to 5 MB")}</Alert>}
      {state?.error && !tooBig && !busy && <Alert kind="error">{t(state.error)}</Alert>}
      {state?.ok && !tooBig && !busy && <Alert kind="ok">{t(state.ok)}</Alert>}
      <Button type="submit" variant="secondary" disabled={busy}>{busy ? t("Uploading…") : t("Add file")}</Button>
    </form>
  );
}

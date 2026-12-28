"use client";

import { useRef, useState } from "react";
import { PALETTES, brandOf, brandStyle, mainColour } from "@/lib/brand";
import { useSay } from "@/components/say";
import { Monogram, cx } from "@/components/ui";

/** Makes the logo small, keeps its see-through parts, and reads its main colour. */
async function readLogo(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const g = canvas.getContext("2d")!;
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  const colour = mainColour(g.getImageData(0, 0, canvas.width, canvas.height).data);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("no picture");
  return { colour, url: canvas.toDataURL("image/png"), file: new File([blob], "logo.png", { type: "image/png" }) };
}

/** The studio's logo and colour, and at once what they do to a page and a quotation. */
export function BrandField({ value, studio }: { value: string; studio: { name: string; logoUrl: string | null } }) {
  const t = useSay();
  const [hex, setHex] = useState(value.toLowerCase());
  const [logo, setLogo] = useState(studio.logoUrl);
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const b = brandOf(hex);
  const pick = async (file?: File) => {
    if (!file || !input.current) return;
    try {
      const l = await readLogo(file);
      const box = new DataTransfer();
      box.items.add(l.file);
      input.current.files = box.files;
      setLogo(l.url);
      if (l.colour) setHex(l.colour);
      setNote(l.colour ? "We took the colour from your logo. Change it below if you like." : "");
    } catch {
      input.current.value = "";
      setNote("That file is not a picture we can read. Use PNG, JPG or WebP.");
    }
  };
  const mark = (size: string) => logo
    // eslint-disable-next-line @next/next/no-img-element -- a preview of their own file
    ? <span className={cx("grid shrink-0 place-items-center overflow-hidden rounded-[28%] bg-[#fff] p-[3px]", size)}><img src={logo} alt="" className="h-full w-full object-contain" /></span>
    : <Monogram name={studio.name} className={size} />;
  return (
    <fieldset className="space-y-5">
      <legend className="sr-only">{t("Your brand")}</legend>
      <div aria-hidden style={brandStyle(hex, studio.name)} className="overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="brand-card rounded-2xl p-5 text-[#fff]">
          <div className="relative flex items-center gap-3">{mark("h-11 w-11 text-sm")}<span className="min-w-0 truncate text-lg font-medium tracking-tight" dir="auto">{studio.name}</span></div>
          <p className="relative mt-6 text-3xl font-medium tracking-[-0.03em]">{t("Your quotation")}</p>
        </div>
        <div className="mt-3 flex items-center gap-2.5"><span className="h-10 flex-1 rounded-xl" style={{ background: b.paint1 }} /><span className="h-10 flex-1 rounded-xl" style={{ background: b.paint3 }} /><span className="h-10 flex-1 rounded-xl" style={{ background: b.wall }} /><span className="rounded-full px-5 py-2.5 text-sm font-medium text-[#fff]" style={{ background: b.brand }}>{t("Approve")}</span></div>
      </div>
      <div>
        <p className="text-sm font-medium">{t("Logo")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <label className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-neutral-100 focus-within:outline-2 focus-within:outline-offset-2">
            {t(logo ? "Change the logo" : "Add your logo")}
            <input ref={input} type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {logo && <button type="button" className="link text-sm" onClick={() => { setLogo(null); setNote(""); if (input.current) input.current.value = ""; }}>{t("Take it off")}</button>}
          <input type="hidden" name="noLogo" value={!logo && studio.logoUrl ? "1" : ""} />
        </div>
        <p aria-live="polite" className="mt-2 text-sm text-neutral-600">{t(note || "It goes on the app, and on every quotation, invoice, order and supplier page.")}</p>
      </div>
      <div>
        <p className="text-sm font-medium">{t("Colour")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          {PALETTES.map((p) => (
            <button key={p.hex} type="button" aria-label={t(p.name)} title={t(p.name)} aria-pressed={hex === p.hex} onClick={() => setHex(p.hex)} className={cx("press h-11 w-11 rounded-full ring-offset-2", hex === p.hex && "ring-2 ring-neutral-900")} style={{ background: p.hex }} />
          ))}
          <label className="flex items-center gap-2 text-sm"><input name="brandColor" type="color" aria-label={t("Your own colour")} value={hex} onChange={(e) => setHex(e.target.value.toLowerCase())} className="h-11 w-14 cursor-pointer rounded-xl border border-neutral-300 bg-white p-1" /><span aria-hidden>{t("Your own")}</span></label>
        </div>
      </div>
    </fieldset>
  );
}

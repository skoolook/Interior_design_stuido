"use client";

import { useState, type ReactNode } from "react";
import { useSay } from "@/components/say";
import { Alert, Button, Card, cx } from "@/components/ui";

type Report = { key: string; name: string; hint: string };
type Made = { key: string; file: File; share: boolean };

function save(file: File) {
  const url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Makes the files, with what to decide in between. On a phone the finished file can go straight to WhatsApp or email. */
export function Files({ reports, children }: { reports: Report[]; children: ReactNode }) {
  const t = useSay();
  const [busy, setBusy] = useState<string | null>(null), [made, setMade] = useState<Made | null>(null), [error, setError] = useState<string | null>(null);
  const make = async (key: string) => {
    setBusy(key); setMade(null); setError(null);
    try {
      const res = await fetch(`/reports/file${key === "all" ? "" : `?only=${key}`}`);
      if (!res.ok || !res.headers.get("content-type")?.includes("spreadsheet")) throw new Error();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "reports.xlsx";
      const file = new File([await res.blob()], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      save(file);
      setMade({ key, file, share: !!navigator.canShare?.({ files: [file] }) });
    } catch {
      setError("The file couldn't be made. Check your connection and press again.");
    }
    setBusy(null);
  };
  const done = made && (
    <Alert kind="ok"><span className="block break-words font-medium"><bdi>{made.file.name}</bdi></span><span className="block">{t("It is in your downloads.")}</span></Alert>
  );
  const send = made?.share && <Button type="button" variant="secondary" onClick={() => void navigator.share({ files: [made.file], title: made.file.name }).catch(() => {})}>{t("Send it to someone")}</Button>;
  return (
    <>
      <Card className="mb-6">
        <h2 className="text-xl font-semibold tracking-tight">{t("Everything in one Excel file")}</h2>
        <p className="mt-1 text-sm text-neutral-700">{t("{n} sheets with today's figures. What to decide comes first.", { n: reports.length })}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" className="w-full py-3.5 text-base sm:w-auto sm:px-8" disabled={!!busy} onClick={() => make("all")}><span aria-live="polite">{t(busy === "all" ? "Making them" : "Make all my reports")}</span></Button>
          {made?.key === "all" && send}
        </div>
        {made?.key === "all" && <div className="mt-4">{done}</div>}
        {error && <div className="mt-4"><Alert kind="error">{t(error)}</Alert></div>}
      </Card>
      {children}
      <h2 className="mb-3 text-xl font-semibold tracking-tight">{t("One at a time")}</h2>
      <ul className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {reports.map((r) => (
          <li key={r.key} className={cx("flex flex-col", made?.key === r.key && "max-lg:col-span-2")}>
            <button type="button" disabled={!!busy} onClick={() => make(r.key)} className="lift press flex grow flex-col rounded-2xl border border-black/5 bg-white p-4 text-start shadow-card">
              <span className="font-semibold">{t(busy === r.key ? "Making it" : r.name)}</span>
              <span className="mt-0.5 hidden text-sm text-neutral-700 sm:block">{t(r.hint)}</span>
            </button>
            {made?.key === r.key && <div className="mt-2 space-y-2">{done}{send}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

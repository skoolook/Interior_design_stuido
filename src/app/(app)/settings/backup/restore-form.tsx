"use client";

import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";

type Made = { name: string; rows: number; missing: { name: string; email: string }[] };

/** Sends the file as it is, which a form can't do without holding it in memory. */
export function Restore() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  async function send() {
    if (!file) return setError("Choose a backup file first");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/settings/backup/restore", { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } });
      const said = await res.json();
      if (res.ok) setMade(said);
      else setError(said.error);
    } catch {
      setError("The file didn't arrive. Check your connection and try again.");
    }
    setBusy(false);
  }
  if (made)
    return (
      <div className="space-y-4 text-sm">
        <Alert kind="ok">Done. {made.rows.toLocaleString("en")} records are back in &quot;{made.name}&quot;.</Alert>
        {made.missing.length > 0 && (
          <div>
            <p className="font-medium">Not in the new studio yet</p>
            <p className="text-neutral-600">Invite them from the Team page. Their old leads and tasks need a new owner.</p>
            <ul className="mt-2 divide-y divide-neutral-200">{made.missing.map((p) => <li key={p.email} className="py-2">{p.name}, {p.email}</li>)}</ul>
          </div>
        )}
        {/* A full load, so that nothing of the studio before stays on screen. */}
        <a href="/dashboard" className="press inline-block rounded-full bg-neutral-900 px-5 py-2.5 font-medium text-white hover:bg-neutral-700">Open it</a>
      </div>
    );
  return (
    <div className="space-y-4">
      <Field label="Backup file" hint="Ends in .fitwise, up to 300 MB"><Input type="file" accept=".fitwise" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }} /></Field>
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="button" variant="secondary" onClick={send} disabled={busy}>{busy ? "Putting it back…" : "Restore into a new studio"}</Button>
      {busy && <p role="status" className="text-sm text-neutral-600">A big library takes about a minute. Keep this page open.</p>}
    </div>
  );
}

"use client";

import { useState } from "react";
import { inviteMember } from "@/app/actions/team";
import type { Role } from "@/db/schema";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/roles";
import { keepValues } from "@/components/action-form";
import { useSay } from "@/components/say";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function InviteForm({ roles }: { roles: Role[] }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(inviteMember);
  const [role, setRole] = useState<Role>("salesperson");
  const [copied, setCopied] = useState(false);
  const link = state?.link ? `${typeof window === "undefined" ? "" : window.location.origin}${state.link}` : null;

  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Email")}>
          <Input name="email" type="email" dir="ltr" placeholder="name@studio.ae" required />
        </Field>
        <Field label={t("Role")} hint={t(ROLE_DESCRIPTIONS[role])}>
          <Select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {t(ROLE_LABELS[r])}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && link && (
        <div className="space-y-2">
          <Alert kind="ok">{state.ok}</Alert>
          <div className="flex gap-2">
            <Input readOnly dir="ltr" value={link} onFocus={(e) => e.currentTarget.select()} />
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false));
              }}
            >
              {copied ? t("Copied") : t("Copy")}
            </Button>
          </div>
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? t("Creating…") : t("Create invitation")}
      </Button>
    </form>
  );
}

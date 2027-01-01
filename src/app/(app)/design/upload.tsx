"use client";

import { useState } from "react";
import { addDesignFile } from "@/app/actions/design";
import { DESIGN_ACCEPT, DESIGN_KIND_LABEL, MAX_DESIGN_BYTES, type DesignKind } from "@/lib/approvals";
import { ActionForm } from "@/components/action-form";
import { useSay } from "@/components/say";
import { Alert, Field, Input, Select } from "@/components/ui";

export function DesignUpload({ target, kinds, approvals = [] }: { target: { leadId: string } | { productId: string }; kinds: DesignKind[]; approvals?: { id: string; name: string }[] }) {
  const t = useSay();
  const [tooBig, setTooBig] = useState(false);
  return (
    <ActionForm action={addDesignFile} hidden={target as Record<string, string>} buttons={[{ label: "Add file", variant: "secondary" }]} resetOnOk>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("File")} hint={t("3D models, drawings, PDFs, pictures. Up to 25 MB. The same name again becomes the next revision.")}>
          <Input type="file" name="file" required accept={DESIGN_ACCEPT} onChange={(e) => { const big = (e.target.files?.[0]?.size ?? 0) > MAX_DESIGN_BYTES; setTooBig(big); if (big) e.target.value = ""; }} />
        </Field>
        <Field label={t("What is it?")}><Select name="kind">{kinds.map((k) => <option key={k} value={k}>{t(DESIGN_KIND_LABEL[k])}</option>)}</Select></Field>
        {"productId" in target && <Field label={t("Valid until, if it runs out")}><Input type="date" name="expiresOn" /></Field>}
        {approvals.length > 0 && <Field label={t("For which approval?")}><Select name="approvalId"><option value="">{t("None")}</option>{approvals.map((a) => <option key={a.id} value={a.id}>{t(a.name)}</option>)}</Select></Field>}
      </div>
      {tooBig && <Alert kind="error">{t("That file is over 25 MB. Save a lighter copy and try again.")}</Alert>}
    </ActionForm>
  );
}

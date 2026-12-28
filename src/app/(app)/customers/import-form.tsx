"use client";

import { importContacts } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { useSay } from "@/components/say";
import { SOURCES } from "@/lib/contacts";
import { SEGMENTS, SEGMENT_KEYS } from "@/lib/segments";

export function ImportForm() {
  const t = useSay();
  return (
    <ActionForm action={importContacts} buttons={[{ label: "Bring them in" }]} resetOnOk>
      <Field label={t("Your list as a CSV file")} hint={t("From your phone, a spreadsheet, or your old software. The first row names the columns: Name, Phone, Email, Company, Category, Area, Agreed, Note.")}><Input type="file" name="file" accept=".csv,.txt,.tsv,text/csv,text/plain" /></Field>
      <details className="text-sm"><summary className="font-medium">{t("Or paste it from a spreadsheet")}</summary><Textarea name="text" rows={5} aria-label={t("Pasted list")} className="mt-3 font-mono" placeholder={"Name,Phone,Category"} /></details>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Where is the list from?")}><Select name="source" required defaultValue=""><option value="" disabled>{t("Choose")}</option>{Object.entries(SOURCES).filter(([k]) => k !== "past").map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
        <Field label={t("Kind of customer, when the list doesn't say")}><Select name="segment" defaultValue=""><option value="">{t("Not known")}</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{t(SEGMENTS[k].label)}</option>)}</Select></Field>
      </div>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="agreed" className="mt-0.5 h-5 w-5" /> <span>{t("These people agreed that we may contact them")}</span></label>
    </ActionForm>
  );
}

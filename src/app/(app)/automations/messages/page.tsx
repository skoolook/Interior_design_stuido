import type { Metadata } from "next";
import { saveMessage } from "@/app/actions/sales";
import { requirePermission } from "@/lib/auth";
import { messageRows } from "@/lib/lead-service";
import { FIELDS, LANGS, MESSAGE_KEYS, messageInfo, textsFrom, type Lang } from "@/lib/messages";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader, Textarea } from "@/components/ui";
import { tongue } from "@/lib/tongue";

export const metadata: Metadata = { title: "Ready messages" };

export default async function MessagesPage() {
  const { studio } = await requirePermission("manage_team");
  const rows = await messageRows(studio.id);
  const texts = textsFrom(rows);
  const { t, around, lang: now } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Ready messages")} description={t("Each lead shows the message that fits its moment. Your salesperson reads it, changes what they like, and sends it from their own WhatsApp or email.")} />
      <p className="mb-6 text-sm text-neutral-600">{t("These words fill themselves in: {words}. The link leads to the booking page, the quotation or the 3D room.", { words: FIELDS.map((f) => `{${f}}`).join(", ") })}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {MESSAGE_KEYS.map((k) => (
          <Card key={k} className="p-5">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">{t(messageInfo(k).label)}</h2>
            {(Object.keys(LANGS) as Lang[]).map((lang) => (
              <details key={lang} open={lang === now} className="border-t border-neutral-200 py-3 last:pb-0">
                <summary className="text-sm font-medium">{LANGS[lang]}</summary>
                <ActionForm key={texts[k][lang]} action={saveMessage} hidden={{ key: k, lang }} buttons={[{ label: "Save", intent: "save", variant: "secondary" }, ...(rows.some((r) => r.key === k && r.lang === lang) ? [{ label: "Use the usual text", intent: "reset", variant: "ghost" as const }] : [])]} className="mt-3">
                  <Textarea name="body" rows={4} maxLength={1500} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} defaultValue={texts[k][lang]} aria-label={`${t(messageInfo(k).label)}, ${LANGS[lang]}`} />
                </ActionForm>
              </details>
            ))}
          </Card>
        ))}
      </div>
    </div>
  );
}

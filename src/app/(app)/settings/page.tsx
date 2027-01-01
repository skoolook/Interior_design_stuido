import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { saveTwoStepRule } from "@/app/actions/settings";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { KEYS, requirePermission } from "@/lib/auth";
import { can } from "@/lib/roles";
import { getStudioSettings } from "@/lib/lead-data";
import { claudeSwitch } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";
import { claudeState } from "@/lib/claude-service";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { AccountsKeyForm, AccountsSettingsForm, LevelsForm, ProcurementSettingsForm, SettingsForm, SpeedToLeadForm } from "./settings-form";

export const metadata: Metadata = { title: "Studio settings" };

export default async function SettingsPage() {
  const { studio, user } = await requirePermission("manage_settings");
  const [settings, claude, team] = await Promise.all([
    getStudioSettings(studio.id), claudeState(studio.id, user.email),
    db.select({ id: users.id, name: users.name, role: memberships.role, twoStep: users.twoStepAt }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, studio.id)).orderBy(asc(users.name)),
  ]);
  const open = team.filter((m) => !m.twoStep && KEYS.some((k) => can(m.role, k)));
  const { t, ago, around, lang } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Studio settings")} description={t("Your brand, your rules for money, and your data.")} />
      <Card className="max-w-xl">
        <SettingsForm
          name={studio.name}
          trn={studio.trn}
          address={studio.address}
          logoUrl={studio.logoUrl}
          brandColor={studio.brandColor}
          minMarginPct={studio.minMarginPct}
          paymentTerms={studio.paymentTerms}
        />
      </Card>
      <Card className="mt-6 max-w-xl" id="claude">
        <h2 className="mb-1 font-semibold"><bdi>Claude</bdi></h2>
        <p className="text-sm text-neutral-600">{claude.ready ? (claude.on ? t("On. Requests today: {n}, about ${a} of at most ${b}.", { n: claude.calls, a: claude.usd.toFixed(2), b: claude.capUsd.toFixed(2) }) : t("Connected, but off for your studio.")) : t("Not connected yet. Whoever runs this site has to add an Anthropic key.")}</p>
        <p className="mb-4 mt-2 text-sm text-neutral-600">{t("With Claude, your assistant answers questions in any words, explains and writes for you. The question, and the facts about your studio and clients that it needs, are sent to Anthropic, an outside company that can keep them for 30 days or longer. Nobody gets answers that their role can't see, and nothing happens without a yes.")}</p>
        <ActionForm key={String(claude.on)} action={claudeSwitch} buttons={claude.on ? [...(claude.ready ? [{ label: "Check the connection", intent: "check", variant: "secondary" } as const] : []), { label: "Turn off", intent: "off", variant: "ghost" }] : [{ label: "Turn on", intent: "on" }]} />
      </Card>
      <Card className="mt-6 max-w-xl" id="protection">
        <h2 className="mb-1 font-semibold">{t("Protection")}</h2>
        <p className="mb-2 text-sm text-neutral-600">{open.length ? t("Without two-step sign-in, a stolen password is enough to get in as {names}. They approve, see money or manage people.", { names: open.slice(0, 4).map((k) => k.name).join(lang === "ar" ? "، " : ", ") + (open.length > 4 ? t(" and {n} more", { n: open.length - 4 }) : "") }) : t("Everyone who approves, sees money or manages people uses two-step sign-in.")}</p>
        <ActionForm key={String(settings.needTwoStep)} action={saveTwoStepRule} buttons={settings.needTwoStep ? [{ label: "Let everyone decide", intent: "off", variant: "secondary" }] : [{ label: "Ask it of all of them", intent: "on" }]}>{null}</ActionForm>
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">{t("Sales")}</h2>
        <SpeedToLeadForm minutes={settings.speedToLeadMinutes} />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">{t("Procurement")}</h2>
        <ProcurementSettingsForm limit={settings.poApprovalLimitAed} minQuotes={settings.minQuotes} />
      </Card>
      <Card className="mt-6 max-w-xl" id="levels">
        <h2 className="mb-1 font-semibold">{t("Large amounts")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{t("Nobody approves their own order. For large amounts you can ask for the owner's yes too.")}</p>
        <LevelsForm order={settings.ownerOrderAed} quote={settings.ownerQuoteAed} standIn={settings.standInId} until={settings.standInUntil} managers={team.filter((m) => m.role !== "owner" && can(m.role, "approve_spend"))} />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-4 font-semibold">{t("Accounts")}</h2>
        <AccountsSettingsForm
          autoApproveBillsAed={settings.autoApproveBillsAed}
          codeMaterials={settings.codeMaterials}
          codeInputVat={settings.codeInputVat}
          codePayables={settings.codePayables}
          codeBank={settings.codeBank}
          codeCosts={settings.codeCosts}
        />
      </Card>
      <Card className="mt-6 max-w-xl">
        <h2 className="mb-1 font-semibold">{t("Backup")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{settings.backedUpAt ? t("Last copy saved {ago}.", { ago: ago(settings.backedUpAt) }) : t("No copy saved yet.")} {t("One file holds everything in this studio, and can be put back.")}</p>
        <Link href="/settings/backup" className="press inline-block rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-neutral-100">{t("Save or restore a copy")}</Link>
      </Card>
      <Card className="mt-6 max-w-xl" id="accounts-key">
        <h2 className="mb-1 font-semibold">{t("Link your accounting software")}</h2>
        <AccountsKeyForm active={!!settings.accountsKeyHash} />
      </Card>
    </div>
  );
}

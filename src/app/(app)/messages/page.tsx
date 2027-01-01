import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { talkWith, talks } from "@/lib/note-service";
import { isId } from "@/lib/procurement";
import { ROLE_LABELS } from "@/lib/roles";
import { noteToTask, writeNote } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";
import { PageHeader, Textarea, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Newest } from "./newest";

export const metadata: Metadata = { title: "Messages" };

const COLOURS = ["tile-clay", "tile-sage", "tile-walnut", "tile-slate"];
const Face = ({ id, name, className }: { id: string; name: string; className?: string }) => <span aria-hidden className={cx("tile grid shrink-0 place-items-center rounded-full font-semibold text-[#fff]", COLOURS[parseInt(id.slice(0, 4), 16) % 4], className)}>{name[0]}</span>;

export default async function MessagesPage({ searchParams }: PageProps<"/messages">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const q = (await searchParams).with;
  const all = q === "all";
  // Opening a conversation reads it, so the list is looked up afterwards.
  const rows = typeof q === "string" && isId(q) ? await talkWith(ctx, q) : [];
  const people = await talks(ctx);
  const open = people.find((p) => p.id === q) ?? null;
  const { t, ago, around, lang } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Messages")} description={t("Quick words between colleagues, next to the work they are about.")} />
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_1fr]">
        <nav aria-label={t("People")} className={cx("overflow-hidden rounded-3xl border border-black/5 bg-white p-2 shadow-card", (open || all) && "hidden lg:block")}>
          <ul>
            <li><Link href="/messages?with=all" aria-current={all ? "page" : undefined} className={cx("flex items-center gap-3 rounded-2xl p-3", all ? "bg-neutral-200/70" : "hover:bg-neutral-100")}><span aria-hidden className="tile tile-ink grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#fff]">{t("All")}</span><span className="font-medium">{t("Everyone")}</span></Link></li>
            {people.map((p) => (
              <li key={p.id}>
                <Link href={`/messages?with=${p.id}`} aria-current={open?.id === p.id ? "page" : undefined} className={cx("flex items-center gap-3 rounded-2xl p-3", open?.id === p.id ? "bg-neutral-200/70" : "hover:bg-neutral-100")}>
                  <Face id={p.id} name={p.name} className="h-11 w-11" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2"><span className="truncate font-medium"><bdi>{p.name}</bdi></span>{p.last && <span suppressHydrationWarning className="shrink-0 text-xs text-neutral-600">{ago(p.last.at)}</span>}</span>
                    <span className={cx("block truncate text-sm", p.unread ? "font-medium text-neutral-900" : "text-neutral-600")}>{p.last ? <>{p.last.mine && `${t("You:")} `}<bdi>{p.last.body}</bdi></> : t(ROLE_LABELS[p.role])}</span>
                  </span>
                  {p.unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-700 px-1 text-[11px] font-semibold text-white" aria-label={t("{n} new", { n: p.unread })}>{p.unread}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {open || all ? (
          <section aria-label={open ? t("Messages with {name}", { name: open.name }) : t("Message everyone")} className="flex min-h-[28rem] flex-col rounded-3xl border border-black/5 bg-white shadow-card">
            <header className="flex items-center gap-3 border-b border-neutral-200 p-4 sm:px-6">
              <Link href="/messages" aria-label={t("All people")} className="press grid h-9 w-9 place-items-center rounded-full bg-neutral-100 lg:hidden"><svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></Link>
              {open && <Face id={open.id} name={open.name} className="h-10 w-10" />}
              <div><h2 className="font-semibold">{open ? <bdi>{open.name}</bdi> : t("Everyone")}</h2><p className="text-sm text-neutral-600">{t(open ? ROLE_LABELS[open.role] : "Each person gets it by themselves, and answers only you.")}</p></div>
            </header>
            <ol className="max-h-[55vh] flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
              {rows.length === 0 && <li className="py-10 text-center text-neutral-600">{open ? t("Say hello to {name}.", { name: open.name.split(" ")[0] }) : t("Write something for the whole team.")}</li>}
              {rows.map((m) => {
                const mine = m.fromId === ctx.user.id;
                return (
                  <li key={m.id} className={cx("flex flex-col", mine ? "items-end" : "items-start")}>
                    <div className={cx("max-w-[85%] whitespace-pre-line break-words rounded-3xl px-4 py-2.5", mine ? "bg-neutral-900 text-white" : "bg-neutral-200")} dir="auto">{m.body}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 px-2 text-xs text-neutral-600">
                      <span suppressHydrationWarning>{ago(m.at)}{mine && m.readAt && `${lang === "ar" ? "، " : ", "}${t("read")}`}</span>
                      {m.lead && <Link href={m.stage === "won" ? `/projects/${m.leadId}` : `/leads/${m.leadId}`} className="underline underline-offset-2"><bdi>{m.lead}</bdi></Link>}
                      {!mine && <ActionForm action={noteToTask} hidden={{ id: m.id }} buttons={[{ label: "Make it a task", variant: "ghost" }]} className="[&_button]:p-1 [&_button]:text-xs" />}
                    </div>
                  </li>
                );
              })}
              <Newest key={rows.at(-1)?.id ?? "none"} />
            </ol>
            <ActionForm key={open?.id ?? "all"} action={writeNote} hidden={{ to: open?.id ?? "all" }} resetOnOk buttons={[{ label: "Send" }]} className="border-t border-neutral-200 p-4 sm:px-6"><Textarea name="body" aria-label={t("Your message")} rows={2} maxLength={1000} required placeholder={t("Write a message")} /></ActionForm>
          </section>
        ) : (
          <div className="hidden min-h-[28rem] place-items-center rounded-3xl border border-dashed border-neutral-300 text-neutral-600 lg:grid">{t("Choose who to write to.")}</div>
        )}
      </div>
    </div>
  );
}

import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chooseOption } from "@/app/actions/survey";
import { ActionForm } from "@/components/action-form";
import { OptionView } from "@/components/option-view";
import { Alert, Card, Field, Input, Textarea, StudioMark } from "@/components/ui";
import { moneyShort } from "@/lib/procurement";
import { finishesOf, optionsByToken } from "@/lib/options-service";
import { MarkOpened } from "./mark-opened";

export const metadata: Metadata = { title: "Your designs", robots: { index: false, follow: false } };

export default async function ClientOptionsPage({ params }: PageProps<"/options/[token]">) {
  const { token } = await params;
  const row = await optionsByToken(token);
  if (!row) notFound();
  const { set, studio, client, lead } = row;
  const mats = await finishesOf(studio.id, set.options);
  const chosen = set.options.find((o) => o.key === set.chosen);
  const hidden = { token, madeAt: String(set.madeAt.getTime()) };
  const name = <Field label="Your name"><Input name="name" required maxLength={200} autoComplete="name" defaultValue={client.name} /></Field>;
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-5xl px-4 py-10 sm:py-16">
      {!chosen && <MarkOpened token={token} />}
      <header className="letterhead"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span>{studio.name}</span></div>
        <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{chosen ? "Your design." : "Which one feels like yours?"}</h1>
        <p className="mt-3 text-lg text-neutral-600">{lead.title}</p>
        {set.note && <p className="mt-4 max-w-2xl whitespace-pre-wrap">{set.note}</p>}
      </header>
      {chosen && <div className="mt-6"><Alert kind="ok">{set.chosenBy} chose {chosen.name}. {studio.name} is preparing the quotation.</Alert></div>}
      {!chosen && (
        <nav aria-label="Designs" className="mt-8 grid gap-2 sm:grid-cols-3">
          {set.options.map((o) => <a key={o.key} href={`#${o.key}`} className="press flex items-baseline justify-between gap-3 rounded-2xl border border-black/5 bg-white px-5 py-4 shadow-card"><span className="font-semibold">{o.name}</span><span className="text-sm tabular-nums text-neutral-600">{moneyShort(o.priceFils)}</span></a>)}
        </nav>
      )}
      <div className="mt-8 space-y-10">
        {(chosen ? [chosen] : set.options).map((o) => (
          <section key={o.key} id={o.key} className="scroll-mt-6">
            <OptionView option={o} mats={mats} chosen={o.key === set.chosen}>
              {!chosen && (
                <details className="mt-6 border-t border-neutral-200 pt-5">
                  <summary className="font-medium">Choose {o.name}</summary>
                  <ActionForm action={chooseOption} hidden={{ ...hidden, key: o.key }} className="mt-4 max-w-md" buttons={[{ label: "This is the one" }]}>
                    {name}
                    <Field label="Anything you would still change? (optional)"><Textarea name="comment" rows={2} maxLength={2000} /></Field>
                    <p className="text-sm text-neutral-600">You aren&apos;t buying yet. You get an itemised quotation first.</p>
                  </ActionForm>
                </details>
              )}
            </OptionView>
          </section>
        ))}
      </div>
      {!chosen && (
        <Card className="mt-10">
          <h2 className="text-2xl font-semibold tracking-tight">None of them yet?</h2>
          {set.comment && <p className="mt-2 text-sm text-neutral-600">You wrote: {set.comment}</p>}
          <ActionForm action={chooseOption} hidden={hidden} className="mt-4 max-w-md" buttons={[{ label: "Send", intent: "none", variant: "secondary" }]}>
            {name}
            <Field label="What would you change?"><Textarea name="comment" rows={3} required maxLength={2000} /></Field>
          </ActionForm>
        </Card>
      )}
    </main>
  );
}

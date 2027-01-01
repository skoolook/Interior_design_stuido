"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { chooseRoom, openedRoom } from "@/app/actions/rooms";
import type { RoomData } from "@/lib/cabinet";
import { moneyShort } from "@/lib/procurement";
import type { RoomView } from "@/lib/room-service";
import type { Mat } from "@/lib/materials";
import { Plan } from "@/components/room/plan";
import { RoomStudio } from "@/components/room/studio";
import { useSay } from "@/components/say";
import { Alert, Button, Card, Field, Input } from "@/components/ui";

type Props = { token: string; view: RoomView; data: RoomData; name: string; chosenBy: string | null; categories: { name: string; count: number }[] };

export function ClientRoom({ token, chosenBy, ...room }: Props) {
  const router = useRouter();
  const say = useSay();
  useEffect(() => {
    void openedRoom(token).catch(() => {});
    // Prices and what is available stay current while the page is open.
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [token, router]);
  if (chosenBy)
    return (
      <>
        <div className="mb-4"><Alert kind="ok">{say("Chosen by {a}. Thank you. Your quotation is on its way.", { a: chosenBy })}</Alert></div>
        <RoomStudio key="chosen" {...room} token={token} readOnly />
        <Drawing data={room.data} mats={room.view.mats} />
      </>
    );
  return (
    <RoomStudio
      {...room}
      token={token}
      footer={({ data, total, blocked }) => <><Drawing data={data} mats={room.view.mats} /><Choose token={token} data={data} total={total} blocked={blocked} onDone={() => router.refresh()} /></>}
    />
  );
}

/** The same space as a drawing, when it is more than one room. */
function Drawing({ data, mats }: { data: RoomData; mats: Mat[] }) {
  const t = useSay();
  if ((data.zones?.length ?? 0) < 2) return null;
  return (
    <Card className="mt-6">
      <h2 className="text-2xl font-semibold tracking-tight">{t("Your floor plan")}</h2>
      <p className="mb-4 mt-1 text-neutral-600">{t("A first layout to scale. We measure the site before anything is built, so windows, doors and walls can still move.")}</p>
      <Plan t={t} data={data} mats={Object.fromEntries(mats.map((m) => [m.id, m]))} className="max-h-[40rem]" />
    </Card>
  );
}

function Choose({ token, data, total, blocked, onDone }: { token: string; data: RoomData; total: number; blocked: boolean; onDone: () => void }) {
  const t = useSay();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return (
    <Card className="mt-6">
      <h2 className="text-2xl font-semibold tracking-tight">{t("Is this the one?")}</h2>
      <p className="mt-1 text-neutral-600">{t("Change anything first. When you're happy, we take the room exactly as you see it and send you a final quotation. There is nothing to pay now.")}</p>
      <form
        className="mt-5 flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name"));
          setState({ busy: true });
          const r = await chooseRoom(token, name, data).catch(() => ({ error: "No connection. Please try again." }));
          setState({ error: r.error });
          if (!r.error) onDone();
        }}
      >
        <div className="min-w-60 flex-1"><Field label={t("Your full name")}><Input name="name" required maxLength={120} autoComplete="name" /></Field></div>
        <Button disabled={state.busy || blocked}>{state.busy ? t("Sending…") : t("I want this, about {sum}", { sum: moneyShort(total) })}</Button>
      </form>
      {blocked && <p className="mt-3 text-sm text-amber-900">{t("Something in the room is not available. Pick one of the replacements above first.")}</p>}
      {state.error && <div className="mt-4"><Alert kind="error">{t(state.error)}</Alert></div>}
    </Card>
  );
}

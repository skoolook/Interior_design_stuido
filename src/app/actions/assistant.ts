"use server";

import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { addDevice, forgetDevice } from "@/lib/assistant-service";
import { ProcurementError } from "@/lib/procurement-service";
import { publicKey } from "@/lib/push";
import { tongue } from "@/lib/tongue";
import { getSession, setSession } from "@/lib/session";

/** This browser rings for whoever is signed in on it. */
export async function pushKey() {
  await requireStudio();
  return publicKey();
}
const shape = z.object({ endpoint: z.string().max(1000), p256dh: z.string().max(200), auth: z.string().max(100) });
export async function ringHere(d: unknown): Promise<{ error?: string }> {
  const { user } = await requireStudio();
  const p = shape.safeParse(d);
  if (!p.success) return { error: "This browser can't receive reminders." };
  try {
    await addDevice(user.id, p.data, (await tongue()).lang);
    const s = await getSession();
    if (s.device !== p.data.endpoint) await setSession({ ...s, device: p.data.endpoint });
    return {};
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    throw e;
  }
}
export async function quietHere() {
  await requireStudio();
  const s = await getSession();
  await forgetDevice(s.device);
  await setSession({ ...s, device: undefined });
}

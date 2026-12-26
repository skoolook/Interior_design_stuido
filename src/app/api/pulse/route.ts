import { requireStudio } from "@/lib/auth";
import { readable } from "@/lib/made";
import { pulse } from "@/lib/studio-data";
import { tongue } from "@/lib/tongue";

export async function GET() {
  const [data, speaks] = await Promise.all([requireStudio().then(pulse), tongue()]);
  const items = data.items.map((i) => ({ ...i, title: readable(speaks, i.title), detail: readable(speaks, i.detail) }));
  return Response.json({ ...data, items }, { headers: { "Cache-Control": "private, no-store" } });
}

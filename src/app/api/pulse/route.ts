import { requireStudio } from "@/lib/auth";
import { pulse } from "@/lib/studio-data";

export async function GET() {
  return Response.json(await pulse(await requireStudio()), { headers: { "Cache-Control": "private, no-store" } });
}

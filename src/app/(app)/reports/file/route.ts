import { requireStudio } from "@/lib/auth";
import { reportFile } from "@/lib/report-service";

/** One register as an Excel file, or all of them together when none is named. */
export async function GET(request: Request) {
  const ctx = await requireStudio();
  const made = ctx.role === "partner" ? null : await reportFile(ctx, new URL(request.url).searchParams.get("only"));
  if (!made) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(made.file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${made.name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

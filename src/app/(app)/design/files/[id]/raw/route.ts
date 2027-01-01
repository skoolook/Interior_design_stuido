import { requireStudio } from "@/lib/auth";
import { fileData, getDesignFile } from "@/lib/design-service";
import { actorOf } from "@/lib/procurement-data";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const file = await getDesignFile(actorOf(await requireStudio()), (await params).id);
  const data = file && (await fileData(file.id));
  if (!data) return new Response("Not found", { status: 404 });
  // Only PDFs and pictures open in the browser. Their type came from the content, and nosniff is set site-wide.
  const how = file.contentType === "application/octet-stream" ? "attachment" : "inline";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": `${how}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

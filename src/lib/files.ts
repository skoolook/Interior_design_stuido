import type { FileKind } from "@/db/schema";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  delivery_note: "Delivery note",
  photo: "Photo",
  supplier_quote: "Supplier quote",
  invoice: "Invoice",
  other: "Other",
};

/** Kinds site staff can see and add. The rest may show prices. */
export const SITE_FILE_KINDS: FileKind[] = ["delivery_note", "photo"];

/** The type from the file's first bytes, or null for anything we don't accept. */
export function sniffType(data: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...data.subarray(from, to));
  if (text(0, 5) === "%PDF-") return "application/pdf";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Drops folders and control characters, and keeps the ending of long names. */
export function cleanFileName(name: string) {
  const base = (name.split(/[\\/]/).pop() ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim();
  return base.slice(-150) || "file";
}

export function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

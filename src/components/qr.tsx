import qrcode from "qrcode-generator";
import { cx } from "./ui";

/** A QR code drawn on the server as one path. Always dark on white, so every phone reads it. */
export function Qr({ text, label, className }: { text: string; label: string; className?: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return <svg role="img" aria-label={label} viewBox={`0 0 ${n + 8} ${n + 8}`} shapeRendering="crispEdges" className={cx("rounded-2xl bg-[#fff]", className)}><path d={d} fill="#000" /></svg>;
}

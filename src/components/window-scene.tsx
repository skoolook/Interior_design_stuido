import day from "@/scenes/day.webp";
import golden from "@/scenes/golden.webp";
import night from "@/scenes/night.webp";

/** The studio's living room in the light of the hour. Bright all day; the evening picture only shows on a device set to dark. */
export function WindowScene({ hour, children }: { hour: number; children: React.ReactNode }) {
  const low = hour < 8 || hour >= 16;
  return (
    <div className="scene-wall">
      <div className="panel mb-8 flex flex-col rounded-[2.5rem] shadow-card sm:min-h-[26rem] sm:flex-row" style={{ ["--tone" as string]: low ? "#f8e9d6" : "#f6f0e6", ["--soft" as string]: "var(--color-neutral-600)", ["--ink" as string]: "var(--color-neutral-900)" }}>
        <picture className="scene scene-day relative block h-52 w-full shrink-0 overflow-hidden rounded-t-[2.5rem] sm:order-last sm:h-auto sm:w-[52%] sm:rounded-l-none sm:rounded-r-[2.5rem]">
          <source media="(prefers-color-scheme: dark)" srcSet={night.src} />
          <img src={(low ? golden : day).src} alt="" width={day.width} height={day.height} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
        </picture>
        <div className="relative flex min-w-0 flex-1 flex-col justify-center p-6 pb-24 sm:p-10 sm:pb-24">{children}</div>
      </div>
    </div>
  );
}

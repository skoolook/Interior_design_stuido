import { SceneHeader } from "./page-scene";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-neutral-900 text-white hover:bg-neutral-700 disabled:bg-neutral-500",
    secondary: "border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
    ghost: "text-neutral-600 hover:bg-neutral-100",
  }[variant];
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center press gap-2 rounded-full px-5 py-2 text-sm font-medium disabled:cursor-not-allowed",
        styles,
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-neutral-800">{label}</span>
      {children}
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

// Defaults written as [:where(&)] carry no specificity, so a className can override them.
const inputClass =
  "block [:where(&)]:w-full rounded-xl border border-neutral-300 bg-white [:where(&)]:px-3.5 [:where(&)]:py-2.5 [:where(&)]:text-sm text-neutral-900 outline-none transition-[border-color,box-shadow] placeholder:text-neutral-500 hover:border-neutral-400 focus:border-neutral-900 focus:ring-4 focus:ring-neutral-900/10";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={cx(inputClass, "chevron", props.className)} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={cx(inputClass, props.className)} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-3xl border [:where(&)]:border-black/5 [:where(&)]:bg-white [:where(&)]:p-6 shadow-card", className)} {...props} />;
}

export function Alert({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={cx(
        "rounded-xl px-4 py-3 text-sm",
        kind === "error" ? "bg-red-50 text-red-800" : "bg-neutral-200/70 text-neutral-900",
      )}
    >
      {children}
    </p>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <SceneHeader>
      <h1 className="text-balance text-[2.6rem] font-medium leading-[1.02] tracking-[-0.04em] md:text-6xl"><bdi>{title}</bdi></h1>
      {description && <p className="mt-3 max-w-2xl text-pretty md:text-lg">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
    </SceneHeader>
  );
}

/** Fitwise's sign: an arch in two pieces, ivory and brass on terracotta, cut to fit each other. */
export const FitwiseMark = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 48 48" className={cx("shrink-0", className)}>
    <rect width="48" height="48" rx="13" fill="#ab4727" />
    <path d="M10.5 38V22.5C10.5 16.5 18.5 15 23.2 8.5V18.5H28V28H23.2V38Z" fill="#fff6ea" />
    <path d="M24.8 8.5C29.5 15 37.5 16.5 37.5 22.5V38H24.8V29.6H29.6V16.9H24.8Z" fill="#f6c77c" />
  </svg>
);

/** The studio's own logo, or its first letters when it hasn't added one. */
export function StudioMark({ studio, className }: { studio: { name: string; logoUrl?: string | null }; className?: string }) {
  if (!studio.logoUrl || !/^\/photo\/[0-9a-f-]{36}$/.test(studio.logoUrl)) return <Monogram name={studio.name} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- a small stored picture
  return <span className={cx("grid shrink-0 place-items-center overflow-hidden rounded-[28%] border border-black/5 bg-[#fff] p-[3px]", className)}><img src={studio.logoUrl} alt="" className="h-full w-full object-contain" /></span>;
}

/** The studio's own sign: its first letters on its own colour. */
export function Monogram({ name, className }: { name: string; className?: string }) {
  const words = name.split(/[^\p{L}\d]+/u).filter(Boolean);
  return <span aria-hidden className={cx("monogram grid shrink-0 place-items-center rounded-[28%] font-semibold text-[#fff]", className)}>{(words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "F").slice(0, 2)).toUpperCase()}</span>;
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold tracking-tight text-neutral-900", className)}>
      <FitwiseMark className="h-9 w-9" />
      Fitwise
    </span>
  );
}

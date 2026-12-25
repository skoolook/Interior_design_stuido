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
      <h1 className="text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-neutral-900 md:text-5xl">{title}</h1>
      {description && <p className="mt-3 max-w-2xl text-pretty text-neutral-700 md:text-lg">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
    </SceneHeader>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold tracking-tight text-neutral-900", className)}>
      <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-neutral-900 text-[13px] text-white">Fw</span>
      Fitwise
    </span>
  );
}

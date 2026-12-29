"use client";
import { createContext, use, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { Select } from "./ui";

export type Choice = [value: string, label: string];
const Lists = createContext<Record<string, Choice[]>>({});
const never = () => () => {};

/** The long lists of choices on a page, such as everyone in the company. Sent once, however many forms use them. */
export function Choices({ lists, children }: { lists: Record<string, Choice[]>; children: ReactNode }) {
  return <Lists value={lists}>{children}</Lists>;
}

/** A choice from one of those lists. The page arrives with only the chosen one in it, and the rest is filled in on the phone. */
export function Pick({ from, none, not, defaultValue = "", ...props }: Omit<ComponentProps<"select">, "children" | "defaultValue"> & { from: string; none?: string; not?: string; defaultValue?: string }) {
  const all = use(Lists)[from] ?? [], ready = useSyncExternalStore(never, () => true, () => false);
  const rows = ready ? all.filter(([v]) => v !== not) : all.filter(([v]) => v === defaultValue);
  return (
    <Select {...props} defaultValue={defaultValue}>
      {none != null && <option value="">{none}</option>}
      {rows.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </Select>
  );
}

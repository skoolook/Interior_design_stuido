/// <reference types="react/experimental" />
import { ViewTransition, type ReactNode } from "react";

/** One thing that stays in view while the page around it changes: it grows from the card into the page. */
export const Morph = ({ name, children }: { name: string; children: ReactNode }) => <ViewTransition name={name} share="morph" default="none">{children}</ViewTransition>;
/** Pages glide into each other. Refreshes in place stay still. */
export const PageGlide = ({ children }: { children: ReactNode }) => <ViewTransition enter="page" exit="page" update="none" default="none">{children}</ViewTransition>;

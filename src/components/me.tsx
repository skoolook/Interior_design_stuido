"use client";

import { createContext, useContext } from "react";

/** Who is signed in, for forms that can be kept on the phone. */
export const Me = createContext<string | null>(null);
export const useMe = () => useContext(Me);

/** Whether an address stays in this app. Browsers drop tabs and line breaks and read "\" as "/", so "/⇥/other.site" would leave it. */
export const isInside = (path: string) => /^\/(?!\/)[^\\\u0000-\u0020]*$/.test(path);

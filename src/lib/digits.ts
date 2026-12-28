/** Numbers typed on an Arabic, Persian or Urdu keyboard, as 0 to 9, with a point and commas. */
export const western = (s: string) =>
  s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/\u066b/g, ".").replace(/\u066c/g, ",");

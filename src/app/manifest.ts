import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fitwise",
    short_name: "Fitwise",
    description: "The back office for interior design and fit-out studios.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f5f5f7",
    theme_color: "#f5f5f7",
    shortcuts: [
      { name: "One by one", url: "/focus" },
      { name: "Add a lead", url: "/leads/new" },
    ],
    // Share a chat from WhatsApp and it opens as a new lead, filled in.
    share_target: { action: "/leads/new", method: "get", params: { title: "title", text: "text", url: "url" } },
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

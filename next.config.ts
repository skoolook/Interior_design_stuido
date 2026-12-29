import { hkdfSync } from "node:crypto";
import type { NextConfig } from "next";

// Next.js names every server action with this key, and makes a new key for every build. A page that was open
// during an update then couldn't save any more. A key that stays the same keeps those names. It is made one way
// from the session password, so it says nothing about it.
const secret = process.env.SESSION_PASSWORD;
if (secret && !process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY) process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY = Buffer.from(hkdfSync("sha256", secret, "", "fitwise server actions", 32)).toString("base64");

const dev = process.env.NODE_ENV === "development";

// Scripts and styles stay 'unsafe-inline' because Next.js inlines both, and a
// nonce would force every page to render dynamically.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  // The 3D viewer reads textures out of the model it has just opened.
  "connect-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Somebody on the last version gets the new one with their next click.
  deploymentId: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12),
  // Room for one 25 MB 3D model plus its form fields. Each action checks its own, smaller limit.
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // Supplier and invitation links hold a private token, so never pass the address on or cache the page.
      ...["/rfq/:token", "/po/:token", "/invite/:token", "/reset/:token", "/job/:token", "/job/:token/notice/:id", "/options/:token", "/enquire/:token/sheet", "/quote/:token", "/invoice/:token", "/credit/:token", "/safety/:token", "/room/:token", "/trip/:token", "/visit/:token", "/enquire/:token", "/supplier/:token", "/market/orders/:token"].map((source) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

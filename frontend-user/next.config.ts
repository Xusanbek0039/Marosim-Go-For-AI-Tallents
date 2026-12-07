import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * PANEL_EXPORT=1 (`npm run build:panel`): a static export that Django serves itself on
 * userlogin.marosimgo.uz — one cPanel deploy with the API, same origin, no Node.js. Django then answers
 * /api/v1 and /media directly, so the proxy route handlers and proxy.ts are left out of the build
 * (only .tsx files count as pages) and Django sends the security headers (backend/config/panel.py).
 * Otherwise (dev / a Node host) the route handlers proxy /api/v1 and /media to BACKEND_URL.
 */
const isExport = process.env.PANEL_EXPORT === "1";
// One-domain path mode (backend PANEL_PATHS): the export lives under a prefix, e.g. marosim-itc-host.uz/studio/.
const basePath = isExport ? (process.env.PANEL_BASE_PATH ?? "") : "";

const DECART = "https://api.decart.ai wss://api.decart.ai https://*.decart.ai wss://*.decart.ai";

// Same-origin only: /api/v1 and /media are proxied to Django server-side.
const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval': the live try-on body tracker (MediaPipe) is WebAssembly, served from /mediapipe/.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // AI Fashion Studio: WebRTC signalling to Decart (api.decart.ai; media servers lk.decart.ai / *.lkc.decart.ai,
  // per docs.platform.decart.ai/integrations/network-requirements). SDK telemetry is turned off.
  `connect-src 'self' ${DECART}${isDev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  ...(basePath ? { basePath, env: { NEXT_PUBLIC_BASE_PATH: basePath } } : {}),
  allowedDevOrigins: ["127.0.0.1"],
  ...(isExport ? { output: "export" as const, images: { unoptimized: true }, pageExtensions: ["tsx"] } : {}),
  // Django URLs end with "/": never let Next strip it before proxying.
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  ...(isExport ? {} : { headers }),
};

async function headers() {
  return [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        // Camera: only this origin, only for the live try-on (asked when the user opens it).
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
  ];
}

export default nextConfig;

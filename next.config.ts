import createNextIntlPlugin from "next-intl/plugin";

// shortcut: 'unsafe-inline' for script/style because pages are static (no per-request nonce) and
// Next inlines hydration scripts; maplibre/motion set inline styles. Upgrade: nonce via proxy.ts + dynamic rendering.
// LLM and every other upstream are called server-side only, so connect-src needs just the tile host.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://upload.wikimedia.org",
  "font-src 'self' data:",
  "connect-src 'self' https://tiles.openfreemap.org",
  "worker-src 'self' blob:",
  "child-src blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

export default createNextIntlPlugin("./i18n/request.ts")({
  // Chỉ image Docker cần standalone; Vercel tự đóng gói.
  output: process.env.DOCKER_BUILD ? "standalone" : undefined,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  // Route replay đọc data/replays/*.json bằng fs: phải đưa vào bundle Vercel.
  outputFileTracingIncludes: {
    "/api/replay/[id]": ["./data/replays/**"],
    // Ảnh OG đọc font đóng gói bằng fs.
    "/[locale]/trip/[id]/opengraph-image": ["./assets/fonts/**"],
    // web_digest đọc data/web-digests/*.json khi Upstash trống hoặc hết hạn.
    "/api/chat": ["./data/web-digests/**"],
  },
});

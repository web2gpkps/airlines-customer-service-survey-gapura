import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// 'unsafe-inline' dibutuhkan skrip inline bawaan Next.js tanpa nonce; sisanya dikunci ke origin sendiri.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  serverExternalPackages: ["google-auth-library", "exceljs", "jspdf", "jspdf-autotable"],
  poweredByHeader: false,
  // Metadata (link manifest) harus tertulis di <head> sejak awal. Secara bawaan Next mengalirkannya di <body> untuk browser biasa,
  // dan Chrome hanya membaca <link rel="manifest"> di <head>: akibatnya tombol pasang (pintasan laptop) tidak pernah muncul. JANGAN dibalik.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      // Service worker tidak boleh di-cache browser/CDN supaya pembaruan langsung dipakai; cakupan seluruh situs.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(isProd
            ? [
                { key: "Content-Security-Policy", value: csp },
                { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;

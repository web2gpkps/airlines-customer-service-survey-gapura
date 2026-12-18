import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Foto evidence dialihkan ke tautan bertanda tangan Supabase Storage: hanya origin proyek ini yang diizinkan untuk gambar.
const supabaseOrigin = (() => {
  try {
    return process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL.trim()).origin : "";
  } catch {
    return "";
  }
})();

// 'unsafe-inline' dibutuhkan skrip inline bawaan Next.js tanpa nonce; sisanya dikunci ke origin sendiri.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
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
  // Logo untuk PDF/Word dibaca dari public/ lewat fs. Di Vercel folder public tidak ikut paket fungsi kecuali dilacak di sini;
  // tanpa ini dokumen terbuat tanpa logo di production. JANGAN dihapus.
  outputFileTracingIncludes: {
    "/api/tindak-lanjut/case/**": ["./public/logo-gapura.png"],
    "/api/export": ["./public/logo-gapura.png"],
    "/api/cabang-export/**": ["./public/logo-gapura.png"],
  },
  // Metadata (link manifest) harus tertulis di <head> sejak awal. Secara bawaan Next mengalirkannya di <body> untuk browser biasa,
  // dan Chrome hanya membaca <link rel="manifest"> di <head>: akibatnya tombol pasang (pintasan laptop) tidak pernah muncul. JANGAN dibalik.
  htmlLimitedBots: /.*/,
  // Unggah balasan cabang (Excel + evidence) lewat server action; batas badan permintaan Vercel 4,5 MB, jadi 4 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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

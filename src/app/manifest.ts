import type { MetadataRoute } from "next";

/** Manifest PWA: dipasang lewat Chrome/Edge di laptop, hasilnya pintasan di desktop/menu Start yang membuka dashboard dalam jendela sendiri. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Airline Customer CSS Survey",
    short_name: "CSS Airline",
    description: "Dashboard index kepuasan pelanggan maskapai, PT Gapura Angkasa",
    lang: "id",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

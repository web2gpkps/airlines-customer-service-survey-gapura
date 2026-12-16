// Service worker CSS Airline. Sengaja minimal: syarat agar Chrome/Edge menawarkan pemasangan aplikasi di laptop.
// Tidak ada yang disimpan (cache): data survei bersifat privat dan harus selalu segar dari server.
// Pindah halaman selalu ke jaringan; bila gagal, tampil pesan singkat. Semua permintaan lain tidak disentuh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(
      () =>
        new Response("<!doctype html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>Offline</title><body style=\"font-family:system-ui;padding:3rem;text-align:center\"><h1>Tidak ada koneksi internet</h1><p>Sambungkan internet lalu muat ulang halaman.</p>", {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    ),
  );
});

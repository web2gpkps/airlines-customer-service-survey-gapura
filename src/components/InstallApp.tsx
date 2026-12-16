"use client";

import { useEffect, useState } from "react";

const SNOOZE_KEY = "css.install-snoozed";
const SNOOZE_MS = 14 * 24 * 3600_000;

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
declare global {
  interface Window {
    __installPrompt?: InstallEvent | null;
  }
}

const snoozed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) ?? 0) < SNOOZE_MS;
  } catch {
    return false;
  }
};
const standalone = () => window.matchMedia("(display-mode: standalone)").matches;
/** Laptop/PC: penunjuk berupa mouse. HP dan tablet tidak diajak (fitur ini khusus pintasan di laptop). */
const isDesktop = () => !window.matchMedia("(pointer: coarse)").matches;

/**
 * Pintasan laptop. Mendaftarkan service worker (hanya build production) dan menampilkan tombol "Install App" bila
 * Chrome/Edge sudah memberi dialog pasang bawaan (disimpan skrip kecil di layout ke `window.__installPrompt`).
 * Sekali klik memanggil dialog bawaan; setelah dipasang, ikon muncul di desktop/menu Start dan dashboard terbuka
 * dalam jendela sendiri. Tombol x menyembunyikannya 14 hari. Tidak muncul di Safari/Firefox, HP, atau aplikasi yang sudah terpasang.
 */
export function InstallApp() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }

    if (standalone() || snoozed() || !isDesktop()) return;
    const show = () => {
      if (window.__installPrompt) setOpen(true);
    };
    const onDone = () => setOpen(false);
    show(); // dialog bisa tiba sebelum React siap
    window.addEventListener("css:installable", show);
    window.addEventListener("appinstalled", onDone);
    return () => {
      window.removeEventListener("css:installable", show);
      window.removeEventListener("appinstalled", onDone);
    };
  }, []);

  if (!open) return null;

  const install = async () => {
    const ev = window.__installPrompt;
    if (!ev) return setOpen(false);
    window.__installPrompt = null; // dialog hanya boleh dipanggil sekali per kejadian
    try {
      await ev.prompt();
      await ev.userChoice;
    } catch {
      /* browser menolak menampilkan dialog */
    }
    setOpen(false);
  };
  const dismiss = () => {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      /* mode privat: muncul lagi di kunjungan berikut */
    }
    setOpen(false);
  };

  return (
    <div
      role="group"
      aria-label="Pasang aplikasi di laptop"
      className="fixed bottom-6 right-6 z-40 flex items-stretch rounded-full bg-brand text-white shadow-lg print:hidden"
    >
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-l-full px-4 text-sm font-semibold hover:bg-brand-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lime"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="5" width="16" height="11" rx="1.5" />
          <path d="M2 20h20" />
        </svg>
        Install App
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Sembunyikan ajakan pasang aplikasi"
        className="inline-flex min-w-10 cursor-pointer items-center justify-center rounded-r-full pr-1 opacity-90 hover:bg-brand-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lime"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}

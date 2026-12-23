/**
 * Mode pratinjau lokal: PRATINJAU_ATURAN=1. Hanya berlaku di `next dev`; di build produksi selalu mati.
 * Tracker dan Apresiasi ditampilkan seolah aturan baru sudah diterapkan (dihitung di memori), dan semua tulisan ditolak.
 */
export const pratinjauAktif = (): boolean => process.env.PRATINJAU_ATURAN?.trim() === "1" && process.env.NODE_ENV !== "production";

export const PESAN_PRATINJAU = "Mode pratinjau lokal: tidak ada yang disimpan.";

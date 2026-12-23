/**
 * Penerapan aturan 3 kategori pada data lama. Dipakai pratinjau lokal (di memori) dan skrip migrasi, supaya keduanya sama.
 * - Case yang sudah ada: hanya kategorinya yang dinilai ulang.
 * - Case yang menurut aturan baru Apresiasi (keputusan pemilik): yang belum dikerjakan dikeluarkan dari tracker ke
 *   Apresiasi; yang sudah disentuh siapa pun tetap di tracker sebagai riwayat. Kalau ragu, tetap di tracker.
 * - Jawaban di daftar Apresiasi yang menurut aturan baru harus ditindaklanjuti: dipindah, tenggat dari tanggal dipindah.
 */
import type { Candidate } from "./candidates";
import { isAutoTarget } from "./supabase-transport";
import { heldForScreening, toNewRow } from "./sync";
import type { NewRow } from "./tracker";
import { COL, COLS, LEGACY_CLASSES, TARGET_DAYS, type FollowupItem, type Priority } from "./types";

/** Tanda bahwa sebuah baris sudah disentuh orang (null = belum dikerjakan). Dinilai dari isi sel mentah. */
export function tandaSudahDikerjakan(cells: unknown[]): string | null {
  const teks = (name: (typeof COLS)[number]) => String(cells[COL[name]] ?? "").trim();
  const status = teks("Status");
  if (status && status !== "Dalam pemantauan") return `status ${status}`;
  if (teks("Tindakan Follow Up")) return "ada remarks";
  if (teks("Riwayat Perubahan")) return "ada riwayat perubahan";
  if (teks("Link Evidence")) return "ada evidence";
  if (teks("Tanggal Selesai")) return "ada tanggal selesai";
  if (!["", "false"].includes(teks("Pelanggan Dihubungi").toLowerCase())) return "ada tanda pelanggan dihubungi";
  if (!["", "sistem"].includes(teks("Diubah Oleh").toLowerCase())) return "diubah orang";
  if (teks("Catatan Sinkron")) return "ada catatan";
  const pic = teks("PIC").toLowerCase();
  if (pic && pic !== `cabang ${teks("Bandara")}`.toLowerCase()) return "PIC diisi sendiri";
  if (teks("Target Selesai") && !isAutoTarget(cells as (string | number | boolean)[])) return "target diisi sendiri";
  const awal = teks("Klasifikasi Sistem");
  if ((LEGACY_CLASSES as readonly string[]).includes(awal) && awal !== teks("Klasifikasi")) return "klasifikasi beda dari bacaan sistem";
  if (cells.slice(COLS.length).some((v) => String(v ?? "").trim())) return "ada isian di luar kolom tracker";
  return null;
}

/**
 * Pilah case yang menurut aturan baru Apresiasi: keluar (belum dikerjakan) atau ditahan (beserta alasannya).
 * idPaket = semua ID yang pernah masuk paket cabang, termasuk paket yang sudah dihapus.
 */
export function pilahApresiasi(
  snap: { items: FollowupItem[]; cells: Map<number, unknown[]> },
  candidates: Candidate[],
  idPaket: Set<string>,
): { keluar: FollowupItem[]; ditahan: Map<string, string> } {
  const byId = new Map(candidates.map((c) => [c.responseId, c]));
  const jumlah = new Map<string, number>();
  for (const it of snap.items) jumlah.set(it.id, (jumlah.get(it.id) ?? 0) + 1);
  const keluar: FollowupItem[] = [];
  const ditahan = new Map<string, string>();
  for (const it of snap.items) {
    const c = byId.get(it.responseId);
    if (!c || c.classification.klass !== null) continue;
    const alasan = idPaket.has(it.id)
      ? "masuk paket cabang"
      : (jumlah.get(it.id) ?? 0) > 1
        ? "ID ganda"
        : tandaSudahDikerjakan(snap.cells.get(it.row) ?? []);
    if (alasan) ditahan.set(it.id, alasan);
    else keluar.push(it);
  }
  return { keluar, ditahan };
}

export function labelBaru(items: FollowupItem[], candidates: Candidate[]): Map<string, string> {
  const byId = new Map(candidates.map((c) => [c.responseId, c]));
  const out = new Map<string, string>();
  for (const it of items) {
    const klass = byId.get(it.responseId)?.classification.klass;
    if (klass && klass !== it.klass) out.set(it.id, klass);
  }
  return out;
}

export function barisPindahan(items: FollowupItem[], candidates: Candidate[], hariIni: string): NewRow[] {
  const tracked = new Set(items.map((i) => i.responseId));
  return candidates
    .filter((c) => c.date && heldForScreening(c) && !tracked.has(c.responseId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
    .map((c) => {
      const row = toNewRow(c);
      const target = new Date(Date.parse(`${hariIni}T00:00:00Z`) + TARGET_DAYS[row.priority as Priority] * 86_400_000).toISOString().slice(0, 10);
      return { ...row, target, note: `Dipindahkan dari Apresiasi (aturan 3 kategori) ${hariIni}.` };
    });
}

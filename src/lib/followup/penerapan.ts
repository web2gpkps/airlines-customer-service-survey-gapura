/**
 * Penerapan aturan 3 kategori pada data lama. Dipakai pratinjau lokal (di memori) dan skrip migrasi, supaya keduanya sama.
 * - Case yang sudah ada: hanya kategorinya yang dinilai ulang. Yang menurut aturan baru Apresiasi dibiarkan (keputusan pemilik).
 * - Jawaban di daftar Apresiasi yang menurut aturan baru harus ditindaklanjuti: dipindah, tenggat dari tanggal dipindah.
 */
import type { Candidate } from "./candidates";
import { heldForScreening, toNewRow } from "./sync";
import type { NewRow } from "./tracker";
import { TARGET_DAYS, type FollowupItem, type Priority } from "./types";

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

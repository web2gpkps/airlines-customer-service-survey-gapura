import { getDashboardData } from "../sheets";
import { appreciationSummary, buildCandidates } from "./candidates";
import { heldForScreening, lastSync, syncDisabled } from "./sync";
import { barisPindahan, labelBaru, pilahApresiasi } from "./penerapan";
import { pratinjauAktif } from "./pratinjau";
import type { PackageSummary } from "./package-core";
import { listSummaries } from "./package-service";
import { readPackages } from "./package-store";
import { parseRow, readTracker, rowValues, todayWib } from "./tracker";
import type { AppreciationItem, FollowupItem } from "./types";

export interface FollowupView {
  items: FollowupItem[];
  appreciation: AppreciationItem[];
  /** Paket laporan cabang yang sudah dibuat (tab Per Cabang). */
  packages: PackageSummary[];
  /** Jawaban yang perlu ditindaklanjuti tetapi belum masuk sheet (menunggu sinkronisasi berikutnya). */
  pending: number;
  syncedAt: number | null;
  syncError: string | null;
  syncDisabled: boolean;
  version: string;
  generatedAt: number;
  /** Pratinjau lokal aturan baru: dihitung di memori, tidak ada yang disimpan. */
  pratinjau: boolean;
}

/** Hash FNV-1a sederhana untuk ETag. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * forCabang: akses cabang tidak menerima daftar apresiasi (jawaban penumpang yang tidak perlu tindak lanjut).
 * station: akses cabang hanya menerima case dan paket stasiun yang dipilihnya (disaring di server).
 */
export async function loadView(opts: { forCabang?: boolean; station?: string } = {}): Promise<FollowupView> {
  const [data, snap, allPackages] = await Promise.all([
    getDashboardData(),
    readTracker(),
    // Paket adalah fitur tambahan: gangguan membaca tab Paket tidak boleh menjatuhkan seluruh halaman.
    listSummaries().catch((err) => {
      console.error("Gagal membaca paket laporan:", err);
      return [] as PackageSummary[];
    }),
  ]);
  const candidates = buildCandidates(data);
  const pratinjau = pratinjauAktif();
  let semua = snap.items;
  if (pratinjau) {
    const label = labelBaru(snap.items, candidates);
    const pindah = barisPindahan(snap.items, candidates, todayWib()).map((r, i) => parseRow(snap.nextRow + i, rowValues(r)));
    // Daftar paket gagal dibaca = tidak ada yang dikeluarkan (kalau ragu, tetap di tracker).
    const paket = await readPackages().catch(() => null);
    const keluar = new Set(paket ? pilahApresiasi(snap, candidates, new Set(paket.packages.flatMap((p) => p.ids))).keluar.map((i) => i.id) : []);
    semua = [...snap.items.filter((i) => !keluar.has(i.id)).map((i) => ({ ...i, klass: label.get(i.id) ?? i.klass })), ...pindah];
  }
  const tracked = new Set(semua.filter((i) => i.responseId).map((i) => i.responseId));

  const appreciation: AppreciationItem[] = [];
  let pending = 0;
  for (const c of candidates) {
    if (tracked.has(c.responseId)) continue;
    if (c.classification.needsFollowup && !heldForScreening(c)) {
      pending++;
      continue;
    }
    appreciation.push({
      responseId: c.responseId,
      date: c.date,
      station: c.station,
      summary: appreciationSummary(data, c.responseId),
      nps: c.nps,
      index: c.index,
      suggested: c.classification.klass ?? undefined,
    });
  }
  appreciation.sort((a, b) => b.date.localeCompare(a.date));
  if (opts.forCabang) {
    appreciation.length = 0;
    pending = 0;
  }

  // Riwayat perubahan hanya dimuat saat satu item dibuka, bukan di daftar.
  const items = semua.filter((i) => !opts.station || i.station === opts.station).map((i) => ({ ...i, history: "" }));
  const packages = opts.station ? allPackages.filter((p) => p.station === opts.station) : allPackages;
  const sync = lastSync();
  return {
    items,
    appreciation,
    packages,
    pending,
    syncedAt: sync?.ran ? sync.at : null,
    syncError: sync?.error ?? null,
    syncDisabled: syncDisabled(),
    version: fnv(items.map((i) => `${i.id}${i.updatedAt}${i.status}${i.pic}${i.action}${i.target}${i.done}${i.klass}${i.priority}${i.category}${i.evidence.length}`).join("|") + `|${appreciation.length}|${pending}|` + packages.map((p) => `${p.code}${p.marks}${p.lastUploadAt}`).join(",")),
    generatedAt: Date.now(),
    pratinjau,
  };
}

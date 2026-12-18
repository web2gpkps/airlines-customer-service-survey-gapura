import { getDashboardData } from "../sheets";
import { appreciationSummary, buildCandidates } from "./candidates";
import { lastSync, syncDisabled } from "./sync";
import type { PackageSummary } from "./package-core";
import { listSummaries } from "./package-service";
import { readTracker } from "./tracker";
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
  const tracked = new Set(snap.items.filter((i) => i.responseId).map((i) => i.responseId));

  const appreciation: AppreciationItem[] = [];
  let pending = 0;
  for (const c of buildCandidates(data)) {
    if (tracked.has(c.responseId)) continue;
    if (c.classification.needsFollowup) {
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
    });
  }
  appreciation.sort((a, b) => b.date.localeCompare(a.date));
  if (opts.forCabang) {
    appreciation.length = 0;
    pending = 0;
  }

  // Riwayat perubahan hanya dimuat saat satu item dibuka, bukan di daftar.
  const items = snap.items.filter((i) => !opts.station || i.station === opts.station).map((i) => ({ ...i, history: "" }));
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
  };
}

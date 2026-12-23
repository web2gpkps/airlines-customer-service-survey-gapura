// Terapkan aturan 3 kategori pada data lama:
//   1. SEMUA case yang sudah ada (label lama maupun baru, termasuk yang pernah diubah manual): hanya kolom Klasifikasi yang diubah;
//   2. jawaban di Apresiasi yang lolos aturan baru: dipindah ke tracker, tenggat dihitung dari tanggal dipindah.
// Tulisan masuk ke Supabase; Google Sheet diperbarui cermin yang sudah berjalan di produksi.
//
// Pratinjau (hanya baca, bawaan):
//   node --experimental-strip-types --env-file=.env.local --import ./scripts/ts-resolve.mjs scripts/migrasi-kategori.mjs
// Tulis (hanya setelah kode baru terpasang di produksi dan ada perintah; backup dibuat lebih dulu):
//   ... scripts/migrasi-kategori.mjs --tulis --konfirmasi=UBAH-KATEGORI
// Batalkan (pakai folder hasil mode tulis):
//   ... scripts/migrasi-kategori.mjs --batalkan=<folder> --konfirmasi=UBAH-KATEGORI
//
// SCREENING_BEFORE (YYYY-MM-DD) harus sama dengan yang dipakai di produksi.
// Hasil (memuat komentar penumpang, jangan dibagikan atau di-commit): .data/migrasi-kategori/<waktu>/
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildCandidates } from "../src/lib/followup/candidates.ts";
import { barisPindahan, labelBaru } from "../src/lib/followup/penerapan.ts";
import { screeningBefore } from "../src/lib/followup/sync.ts";
import { supabaseConfigured } from "../src/lib/followup/supabase-transport.ts";
import { appendRows, call, readTracker, todayWib, writeCells } from "../src/lib/followup/tracker.ts";
import { COLS } from "../src/lib/followup/types.ts";
import { parseSegment } from "../src/lib/sheets.ts";
import { SEGMENT_META } from "../src/lib/survey-config.ts";
import { readSurveyRows } from "../src/lib/survey-db.ts";

/** Teks yang diawali = + - @ tidak boleh menjadi rumus saat CSV dibuka di Excel. */
const cell = (v) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const csv = (file, header, rows) => writeFileSync(file, "\uFEFF" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), "utf8");
const count = (list) => list.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
const chunks = async (list, size, fn) => {
  for (let i = 0; i < list.length; i += size) await fn(list.slice(i, i + size));
};

/** Pengaman: tanpa izin tulis, permintaan yang bisa mengubah data ditolak di tingkat jaringan. */
async function denganPenjaga(bolehTulis, fn) {
  if (!supabaseConfigured()) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY belum diisi.");
  const asli = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const u = String(url);
    const baca = (init?.method ?? "GET") === "GET" || /\/rpc\/(tk_read|sv_read)$/.test(u);
    if (!baca && !(bolehTulis && /\/rpc\/tk_apply$/.test(u))) throw new Error(`Permintaan tulis ditolak: ${new URL(u).pathname}`);
    return asli(url, init);
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = asli;
  }
}

export const jalankan = ({ tulis = false, keluaran }) =>
  denganPenjaga(tulis, async () => {
    if (process.env.SCREENING_BEFORE?.trim() && !screeningBefore()) throw new Error("SCREENING_BEFORE bukan tanggal sah (YYYY-MM-DD).");
    const copy = await readSurveyRows(SEGMENT_META.airline.sheet);
    if (!copy) throw new Error("Salinan data survei di Database kosong.");
    const segment = parseSegment("airline", copy.rows);
    const candidates = buildCandidates({ fetchedAt: "", segments: { airline: segment } });
    const byId = new Map(candidates.map((c) => [c.responseId, c]));
    const comments = new Map(segment.responses.map((r) => [r.id, [r.comments.improve, r.comments.suggestion].filter(Boolean).join(" | ")]));
    const snap = await readTracker({ fresh: true });
    const label = labelBaru(snap.items, candidates);

    const rows = snap.items.map((it) => {
      const c = byId.get(it.responseId);
      const usulan = c ? (c.classification.klass ?? "Apresiasi") : "";
      const manual = it.history.includes("· Klasifikasi:") || it.note.includes("Ditandai manual");
      let aksi = "ubah";
      if (!c) aksi = "lewati: jawaban survei tidak ditemukan";
      else if (usulan === "Apresiasi") aksi = "putuskan pemilik: menurut aturan baru Apresiasi";
      else if (!label.has(it.id)) aksi = "tetap: label sudah sesuai";
      return { it, c, usulan, manual, aksi };
    });

    mkdirSync(keluaran, { recursive: true });
    csv(
      path.join(keluaran, "pratinjau.csv"),
      ["ID", "Status", "Label lama", "Label usulan", "Pernah diubah manual", "Tindakan", "Skor rekomendasi", "Butir ≤3", "Komentar"],
      rows.map(({ it, c, usulan, manual, aksi }) => [it.id, it.status, it.klass, usulan, manual ? "Ya" : "", aksi, c?.nps ?? "", c?.lowCount ?? "", comments.get(it.responseId) ?? ""]),
    );

    const pindah = barisPindahan(snap.items, candidates, todayWib());
    csv(
      path.join(keluaran, "pindah-dari-apresiasi.csv"),
      ["ID", "Tanggal survei", "Bandara", "Komentar", "Skor rekomendasi", "Butir ≤3", "Kategori", "Prioritas", "Tenggat"],
      pindah.map((r) => {
        const c = byId.get(r.id.replace(/^AIR-/, ""));
        return [r.id, r.date, r.station, comments.get(c?.responseId) ?? "", r.nps ?? "", c?.lowCount ?? "", r.klass, r.priority, r.target];
      }),
    );

    const ubah = rows.filter((r) => r.aksi === "ubah");
    let ditulis = 0;
    let dipindah = 0;
    if (tulis && (ubah.length || pindah.length)) {
      const range = encodeURIComponent("'" + (process.env.TRACKER_TAB?.trim() || "B2C") + "'!A1:X");
      const backup = await call(`/values:batchGet?ranges=${range}&valueRenderOption=UNFORMATTED_VALUE`);
      writeFileSync(path.join(keluaran, "backup-tracker.json"), JSON.stringify(backup), "utf8");
      // Daftar rencana disimpan SEBELUM menulis, supaya bisa dibatalkan walau berhenti di tengah jalan.
      writeFileSync(
        path.join(keluaran, "daftar-perubahan.json"),
        JSON.stringify({ diubah: ubah.map((r) => ({ id: r.it.id, lama: r.it.klass, baru: r.usulan })), dipindah: pindah.map((r) => r.id) }, null, 2),
        "utf8",
      );
      await chunks(ubah.map((r) => ({ row: r.it.row, col: "Klasifikasi", value: r.usulan })), 400, writeCells);
      ditulis = ubah.length;
      await chunks(pindah, 150, appendRows);
      dipindah = pindah.length;
    }

    return {
      mode: tulis ? "TULIS" : "pratinjau (hanya baca)",
      jumlahCase: rows.length,
      labelLama: count(rows.map((r) => r.it.klass)),
      labelUsulan: count(rows.map((r) => r.usulan || "(tidak ditemukan)")),
      tindakan: count(rows.map((r) => r.aksi)),
      pernahDiubahManual: rows.filter((r) => r.manual).length,
      pindahDariApresiasi: count(pindah.map((r) => r.klass)),
      ditulis,
      dipindah,
      keluaran,
    };
  });

/**
 * Kembalikan hasil mode tulis. Label dikembalikan bila masih sama dengan yang ditulis skrip. Case pindahan dikosongkan
 * hanya bila belum disentuh siapa pun; yang sudah dikerjakan dibiarkan dan dilaporkan.
 */
export const batalkan = ({ folder }) =>
  denganPenjaga(true, async () => {
    const daftar = JSON.parse(readFileSync(path.join(folder, "daftar-perubahan.json"), "utf8"));
    const snap = await readTracker({ fresh: true });
    const byId = new Map(snap.items.map((i) => [i.id, i]));
    const writes = [];
    let labelKembali = 0;
    for (const d of daftar.diubah) {
      const it = byId.get(d.id);
      if (it?.klass !== d.baru) continue;
      writes.push({ row: it.row, col: "Klasifikasi", value: d.lama });
      labelKembali++;
    }
    let dikosongkan = 0;
    const sudahDikerjakan = [];
    for (const id of daftar.dipindah) {
      const it = byId.get(id);
      if (!it) continue;
      const utuh = it.note.startsWith("Dipindahkan dari Apresiasi") && it.status === "Dalam pemantauan" && it.updatedBy === "Sistem" && !it.history && !it.action && !it.evidence;
      if (!utuh) {
        sudahDikerjakan.push(id);
        continue;
      }
      for (const col of COLS) writes.push({ row: it.row, col, value: "" });
      dikosongkan++;
    }
    await chunks(writes, 400, writeCells);
    return { labelKembali, dikosongkan, sudahDikerjakan };
  });

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const tulis = args.includes("--tulis");
  const folder = args.find((a) => a.startsWith("--batalkan="))?.slice("--batalkan=".length);
  if ((tulis || folder) && !args.includes("--konfirmasi=UBAH-KATEGORI")) {
    console.error("Mode tulis/batalkan perlu --konfirmasi=UBAH-KATEGORI. Tidak ada yang diubah.");
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  console.log(
    folder
      ? await batalkan({ folder: path.resolve(folder) })
      : await jalankan({ tulis, keluaran: path.resolve(".data/migrasi-kategori", stamp) }),
  );
}

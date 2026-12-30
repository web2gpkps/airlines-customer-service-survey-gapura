/** Aturan evidence yang dipakai bersama oleh browser (pemilihan berkas) dan server (pemeriksaan ulang). */

export type EvidenceGroup = "dokumen" | "gambar" | "ppt" | "excel";

export const EVIDENCE_GROUPS: Record<EvidenceGroup, { label: string; exts: string[] }> = {
  dokumen: { label: "Dokumen", exts: ["pdf", "doc", "docx", "txt", "rtf", "odt"] },
  gambar: { label: "Gambar", exts: ["jpg", "jpeg", "png", "gif", "webp", "heic"] },
  ppt: { label: "PPT", exts: ["ppt", "pptx"] },
  excel: { label: "Excel", exts: ["xls", "xlsx", "csv"] },
};

// Per berkas, sesudah dikecilkan di browser. Hemat kuota Supabase (1 GB) dan di bawah batas badan permintaan Vercel (4,5 MB).
export const EVIDENCE_MAX_BYTES = 3 * 1024 * 1024;
export const EVIDENCE_MAX_FILES = 3; // per simpan
/** Berkas mentah yang masih boleh dipilih sebelum dikecilkan (foto ponsel sering 5 sampai 12 MB). */
export const EVIDENCE_RAW_MAX_BYTES = 25 * 1024 * 1024;
export const EVIDENCE_TITLE_MAX = 100;

// Evidence yang ikut balasan paket cabang: satu kali kirim, jadi dibatasi lebih ketat supaya tidak ditolak server
// (badan permintaan Vercel 4,5 MB; `serverActions.bodySizeLimit` = 4mb di next.config.ts).
export const PACKAGE_EVIDENCE_MAX_FILES = 3;
export const PACKAGE_EVIDENCE_FILE_BYTES = 3 * 1024 * 1024;
export const PACKAGE_EVIDENCE_TOTAL_BYTES = 3.5 * 1024 * 1024;
/** Jenis berkas evidence paket: foto, PDF, Word, Excel, PowerPoint (teks TXT dan CSV tidak diterima). */
export const PACKAGE_EVIDENCE_EXTS: string[] = Object.values(EVIDENCE_GROUPS).flatMap((g) => g.exts).filter((e) => e !== "txt" && e !== "csv");

export const ALL_EVIDENCE_EXTS: string[] = Object.values(EVIDENCE_GROUPS).flatMap((g) => g.exts);

export const extOf = (name: string): string => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

export const groupOfExt = (ext: string): EvidenceGroup | null =>
  (Object.entries(EVIDENCE_GROUPS).find(([, g]) => g.exts.includes(ext))?.[0] as EvidenceGroup | undefined) ?? null;

/** Untuk atribut `accept`: semua jenis sekaligus; jenis tiap berkas dikenali dari ekstensinya. */
export const EVIDENCE_ACCEPT: string = ALL_EVIDENCE_EXTS.map((e) => `.${e}`).join(",");

/** Daftar jenis untuk petunjuk dan pesan penolakan. */
export const EVIDENCE_TYPES_TEXT = "foto (JPG, PNG, GIF, WEBP, HEIC), PDF, Word, Excel, PowerPoint, TXT, RTF, ODT, atau CSV";

/** Sama, untuk evidence paket (`PACKAGE_EVIDENCE_EXTS`). */
export const PACKAGE_EVIDENCE_TYPES_TEXT = "foto (JPG, PNG, GIF, WEBP, HEIC), PDF, Word, Excel, PowerPoint, RTF, atau ODT";

export const unsupportedText = (name: string, types: string): string => `${name}: jenis berkas tidak didukung. Gunakan ${types}.`;

export const formatBytes = (n: number): string =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${Number((n / 1024 / 1024).toFixed(1))} MB`;

/** Nama berkas di Drive: ID, tanggal survei, bandara, judul dari pengguna (dipisah garis bawah). */
export function evidenceFileName(parts: { id: string; date: string; station: string; title: string; ext: string }): string {
  const clean = (s: string) =>
    [...s]
      .filter((ch) => ch.charCodeAt(0) >= 32 && !'\\/:*?"<>|'.includes(ch))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const base = [parts.id, parts.date, clean(parts.station) || "-", clean(parts.title)].join("_");
  return `${base.slice(0, 180)}.${parts.ext}`;
}

/** Alasan sebuah berkas ditolak sebelum dikecilkan, atau null bila boleh. Server memeriksa ulang jenis, isi, dan ukurannya. */
export function evidenceRefusal(file: { name: string; size: number }): string | null {
  if (!groupOfExt(extOf(file.name))) return unsupportedText(file.name, EVIDENCE_TYPES_TEXT);
  if (file.size === 0) return `${file.name}: berkas kosong.`;
  if (file.size > EVIDENCE_RAW_MAX_BYTES) return `${file.name}: ukuran melebihi ${formatBytes(EVIDENCE_RAW_MAX_BYTES)}.`;
  return null;
}

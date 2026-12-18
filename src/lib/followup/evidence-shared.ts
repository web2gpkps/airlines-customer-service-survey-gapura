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

export const acceptFor = (group: EvidenceGroup): string => EVIDENCE_GROUPS[group].exts.map((e) => `.${e}`).join(",");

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

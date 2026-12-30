/** Aturan evidence yang dipakai bersama oleh browser (pemilihan berkas) dan server (pemeriksaan ulang). */

export type EvidenceGroup = "dokumen" | "gambar" | "ppt" | "excel";

/** Satu-satunya daftar jenis yang boleh diunggah, untuk case dan paket. */
export const EVIDENCE_EXTS = ["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx"];

/** Untuk ikon dan foto. Memuat juga jenis yang tidak bisa diunggah lagi, supaya berkas lama tetap tampil seperti semula. */
const GROUP_EXTS: Record<EvidenceGroup, string[]> = {
  dokumen: ["pdf", "doc", "docx", "txt", "rtf", "odt"],
  gambar: ["jpg", "jpeg", "png", "gif", "webp", "heic"],
  ppt: ["ppt", "pptx"],
  excel: ["xls", "xlsx", "csv"],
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

export const extOf = (name: string): string => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

export const groupOfExt = (ext: string): EvidenceGroup | null =>
  (Object.entries(GROUP_EXTS).find(([, exts]) => exts.includes(ext))?.[0] as EvidenceGroup | undefined) ?? null;

/** Untuk atribut `accept`. */
export const EVIDENCE_ACCEPT: string = EVIDENCE_EXTS.map((e) => `.${e}`).join(",");

/** Pesan penolakan; pemanggil menambahkan nama berkas di depannya. */
export const UNSUPPORTED_TEXT = "Jenis berkas tidak didukung. Gunakan PDF, JPG, PNG, Word, atau Excel.";
export const MISMATCH_TEXT = "Isi berkas tidak sesuai dengan jenisnya. Gunakan PDF, JPG, PNG, Word, atau Excel.";

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const SIGNATURE: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46],
  png: [0x89, 0x50, 0x4e, 0x47],
  jpg: [0xff, 0xd8, 0xff],
  jpeg: [0xff, 0xd8, 0xff],
  doc: OLE,
  xls: OLE,
  docx: ZIP,
  xlsx: ZIP,
};

/** Cek tanda tangan di awal berkas supaya ekstensi tidak sekadar ganti nama (mis. .html dinamai .pdf). */
export const signatureOk = (ext: string, b: Uint8Array): boolean => b.length >= 8 && (SIGNATURE[ext]?.every((v, i) => b[i] === v) ?? false);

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
  if (!EVIDENCE_EXTS.includes(extOf(file.name))) return `${file.name}: ${UNSUPPORTED_TEXT}`;
  if (file.size === 0) return `${file.name}: berkas kosong.`;
  if (file.size > EVIDENCE_RAW_MAX_BYTES) return `${file.name}: ukuran melebihi ${formatBytes(EVIDENCE_RAW_MAX_BYTES)}.`;
  return null;
}

/** `evidenceRefusal` ditambah tanda tangan isinya, supaya berkas yang hanya diganti ekstensinya tidak ikut dikecilkan menjadi JPG. */
export async function evidenceFileRefusal(file: File): Promise<string | null> {
  const refusal = evidenceRefusal(file);
  if (refusal) return refusal;
  const ext = extOf(file.name);
  const head = await file.slice(0, 8).arrayBuffer().then((b) => new Uint8Array(b), () => null);
  if (!head) return `${file.name}: berkas tidak bisa dibaca.`;
  // PNG yang bernama .jpg (atau sebaliknya) dibiarkan lewat: foto besar dikodekan ulang, sisanya diputuskan server.
  const ok = groupOfExt(ext) === "gambar" ? signatureOk("jpg", head) || signatureOk("png", head) : signatureOk(ext, head);
  return ok ? null : `${file.name}: ${MISMATCH_TEXT}`;
}

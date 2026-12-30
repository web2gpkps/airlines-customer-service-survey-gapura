/**
 * Unggah evidence ke Google Drive memakai akun Google pemilik (bukan service account), lewat Google Apps Script
 * Web App yang berjalan sebagai pemilik akun dan hanya mau menulis ke satu folder tetap. Server dashboard
 * mengirim berkas (base64) beserta token rahasia; Apps Script membalas tautan berkas.
 *
 * Env: EVIDENCE_UPLOAD_URL (alamat Web App) dan EVIDENCE_UPLOAD_TOKEN (token rahasia). Panduan: integrations/apps-script-evidence-upload.gs
 */
import { PESAN_PRATINJAU, pratinjauAktif } from "./pratinjau";
import { EVIDENCE_EXTS, EVIDENCE_MAX_BYTES, extOf, formatBytes, signatureOk, UNSUPPORTED_TEXT } from "./evidence-shared";

export const evidenceConfigured = (): boolean =>
  Boolean(process.env.EVIDENCE_UPLOAD_URL?.trim() && (process.env.EVIDENCE_UPLOAD_TOKEN?.trim().length ?? 0) >= 24);

/** Bagian wajib tiap jenis OOXML; zip sembarang (pptx, odt, jar, arsip lain) yang dinamai .docx ditolak. */
const OOXML_MAIN: Record<string, RegExp> = {
  docx: /^word\/document\d*\.xml$/i,
  xlsx: /^xl\/workbook\.xml$/i,
};
const OOXML_MAX_ENTRIES = 3000;

/** Stream wajib di berkas Office lama; berkas OLE lain (ppt, msi, msg) yang dinamai .doc ditolak. */
const OLE_MAIN: Record<string, string[]> = { doc: ["WordDocument"], xls: ["Workbook", "Book"] };

/** Nama semua stream di daftar isi berkas OLE (MS-CFB). Kosong bila strukturnya rusak. */
function oleStreams(b: Uint8Array): Set<string> {
  const names = new Set<string>();
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 512) return names;
  const shift = v.getUint16(30, true);
  if (shift !== 9 && shift !== 12) return names;
  const size = 1 << shift;
  const at = (sector: number) => (sector + 1) * size;
  const perFat = size / 4;
  let sector = v.getUint32(48, true);
  // Paling banyak satu putaran per sektor: rantai yang berputar tidak menggantung.
  for (let left = Math.floor(b.length / size); left > 0; left--) {
    for (let e = at(sector); e < at(sector) + size && e + 128 <= b.length; e += 128) {
      const len = v.getUint16(e + 64, true);
      if (b[e + 66] !== 2 || len < 2 || len > 64) continue; // 2 = stream
      names.add(String.fromCharCode(...Array.from({ length: len / 2 - 1 }, (_, i) => v.getUint16(e + i * 2, true))));
    }
    // 109 sektor FAT pertama tercatat di kepala berkas; itu cukup untuk hampir 7 MB, di atas batas 3 MB.
    const fatIndex = Math.floor(sector / perFat);
    if (fatIndex >= 109) break;
    const next = at(v.getUint32(76 + fatIndex * 4, true)) + (sector % perFat) * 4;
    if (next + 4 > b.length) break;
    sector = v.getUint32(next, true);
  }
  return names;
}

/**
 * Pemeriksaan isi lengkap: tanda tangan berkas, lalu untuk docx/xlsx daftar isi zip-nya dan untuk doc/xls daftar isi OLE-nya
 * (isinya sendiri tidak diurai). docx/xlsx harus memuat [Content_Types].xml dan bagian utama jenisnya, tanpa makro (.docm/.xlsm yang diganti nama).
 */
export async function contentOk(ext: string, b: Uint8Array): Promise<boolean> {
  if (!signatureOk(ext, b)) return false;
  const streams = OLE_MAIN[ext];
  if (streams) {
    const names = oleStreams(b);
    return streams.some((n) => names.has(n));
  }
  const main = OOXML_MAIN[ext];
  if (!main) return true;
  try {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(b);
    const names = Object.keys(zip.files);
    return names.length <= OOXML_MAX_ENTRIES && names.includes("[Content_Types].xml") && names.some((n) => main.test(n)) && !names.some((n) => /vbaProject\.bin$/i.test(n));
  } catch {
    return false;
  }
}

export function validateFile(file: { name: string; size: number }): string | null {
  const ext = extOf(file.name);
  if (!EVIDENCE_EXTS.includes(ext)) return UNSUPPORTED_TEXT;
  if (file.size <= 0) return "Berkas kosong.";
  if (file.size > EVIDENCE_MAX_BYTES) return `Ukuran berkas melebihi ${formatBytes(EVIDENCE_MAX_BYTES)}.`;
  return null;
}

/** Memuat juga jenis yang tidak bisa diunggah lagi: berkas lama masih bisa disalin ke Drive. */
export const MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
};

export interface UploadedFile {
  url: string;
  name: string;
}

/** Kirim satu berkas ke Drive. Melempar galat berpesan jelas bila gagal. */
export async function uploadToDrive(fileName: string, bytes: Uint8Array): Promise<UploadedFile> {
  if (pratinjauAktif()) throw new Error(PESAN_PRATINJAU);
  if (!evidenceConfigured()) throw new Error("Penyimpanan evidence belum tersambung ke Database.");
  const ext = extOf(fileName);
  let res: Response;
  try {
    res = await fetch(process.env.EVIDENCE_UPLOAD_URL!.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        token: process.env.EVIDENCE_UPLOAD_TOKEN!.trim(),
        fileName,
        mimeType: MIME[ext] ?? "application/octet-stream",
        dataBase64: Buffer.from(bytes).toString("base64"),
      }),
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error("Database tidak merespons.");
  }
  if (!res.ok) throw new Error(`Database menolak unggahan (${res.status}).`);
  let out: { ok?: boolean; url?: string; name?: string; error?: string };
  try {
    out = await res.json();
  } catch {
    throw new Error("Balasan Database tidak dikenali.");
  }
  if (!out.ok || !out.url || !/^https:\/\/(drive|docs)\.google\.com\//.test(out.url)) throw new Error(out.error || "Unggahan ke Database gagal.");
  return { url: out.url, name: out.name ?? fileName };
}

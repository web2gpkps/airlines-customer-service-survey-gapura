import { OTHER_SECTION, SECTION_CATALOG } from "../survey-config";
import { HARI_PRIORITAS, KATEGORI, REKOMENDASI_RENDAH_MAKS, SKOR_RENDAH_MAKS } from "./baca-teks";

/** Standar minimum index CSS Airline. Dipakai menentukan bagian dan ringkasan; tidak memicu tindak lanjut sendiri. */
export const FOLLOWUP_KPI = 4.5;
export const LOW_ITEM_MAX = SKOR_RENDAH_MAKS;
export const DETRACTOR_MAX = REKOMENDASI_RENDAH_MAKS;

export const STATUSES = ["Dalam pemantauan", "Dalam proses", "Selesai", "Tidak perlu tindak lanjut"] as const;
export type Status = (typeof STATUSES)[number];
export const CLOSED_STATUSES: readonly Status[] = ["Selesai", "Tidak perlu tindak lanjut"];

export const PRIORITIES = ["Tinggi", "Sedang", "Rendah"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Batas waktu penyelesaian sejak tanggal survei; sama dengan rumus kolom Target Selesai di sheet. */
export const TARGET_DAYS: Record<Priority, number> = HARI_PRIORITAS;

/** Klasifikasi yang dipakai sistem (urutan = urutan penilaian). */
export const CLASSES = KATEGORI;
export type FollowupClass = (typeof CLASSES)[number];
/** Nama klasifikasi pada baris lama. Tetap sah dibaca dan difilter sampai data lama dipindahkan. */
export const LEGACY_CLASSES = [
  "Pengalaman Kendala",
  "Indikasi Kendala",
  "Saran + Skor Rendah",
  "Skor Rendah",
  "Skor Rekomendasi Rendah",
  "Saran + Rekomendasi Rendah",
] as const;
export const ALL_CLASSES: string[] = [...CLASSES, ...LEGACY_CLASSES];
/** Pilihan filter: tiga kategori, ditambah label lama yang masih ada di data. */
export const filterClasses = (items: { klass: string }[]): string[] =>
  ALL_CLASSES.filter((k) => (CLASSES as readonly string[]).includes(k) || items.some((i) => i.klass === k));

/** Rumus Target Selesai milik sistem untuk satu baris sheet. */
export const targetFormula = (row: number): string => `=B${row}+IF(E${row}="Tinggi",3,IF(E${row}="Rendah",30,14))`;

/** Pembacaan sistem untuk jawaban yang tidak perlu ditindaklanjuti. Ditampilkan di tab Apresiasi, belum masuk sheet. */
export const APPRECIATION = "Apresiasi";

/**
 * Kategori isu = bagian kuesioner, sama dengan "Index per bagian layanan" di dashboard (Check-in & Dokumen,
 * Boarding Gate, dst.), ditambah "Lainnya".
 */
export const CATEGORIES: string[] = [...SECTION_CATALOG.airline.map((s) => s.short), OTHER_SECTION.short];
export type Category = string;

/** Bagian yang menampung keluhan di teks (penanganan delay, pembatalan, dan kendala). */
export const KENDALA_CATEGORY = "Delay, Pembatalan & Kendala Lain";

/** Format evidence di sheet: satu baris per berkas, "Judul | https://tautan". */
export const EVIDENCE_SEP = " | ";
export interface EvidenceEntry {
  title: string;
  url: string;
}
/** Tautan evidence yang sah: Google Drive (lama / salinan) atau berkas di penyimpanan aplikasi (/api/tindak-lanjut/evidence/f/<id>.<ext>). */
export const EVIDENCE_FILE_PATH = /\/api\/tindak-lanjut\/evidence\/f\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([a-z0-9]{2,5})$/;
const EVIDENCE_URL = /^(https:\/\/(drive|docs)\.google\.com\/|(https?:\/\/[^\s/]+)?\/api\/tindak-lanjut\/evidence\/f\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$)/;
export function parseEvidence(cell: string): EvidenceEntry[] {
  return cell
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const i = line.lastIndexOf(EVIDENCE_SEP);
      const url = i >= 0 ? line.slice(i + EVIDENCE_SEP.length).trim() : "";
      return EVIDENCE_URL.test(url) ? [{ title: line.slice(0, i).trim(), url }] : [];
    });
}

/** "cabang" = pemegang link akses cabang: hanya menambah remarks, status On Progress/Closed, dan evidence (tanpa data penumpang). */
export type Role = "admin" | "manager" | "viewer" | "cabang";
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", manager: "Management", viewer: "Lihat saja", cabang: "Cabang" };
export const canEdit = (role: Role | null): role is "admin" | "manager" => role === "admin" || role === "manager";
/** Boleh membalas (remarks + evidence): Management/Admin dan Cabang. */
export const canReply = (role: Role | null): role is "admin" | "manager" | "cabang" => canEdit(role) || role === "cabang";

/** ID baris tracker = awalan + Submission ID survei, sehingga setiap baris selalu tertaut ke respons aslinya. */
export const ID_PREFIX = "AIR-";
export const ID_PATTERN = /^AIR-[A-Za-z0-9_-]{1,40}$/;
export const responseIdOf = (id: string): string => (id.startsWith(ID_PREFIX) ? id.slice(ID_PREFIX.length) : "");

/** Satu baris tracker. Tidak memuat data pribadi responden; itu diambil terpisah saat detail dibuka. */
export interface FollowupItem {
  id: string; // mis. AIR-7Xy1RWZ
  row: number; // nomor baris di sheet (1-based)
  responseId: string; // Submission ID di sheet survei
  date: string; // YYYY-MM-DD
  station: string;
  klass: string;
  priority: string;
  category: string;
  summary: string; // versi ringkas
  quote: string; // kutipan asli yang ikut tersimpan di sheet (boleh kosong)
  status: Status;
  pic: string;
  action: string;
  target: string; // YYYY-MM-DD
  done: string; // YYYY-MM-DD
  contacted: boolean;
  nps: number | null;
  lowItems: string;
  airline: string;
  route: string; // "Rute • Tujuan perjalanan"
  flight: string; // nomor penerbangan & tanggal
  systemClass: string;
  updatedBy: string;
  updatedAt: string;
  history: string;
  note: string;
  /** Tautan evidence yang sudah diunggah ke Drive, satu baris per berkas ("Judul | tautan"). */
  evidence: string;
}

/** Jawaban survei yang sistem nilai tidak perlu ditindaklanjuti (apresiasi). Belum ada di sheet tracker. */
export interface AppreciationItem {
  responseId: string;
  date: string;
  station: string;
  summary: string;
  nps: number | null;
  index: number | null;
  /** Jawaban lama yang menurut aturan baru perlu ditindaklanjuti; menunggu persetujuan pemilik. */
  suggested?: string;
}

/**
 * Kolom sheet tracker. A sampai R sudah ada sejak sheet dibuat; S sampai X ditambahkan oleh sistem.
 * Nama kolom di sini sama persis dengan baris judul (baris 2) di sheet.
 */
export const COLS = [
  "ID / Submission ID",
  "Tanggal Survei",
  "Bandara",
  "Klasifikasi",
  "Prioritas",
  "Kategori Isu",
  "Ringkasan Feedback",
  "Status",
  "PIC",
  "Tindakan Follow Up",
  "Target Selesai",
  "Tanggal Selesai",
  "Pelanggan Dihubungi",
  "Skor Rekomendasi (0–10)",
  "Butir Skor ≤ 3",
  "Maskapai",
  "Rute / Jenis Penerbangan / Tujuan",
  "Nomor Penerbangan & Tanggal",
  "Klasifikasi Sistem",
  "Diubah Oleh",
  "Terakhir Diubah",
  "Riwayat Perubahan",
  "Catatan Sinkron",
  "Link Evidence",
] as const;
export const COL = Object.fromEntries(COLS.map((c, i) => [c, i])) as Record<(typeof COLS)[number], number>;
/** Kolom pertama yang ditambahkan sistem, dan huruf kolom terakhir tabel. */
export const FIRST_SYSTEM_COL = COL["Klasifikasi Sistem"];
export const LAST_COL_LETTER = "X";

export const QUOTE_MARK = "\nPernyataan asli:";

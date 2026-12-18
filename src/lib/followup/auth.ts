/**
 * Akses menu Tindak Lanjut: tiga tingkat.
 * - admin   : FOLLOWUP_ADMIN_PASSWORD (akses penuh)
 * - manager : FOLLOWUP_MANAGER_PASSWORD, boleh mengisi dan mengubah
 * - viewer  : FOLLOWUP_VIEWER_PASSWORD, hanya melihat
 *
 * Sesi menu memakai cookie sendiri yang ditandatangani dengan kunci turunan, sehingga cookie ini tidak pernah sah
 * sebagai sesi admin dashboard (dan sebaliknya). Kunci turunan memuat ketiga password: mengganti salah satunya
 * membatalkan semua sesi menu yang aktif.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { agathaPassword } from "../auth";
import { authSecret, readSession, signSession } from "../session";
import { getLink, isBranchLink, isExpired } from "../share-store";
import { ROLE_LABEL, canEdit, canReply, type Role } from "./types";

export const FOLLOWUP_COOKIE = "airline_tindak_lanjut";
export const FOLLOWUP_SESSION_MS = 12 * 60 * 60 * 1000;
/** Akun pribadi Bu Agatha (peran Management): sesi 30 hari. Nama ini ikut tercatat di kolom "Diubah Oleh". */
export const AGATHA_NAME = "Bu Agatha";
export const AGATHA_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/** Sesi Cabang: cookie sendiri, hanya sah selama link akses cabang asalnya masih aktif (dicek ulang tiap permintaan). */
export const CABANG_COOKIE = "airline_cabang_tl";
export const CABANG_SESSION_MS = 12 * 60 * 60 * 1000;
export const STATION_PATTERN = /^[A-Z0-9]{3}$/;
const cabangSecret = (): string | null => {
  const s = authSecret();
  return s ? `${s}|cabang-tindak-lanjut` : null;
};

/** Password menu. Yang sama dengan DASHBOARD_PASSWORD diabaikan: password dashboard tidak pernah membuka menu ini. */
export function menuPasswords(): { admin?: string; manager?: string; viewer?: string; agatha?: string } {
  const dashboardPw = process.env.DASHBOARD_PASSWORD;
  const pick = (value: string | undefined) => (value && value !== dashboardPw ? value : undefined);
  return {
    admin: pick(process.env.FOLLOWUP_ADMIN_PASSWORD),
    manager: pick(process.env.FOLLOWUP_MANAGER_PASSWORD),
    viewer: pick(process.env.FOLLOWUP_VIEWER_PASSWORD),
    // Harus berbeda dari semua password lain (diperiksa di agathaPassword), supaya satu password tidak bisa bermakna dua akun.
    agatha: agathaPassword() ?? undefined,
  };
}

export const followupSecret = (): string | null => {
  const s = authSecret();
  const p = menuPasswords();
  if (!s || !(p.admin || p.manager || p.viewer || p.agatha)) return null;
  // Ganti salah satu password = semua sesi menu keluar. Bagian akhir (agatha) hanya ditambahkan bila diisi, supaya
  // sesi yang sudah ada tidak terputus saat akun ini belum dipakai.
  return `${s}|tindak-lanjut|${p.admin ?? ""}|${p.manager ?? ""}|${p.viewer ?? ""}${p.agatha ? `|agatha|${p.agatha}` : ""}`;
};

async function readMenuSession() {
  const secret = followupSecret();
  if (!secret) return null;
  return readSession<{ exp: number; role?: string; name?: string }>((await cookies()).get(FOLLOWUP_COOKIE)?.value, secret);
}

/** Memasang cookie sesi menu untuk Bu Agatha (Management, 30 hari). Dipakai login menu dan login dashboard. */
export async function setAgathaMenuCookie(): Promise<void> {
  const secret = followupSecret();
  if (!secret) return;
  (await cookies()).set(FOLLOWUP_COOKIE, await signSession({ exp: Date.now() + AGATHA_SESSION_MS, role: "manager", name: AGATHA_NAME }, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AGATHA_SESSION_MS / 1000,
  });
}

/** Keluar dari dashboard: bila sesi menu yang terbuka milik Bu Agatha, ikut ditutup (sesinya 30 hari, jangan tertinggal). */
export async function clearAgathaMenuCookie(): Promise<void> {
  const session = await readMenuSession();
  if (session?.name === AGATHA_NAME) (await cookies()).delete(FOLLOWUP_COOKIE);
}

/** Nama pelaku untuk kolom "Diubah Oleh": nama akun pribadi bila ada, "Cabang XXX" untuk akses cabang, selain itu nama peran. */
export async function actorLabel(role: Role): Promise<string> {
  if (role === "cabang") {
    const station = await getCabangStation();
    return station ? `Cabang ${station}` : ROLE_LABEL.cabang;
  }
  const session = await readMenuSession();
  return session?.name === AGATHA_NAME && role === "manager" ? AGATHA_NAME : ROLE_LABEL[role];
}

/** Memulai sesi Cabang untuk link dan stasiun yang sudah divalidasi pemanggil. Kode link dan stasiun ikut di cookie (stasiun dikunci: satu sesi, satu cabang). */
export async function startCabangSession(kode: string, station: string): Promise<boolean> {
  if (!STATION_PATTERN.test(station)) return false;
  const secret = cabangSecret();
  if (!secret) return false;
  (await cookies()).set(CABANG_COOKIE, await signSession({ exp: Date.now() + CABANG_SESSION_MS, role: "cabang", kode, station }, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CABANG_SESSION_MS / 1000,
  });
  return true;
}

export async function clearCabangSession(): Promise<void> {
  (await cookies()).delete(CABANG_COOKIE);
}

/**
 * Kode link untuk sesi Cabang yang masih sah, atau null. Link dibaca ulang dari penyimpanan tiap kali, jadi
 * "Putus" atau kedaluwarsa menutup akses cabang saat itu juga. Gangguan penyimpanan = tertutup.
 */
export async function getCabangSession(): Promise<{ kode: string; station: string } | null> {
  const secret = cabangSecret();
  if (!secret) return null;
  const session = await readSession<{ exp: number; role?: string; kode?: string; station?: string }>((await cookies()).get(CABANG_COOKIE)?.value, secret);
  // Sesi tanpa stasiun (belum memilih cabang) tidak sah: pengguna harus memilih cabang lagi.
  if (session?.role !== "cabang" || typeof session.kode !== "string" || typeof session.station !== "string" || !STATION_PATTERN.test(session.station)) return null;
  try {
    const link = await getLink(session.kode);
    return link && isBranchLink(link) && !link.revokedAt && !isExpired(link) ? { kode: session.kode, station: session.station } : null;
  } catch {
    return null;
  }
}

export async function getCabangKode(): Promise<string | null> {
  return (await getCabangSession())?.kode ?? null;
}

/** Kode stasiun yang dipilih sesi Cabang (mis. "DPS"), atau null. Semua data Tindak Lanjut cabang dibatasi ke stasiun ini di server. */
export async function getCabangStation(): Promise<string | null> {
  return (await getCabangSession())?.station ?? null;
}

/** Peran diambil dari sesi menu ini, atau dari sesi Cabang bila tidak ada sesi menu. Sesi admin dashboard utama tidak otomatis membuka menu. */
export async function getRole(): Promise<Role | null> {
  const secret = followupSecret();
  if (secret) {
    const session = await readSession<{ exp: number; role?: string }>((await cookies()).get(FOLLOWUP_COOKIE)?.value, secret);
    if (session?.role === "admin" || session?.role === "manager" || session?.role === "viewer") return session.role;
  }
  return (await getCabangKode()) ? "cabang" : null;
}

/** Untuk halaman: tanpa sesi diarahkan ke halaman masuk. */
export async function requireRole(): Promise<Role> {
  const role = await getRole();
  if (!role) redirect("/tindak-lanjut/masuk");
  return role;
}

/** Untuk server action dan route: melempar galat bila tidak berhak mengubah data. */
export async function requireEditor(): Promise<"admin" | "manager"> {
  const role = await getRole();
  if (!canEdit(role)) throw new Error("Tidak berwenang mengubah data.");
  return role;
}

/** Untuk server action dan route balasan (remarks + evidence): Admin, Management, dan Cabang. */
export async function requireReplier(): Promise<"admin" | "manager" | "cabang"> {
  const role = await getRole();
  if (!canReply(role)) throw new Error("Tidak berwenang mengubah data.");
  return role;
}

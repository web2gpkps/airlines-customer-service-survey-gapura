import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "./auth";
import { menuPasswords } from "./followup/auth";
import { authSecret, readSession, safeEqual, signSession } from "./session";

/** Pemeriksaan sesi admin di sisi server (lapisan kedua di luar proxy). */
export async function isAdmin(): Promise<boolean> {
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function assertAdmin() {
  if (!(await isAdmin())) throw new Error("Tidak diizinkan.");
}

/** Sesi dashboard milik Bu Agatha (token berawalan "a."): sah dan belum kedaluwarsa. */
export async function isAgathaSession(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return Boolean(token?.startsWith("a.")) && (await verifySessionToken(token));
}

/**
 * Akses Bagikan dan Share Akses Cabang:
 * - denied: bukan admin, atau sesi Bu Agatha (tombolnya disembunyikan dan ditolak di server)
 * - locked: sesi admin dashboard, harus memasukkan PIN (sama dengan password admin Tindak Lanjut) dulu
 * - open  : PIN sudah dimasukkan dan masih berlaku
 */
export type ShareAccess = "denied" | "locked" | "open";

export const SHARE_UNLOCK_COOKIE = "css_share_unlock";
export const SHARE_UNLOCK_MS = 30 * 60_000;

/** Kunci memuat password admin Tindak Lanjut: mengganti password itu mengunci kembali semua sesi yang sudah terbuka. */
export function shareUnlockSecret(): string | null {
  const s = authSecret();
  const pin = menuPasswords().admin;
  return s && pin ? `${s}|share-unlock|${pin}` : null;
}

export async function shareAccess(): Promise<ShareAccess> {
  if (!(await isAdmin()) || (await isAgathaSession())) return "denied";
  const secret = shareUnlockSecret();
  if (!secret) return "locked";
  const session = await readSession<{ exp: number; scope?: string }>((await cookies()).get(SHARE_UNLOCK_COOKIE)?.value, secret);
  return session?.scope === "share" ? "open" : "locked";
}

export async function assertShare() {
  if ((await shareAccess()) !== "open") throw new Error("Tidak diizinkan.");
}

/** Memeriksa PIN dan memasang cookie buka-kunci. Pemanggil bertanggung jawab atas pembatas percobaan. */
export async function unlockShareWithPin(pin: string): Promise<boolean> {
  const secret = shareUnlockSecret();
  const expected = menuPasswords().admin;
  if (!secret || !expected || !(await isAdmin()) || (await isAgathaSession())) return false;
  if (!(await safeEqual(pin, expected))) return false;
  (await cookies()).set(SHARE_UNLOCK_COOKIE, await signSession({ exp: Date.now() + SHARE_UNLOCK_MS, scope: "share" }, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SHARE_UNLOCK_MS / 1000,
  });
  return true;
}

"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SHARE_UNLOCK_COOKIE, assertAdmin, assertShare, unlockShareWithPin } from "@/lib/admin";
import { clientIp, isGuessBlocked, recordMiss } from "@/lib/guess-limit";
import { clearAgathaMenuCookie } from "@/lib/followup/auth";
import { SESSION_COOKIE } from "@/lib/auth";
import { parseScope, scopeToSearch } from "@/lib/filters";
import { clearSheetCache } from "@/lib/sheets";
import { runSurveySync } from "@/lib/survey-sync";
import { createLink, deleteAllInactiveLinks, deleteInactiveLink, getLink, isBranchLink, listLinks, revokeLink, type ShareLink } from "@/lib/share-store";

export async function refreshData() {
  await assertAdmin();
  // Muat ulang minta salinan Supabase menyusul Google Sheet lebih dulu (jeda minimum 20 detik di Supabase, tidak pernah menulis ke Google).
  await runSurveySync({ kind: "hint" }).catch(() => {});
  clearSheetCache();
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  (await cookies()).delete(SHARE_UNLOCK_COOKIE);
  await clearAgathaMenuCookie();
  redirect("/login");
}

/** Membuat link pendek. Filter dinormalisasi ulang di server, jadi input mentah dari klien tidak dipercaya. */
export async function createShareLink(search: string): Promise<ShareLink> {
  await assertShare();
  return createLink(scopeToSearch(parseScope(new URLSearchParams(String(search).slice(0, 4000)))));
}

export async function listShareLinks(): Promise<ShareLink[]> {
  await assertShare();
  return listLinks("report");
}

export async function revokeShareLink(code: string): Promise<boolean> {
  await assertShare();
  const link = await getLink(String(code));
  if (!link || isBranchLink(link)) return false;
  return revokeLink(link.code);
}

/**
 * PIN untuk membuka Bagikan dan Share Akses Cabang (sama dengan password admin Tindak Lanjut). Hanya sesi admin dashboard
 * biasa; sesi Bu Agatha ditolak. Percobaan salah dibatasi per IP.
 */
export async function unlockShare(pin: string): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin();
  const ip = clientIp(await headers());
  if (isGuessBlocked(ip)) return { ok: false, error: "Terlalu banyak percobaan. Coba lagi dalam beberapa menit." };
  if (await unlockShareWithPin(String(pin ?? "").slice(0, 200))) return { ok: true };
  recordMiss(ip);
  return { ok: false, error: "PIN salah." };
}

const BRANCH_DAYS = [7, 30, 90, 0] as const;

/** Link akses cabang: berlaku untuk semua cabang. days = 0 berarti tanpa batas waktu. */
export async function createBranchLink(days: number): Promise<ShareLink> {
  await assertShare();
  if (!(BRANCH_DAYS as readonly number[]).includes(days)) throw new Error("Masa berlaku tidak valid.");
  const expiresAt = days ? new Date(Date.now() + days * 86_400_000).toISOString() : undefined;
  return createLink("", { kind: "cabang", expiresAt });
}

export async function listBranchLinks(): Promise<ShareLink[]> {
  await assertShare();
  return listLinks("cabang");
}

export async function revokeBranchLink(code: string): Promise<boolean> {
  await assertShare();
  const link = await getLink(String(code));
  if (!link || !isBranchLink(link)) return false;
  return revokeLink(link.code);
}

export async function deleteBranchLink(code: string): Promise<boolean> {
  await assertShare();
  return deleteInactiveLink(String(code), "cabang");
}

export async function deleteInactiveBranchLinks(): Promise<number> {
  await assertShare();
  return deleteAllInactiveLinks("cabang");
}

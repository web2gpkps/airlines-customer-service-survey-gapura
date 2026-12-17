"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { startCabangSession } from "@/lib/followup/auth";
import { clientIp, isGuessBlocked, recordMiss } from "@/lib/guess-limit";
import { CODE_PATTERN, getLink, isBranchLink, isExpired } from "@/lib/share-store";

/**
 * Tombol "Tindak Lanjut" di halaman cabang: memeriksa link, memasang sesi Cabang (cookie sendiri, 12 jam), lalu membuka
 * menu Tindak Lanjut. Sesi ini hanya sah selama link masih aktif; diputus atau kedaluwarsa = tertutup saat itu juga.
 */
export async function masukTindakLanjut(kode: string): Promise<void> {
  if (!CODE_PATTERN.test(String(kode))) redirect("/login");
  const back = `/cabang/${kode}`;

  const ip = clientIp(await headers());
  if (isGuessBlocked(ip)) redirect(back);

  let ok = false;
  try {
    const link = await getLink(kode);
    ok = Boolean(link && isBranchLink(link) && !link.revokedAt && !isExpired(link));
  } catch {
    ok = false;
  }
  if (!ok) {
    recordMiss(ip);
    redirect(back);
  }
  if (!(await startCabangSession(kode))) redirect(back);
  redirect("/tindak-lanjut");
}

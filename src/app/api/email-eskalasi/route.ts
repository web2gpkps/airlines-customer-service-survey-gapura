import { clientIp, isGuessBlocked, recordMiss } from "@/lib/guess-limit";
import { safeEqual } from "@/lib/session";
import { getDashboardData } from "@/lib/sheets";
import { bacaAktifSejak, CONTOH, daftarEmail, jawabanEmail, susunEmail, waktuTidakTerbaca } from "@/lib/followup/email-eskalasi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const balas = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Dipanggil Apps Script (integrations/apps-script-email-eskalasi.gs), dijaga EMAIL_ESKALASI_KEY (minimal 24 karakter).
 * Badan {} = daftar ID yang layak diemail; {"id":"..."} = judul dan HTML satu jawaban; {"contoh":true} = data karangan.
 * Hanya jawaban yang masuk setelah EMAIL_ESKALASI_AKTIF_SEJAK yang bisa diambil; kosong = tidak ada.
 */
export async function POST(request: Request) {
  const expected = process.env.EMAIL_ESKALASI_KEY?.trim();
  if (!expected || expected.length < 24) return balas({ error: "Email eskalasi belum dikonfigurasi." }, 503);

  const ip = clientIp(request.headers);
  if (isGuessBlocked(ip)) return balas({ error: "Terlalu banyak percobaan." }, 429);
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!given || !(await safeEqual(given, expected))) {
    recordMiss(ip);
    return balas({ error: "Tidak sah." }, 401);
  }

  const body = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown; contoh?: unknown };
  if (body.contoh === true) return balas(susunEmail(CONTOH));

  const aktifSejak = bacaAktifSejak(process.env.EMAIL_ESKALASI_AKTIF_SEJAK);
  if (aktifSejak === null) return balas({ aktif: false, ids: [] });

  try {
    const data = await getDashboardData();
    const ids = daftarEmail(data, aktifSejak);
    if (body.id === undefined) {
      const tanpaWaktu = waktuTidakTerbaca(data);
      if (tanpaWaktu.length) console.warn(`Email eskalasi: waktu masuk ${tanpaWaktu.length} jawaban tidak terbaca, dilewati (${tanpaWaktu.slice(0, 10).join(", ")}).`);
      return balas({ aktif: true, ids });
    }
    const jawaban = typeof body.id === "string" && ids.includes(body.id) ? jawabanEmail(data, body.id) : null;
    if (!jawaban) return balas({ error: "Tidak ada di daftar kirim." }, 404);
    return balas(susunEmail(jawaban));
  } catch (err) {
    console.error("Email eskalasi: gagal membaca data survei:", err instanceof Error ? err.message : err);
    return balas({ error: "Gagal membaca data." }, 500);
  }
}

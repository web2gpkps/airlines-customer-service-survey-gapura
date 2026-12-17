// Sesi admin: satu password dari environment, cookie bertanda tangan HMAC (tanpa database).
// Web Crypto dipakai supaya bisa dijalankan di proxy maupun di server action.

export const SESSION_COOKIE = "css_session";
export const SESSION_MAX_AGE_S = 8 * 60 * 60;
/** Akun pribadi Bu Agatha (FOLLOWUP_AGATHA_PASSWORD): sesi dashboard 30 hari. */
export const AGATHA_SESSION_MAX_AGE_S = 30 * 24 * 60 * 60;

const encoder = new TextEncoder();

/** Kunci penanda tangan ikut memuat password: mengganti password otomatis membatalkan semua sesi lama. */
function signingKey(): string | null {
  const secret = process.env.AUTH_SECRET;
  const password = process.env.DASHBOARD_PASSWORD;
  if (!secret || secret.length < 32 || !password) return null;
  return `${secret}:${password}`;
}

/**
 * Password akun Bu Agatha, atau null bila belum diisi / tidak sah. Harus berbeda dari DASHBOARD_PASSWORD dan dari
 * ketiga password menu Tindak Lanjut, supaya satu password tidak bisa bermakna dua akun.
 */
export function agathaPassword(): string | null {
  const v = process.env.FOLLOWUP_AGATHA_PASSWORD;
  if (!v) return null;
  const others = [process.env.DASHBOARD_PASSWORD, process.env.FOLLOWUP_ADMIN_PASSWORD, process.env.FOLLOWUP_MANAGER_PASSWORD, process.env.FOLLOWUP_VIEWER_PASSWORD];
  return others.includes(v) ? null : v;
}

/** Kunci terpisah untuk sesi Bu Agatha: memuat password Agatha, jadi mengganti password itu mengeluarkan sesinya. */
function agathaKey(): string | null {
  const secret = process.env.AUTH_SECRET;
  const pw = agathaPassword();
  if (!secret || secret.length < 32 || !pw || !process.env.DASHBOARD_PASSWORD) return null;
  return `${secret}:agatha:${pw}`;
}

/** False berarti login dimatikan dan semua halaman terkunci (gagal tertutup). */
export const authConfigured = () => signingKey() !== null;

async function hmacHex(key: string, data: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, encoder.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function passwordMatches(input: string): Promise<boolean> {
  const key = signingKey();
  if (!key) return false;
  // Dibandingkan lewat HMAC supaya panjang dan isi password tidak bocor lewat waktu respons.
  const [a, b] = await Promise.all([hmacHex(key, `pw:${input}`), hmacHex(key, `pw:${process.env.DASHBOARD_PASSWORD}`)]);
  return safeEqual(a, b);
}

export async function agathaMatches(input: string): Promise<boolean> {
  const key = agathaKey();
  const pw = agathaPassword();
  if (!key || !pw) return false;
  const [a, b] = await Promise.all([hmacHex(key, `pw:${input}`), hmacHex(key, `pw:${pw}`)]);
  return safeEqual(a, b);
}

/** Token sesi Bu Agatha berawalan "a." dan ditandatangani dengan kunci Agatha (bukan kunci admin). */
export async function createAgathaSessionToken(): Promise<string> {
  const key = agathaKey();
  if (!key) throw new Error("Akun Agatha belum dikonfigurasi.");
  const exp = Math.floor(Date.now() / 1000) + AGATHA_SESSION_MAX_AGE_S;
  return `a.${exp}.${await hmacHex(key, `session:a:${exp}`)}`;
}

export async function createSessionToken(): Promise<string> {
  const key = signingKey();
  if (!key) throw new Error("Auth belum dikonfigurasi.");
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_S;
  return `${exp}.${await hmacHex(key, `session:${exp}`)}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (token?.startsWith("a.")) {
    const aKey = agathaKey();
    const [, aExp, aSig, aExtra] = token.split(".");
    if (!aKey || !aExp || !aSig || aExtra !== undefined || !/^\d{1,12}$/.test(aExp)) return false;
    if (Number(aExp) < Math.floor(Date.now() / 1000)) return false;
    return safeEqual(aSig, await hmacHex(aKey, `session:a:${aExp}`));
  }
  const key = signingKey();
  if (!key || !token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d{1,12}$/.test(exp)) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  return safeEqual(sig, await hmacHex(key, `session:${exp}`));
}

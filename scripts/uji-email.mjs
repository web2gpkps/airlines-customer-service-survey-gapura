// Uji email eskalasi: aturan, templat, endpoint, dan Apps Script dengan layanan tiruan. Tidak ada email yang dikirim.
// Jalankan: node --experimental-strip-types --no-warnings --import ./scripts/ts-resolve.mjs scripts/uji-email.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import vm from "node:vm";

const src = new URL("../src/", import.meta.url).href;
register(`data:text/javascript,export const resolve = (s, c, next) => next(s.startsWith("@/") ? "${src}" + s.slice(2) + ".ts" : s, c);`);
const m = await import("../src/lib/followup/email-eskalasi.ts");

/* ---------- aturan ---------- */
assert.equal(m.bacaAktifSejak(undefined), null);
assert.equal(m.bacaAktifSejak("besok"), null);
assert.equal(m.bacaAktifSejak("2027-01-02T08:00:00"), null, "tanpa zona ditolak");
assert.equal(m.bacaAktifSejak("2027-01-02"), Date.parse("2027-01-01T17:00:00Z"));
const aktif = m.bacaAktifSejak("2027-01-02T08:00:00+07:00"); // = 01:00 UTC

const jwb = (id, submittedAt, o = {}) => ({ id, submittedAt, rowIndex: o.rowIndex ?? 0, airport: "( CGK ) - x", airline: "X", flight: "QG 123 2 Januari 2027", route: "CGK - DPS", scores: o.scores ?? [5, 5], comments: { best: "", improve: o.improve ?? "", suggestion: "" } });
const data = (responses) => ({ segments: { airline: { responses, rows: [["<script>alert(1)</script>", "08x", "a@b.c"]], headers: ["Nama Penumpang", "Nomor HP", "Email"], sections: [{ title: "Check-in", statements: [{ text: "Antrean" }, { text: "Petugas &amp; ramah" }] }] } } });
const d = data([
  jwb("baru2", "2027-01-02 03:00:00", { improve: "Toilet kotor" }),
  jwb("lama", "2027-01-02 00:59:59", { improve: "Toilet kotor" }),
  jwb("tanpaWaktu", "", { improve: "Toilet kotor" }),
  jwb("puji", "2027-01-02 02:00:00", { improve: "sudah bagus" }),
  jwb("baru1", "2027-01-02 02:00:00", { scores: [1, 2] }),
  jwb("airline-7", "2027-01-02 02:00:00", { improve: "Toilet kotor" }),
]);
assert.deepEqual(m.daftarEmail(d, aktif), ["baru1", "baru2"], "hanya layak, setelah aktivasi, paling lama dulu");
assert.deepEqual(m.daftarEmail(d, null), []);

// Sheet (FORMATTED_VALUE) bisa menulis jam UTC satu digit.
for (const t of ["2026-12-18 3:28:28", "2026-12-18 03:28:28", "2026-12-18T3:28:28", " 2026-12-18 3:28:28 "]) assert.equal(m.waktuMasuk(t), Date.parse("2026-12-18T03:28:28Z"), t);
assert.equal(m.waktuMasuk("2026-12-18 23:17:51"), Date.parse("2026-12-18T23:17:51Z"));
for (const t of ["", "2026-12-18", "18/12/2026 3:28:28", "2026-12-18 25:00:00", "2026-12-18 123:00:00"]) assert.ok(Number.isNaN(m.waktuMasuk(t)), t);
const satuDigit = data([jwb("pagi", "2027-01-02 3:28:28", { improve: "Toilet kotor" })]);
assert.deepEqual(m.daftarEmail(satuDigit, aktif), ["pagi"]);
assert.deepEqual(m.waktuTidakTerbaca(satuDigit), []);
assert.deepEqual(m.waktuTidakTerbaca(d), ["baris 2"]);

/* ---------- templat ---------- */
const surat = m.susunEmail(m.jawabanEmail(d, "baru1"));
assert.equal(surat.judul, "[CSS Airline B2C] CGK — 1.50");
assert.equal(m.susunEmail({ ...m.CONTOH, station: "DJB", csi: 3.75 }).judul, "[CSS Airline B2C] DJB — 3.75");
assert.equal(m.susunEmail({ ...m.CONTOH, station: "DJB", csi: null }).judul, "[CSS Airline B2C] DJB");
for (const t of ["Tidak ada komentar tertulis", ">1,50</b></td>", ">1,50</td>", "Check-in", ">CGK</div></td>", ">X Flight : QG-123, <span style=\"white-space:nowrap\">02-Jan-2027</span> | Rute: CGK-DPS</p>", '<p style="margin:0;font-size:11px;text-align:left;">Kepada Yth.<br>Manajemen PT Gapura Angkasa</p>']) assert.ok(surat.html.replaceAll("<wbr>", "").includes(t), t);
assert.ok(!surat.html.includes("<script>"), "data penumpang di-escape");
assert.ok(surat.html.includes(">Berikut kami informasikan bahwa telah diterimanya keluhan/kritik/saran/rating rendah dari responden <b>CSS Airline - B2C:</b></p>"), "kalimat pembuka");
assert.ok(surat.html.includes('<p style="margin:0;font-size:11px;text-align:left;">Berikut kami informasikan'), "kalimat pembuka rata kiri");
// Rating rendah: satu baris per area, rata-rata semua jawaban di area itu, tanpa teks pertanyaan.
for (const t of ["Mohon dapat ditindaklanjuti", "Hormat kami", "Kantor Cabang PT", "Maskapai:", "Penerbangan:"]) assert.ok(!surat.html.includes(t), "dihapus: " + t);
// Info penerbangan di bawah tabel; data kosong tidak meninggalkan label menggantung.
for (const [o, baris] of [[{ airline: "Citilink", flight: "QG 965", route: "DJB CGK" }, "Citilink Flight : QG-965 | Rute: DJB-CGK"], [{ airline: "", flight: "QG 965", route: "DJB CGK" }, "Flight : QG-965 | Rute: DJB-CGK"], [{ airline: "Citilink", flight: "-", route: "" }, "Citilink"]]) {
  const h = m.susunEmail({ ...m.CONTOH, masuk: "", station: "DJB", ...o }).html.replaceAll("<wbr>", "");
  assert.ok(h.includes(">DJB</div></td>") && new RegExp(`</table><p [^>]*>${baris.replace("|", "\\|")}</p>`).test(h), baris);
}
assert.match(m.susunEmail({ ...m.CONTOH, station: "", airline: "", flight: "", route: "-", masuk: "" }).html, />-<\/div><\/td>.*<\/table><p [^>]*>&nbsp;<\/p>/);
// Teks panjang tanpa spasi harus bisa patah walau klien email membuang style (wbr).
const panjang = m.susunEmail({ ...m.CONTOH, nama: "Namapanjangsekalitanpaspasi", email: "nama.panjang_sekali@contohdomain.co.id" }).html;
assert.ok(panjang.includes(">Namapanjangs<wbr>ekalitanpasp<wbr>asi</div>"));
assert.ok(panjang.includes('<a href="mailto:nama.panjang_sekali@contohdomain.co.id"') && panjang.includes(">nama.<wbr>panjang_<wbr>sekali@<wbr>contohdomain.<wbr>co.<wbr>id</a>"));
assert.ok(!m.susunEmail({ ...m.CONTOH, nama: "<b>x</b>" }).html.includes("<b>x"), "tetap di-escape");
// Teks di luar tabel rata kanan-kiri (kecuali kalimat pembuka), isi tabel tetap rata kiri.
assert.ok(!/<p (?![^>]*text-align:justify)(?![^>]*color:#4a5a53)(?![^>]*>(?:Berikut kami|Kepada Yth))/.test(panjang) && !/<t[hd] (?![^>]*text-align:left)/.test(panjang));
// Emoji tidak boleh terbelah oleh <wbr>.
const emoji = m.susunEmail({ ...m.CONTOH, komentar: ["Terimakasih🙏🙏🙏"] }).html;
assert.ok(emoji.isWellFormed() && !/[\uD800-\uDBFF]<wbr>/.test(emoji) && emoji.replaceAll("<wbr>", "").includes("Terimakasih🙏🙏🙏"));
// Ukuran huruf: tabel 10px, teks di luar tabel 11px.
assert.deepEqual([...new Set(panjang.match(/font-size:\d+px/g))].sort(), ["font-size:10px", "font-size:11px"]);
assert.ok(!/<t[hd] (?![^>]*font-size:10px)/.test(panjang) && !/<p (?![^>]*font-size:11px)/.test(panjang));
for (const t of ["Antrean", "ramah", "Pertanyaan", " / 5"]) assert.ok(!surat.html.includes(t), "tanpa: " + t);
const dua = data([jwb("y", "2027-01-02 02:00:00", { scores: [2, 5, 4, 5, null, null] })]);
dua.segments.airline.sections = ["Area A", "Area B", "Area C"].map((title) => ({ title, statements: [{ text: "soal satu" }, { text: "soal dua" }] }));
assert.deepEqual(m.jawabanEmail(dua, "y").rendah, [{ area: "Area A", nilai: 3.5 }], "hanya area yang punya nilai rendah");
const isiDua = m.susunEmail(m.jawabanEmail(dua, "y")).html;
assert.equal(isiDua.split(">Area A</td>").length, 2);
assert.ok(isiDua.includes(">3,50</td>") && !isiDua.includes("Area B") && !isiDua.includes("soal"));
assert.ok(!surat.html.includes("&amp;amp;"));
assert.match(m.susunEmail(m.jawabanEmail(d, "baru2")).html, />Area Layanan<\/th>.*>Nilai<\/th><\/tr><tr><td colspan="2" [^>]*>Tidak ada penilaian area layanan bernilai rendah<\/td><\/tr><\/table>/);
assert.ok(!m.susunEmail({ ...m.CONTOH, station: "A|B" }).judul.includes("|"));
// Jarak: 1 baris kosong di antara bagian, 0 di dalam bagian; tautan dashboard penutup.
const KOSONG = '<p style="margin:0;font-size:11px;text-align:justify;">&nbsp;</p>';
for (const id of ["baru1", "baru2"]) {
  const bagian = m.susunEmail(m.jawabanEmail(d, id)).html.replace(/^<div[^>]*>|<\/div>$/g, "").split(KOSONG);
  assert.deepEqual(bagian.map((b) => (b ? 1 : 0)), [1, 1, 1, 1, 1], "letak baris kosong");
  const [salam, , utama, rating, dashboard] = bagian;
  assert.ok(salam.includes("Kepada Yth.<br>Manajemen PT Gapura Angkasa</p>") && utama.includes("</table><p ") && rating.includes("<b>Rating rendah pada pelayanan:</b></p><table ") && rating.endsWith("</table>"));
  assert.equal(rating.split("</p>").length, 2, "judul satu baris, lalu tabel");
  assert.ok(dashboard.includes('<a href="https://css-airline-station-access-gapura-oneclick.pages.dev"') && dashboard.endsWith(".pages.dev</a>&nbsp;</p>"), "tidak ada apa pun setelah tautan");
}
assert.equal(m.rapikanRute("cgk dps"), "CGK-DPS");
assert.equal(m.rapikanRute("cgk-sin-oka"), "CGK-SIN-OKA");
assert.equal(m.rapikanRute("GA113/PLM-CGK"), "PLM-CGK");
assert.equal(m.rapikanRute("TNK - KLIA 1"), "TNK-KLIA");
for (const [o, baris] of [[{ airline: "Ga193", flight: "20 Oktober 2026", route: "" }, "Flight : GA-193, <"], [{ airline: "Lion JT939", flight: "", route: "" }, "Lion Flight : JT-939, <"], [{ airline: "Juneyao", flight: "", route: "Bpn - jkt GA563" }, "Juneyao Flight : GA-563, <"]]) {
  const h = m.susunEmail({ ...m.CONTOH, ...o }).html.replaceAll("<wbr>", "");
  assert.ok(h.includes(`>${baris}`), baris);
}
assert.equal(m.rapikanRute("CGK-DPS 28/12/2026"), "CGK-DPS");
assert.equal(m.rapikanRute("TR298 19 DESEMBER 2026"), "");
for (const [airline, tampil] of [["Citilink / 16 Nov 2026", "Citilink"], ["GA317/17NOVEMBER2026", ""], ["cilink 989,5 nov 2026", "cilink"], ["Lion Air tgl 28", "Lion Air"]]) {
  const h = m.susunEmail({ ...m.CONTOH, airline, route: "TR298 19 DESEMBER 2026" }).html.replaceAll("<wbr>", "");
  assert.ok(h.includes(`>${tampil && tampil + " "}Flight : GA-000, <span`) && !/Nov|DESEMBER|Rute/.test(h), airline);
}
/* Tanggal yang diketik penumpang tidak pernah tampil; nomor penerbangan tetap. */
for (const [raw, hasil] of [
  ["XX 000 15 Januari 2027", "XX 000"], ["ga402/12/01/2027", "GA-402"], ["GA402 28/12", "GA-402"], ["2026-12-28 GA402", "GA-402"], ["GA-402, 28 Des 2026", "GA-402"], ["GA 402 Dec 28, 2026", "GA-402"],
  ["ID 6512 tgl 28", "ID-6512"], ["JT610 281226", "JT-610"], ["8B 123 28 12 2026", "8B-123"], ["JT 34 & JT 35 28/12/2026", "JT-34 & JT-35"], ["Qg955&Qg955", "QG-955"], ["GA402 delay 3 jam", "GA-402"], ["GA 402 at 10:30", "GA-402"],
  ["JT 80/30 november 2026", "JT-80"], ["JT81/04Dec", "JT-81"], ["JT80/14Dec", "JT-80"], ["JT34/28/12/2026", "JT-34"], ["QG 81.28.12.2026", "QG-81"], ["GA 611/Nov 7th 2026", "GA-611"], ["QG 965 th 2026", "QG-965"], ["IW 1937/11/11/2026", "IW-1937"],
  ["GA 5 november 2026", ""], ["GA 28/12/2026", ""], ["GA 12 Nobember 2026", ""], ["SM95WK", ""], ["CG21XZ", ""], ["Flight no 402", "no 402"], ["8B - 251", "8B-251"], ["3U-3986", "3U-3986"], ["3u6617", "3U-6617"], ["8v5256", "8v5256"], ["28 Des2026", ""], ["28-Okt2026", ""], ["th2026", ""], ["jam 1030", ""], ["GA 28 12 2026", ""], ["GA 28 Dsember 2026", ""], ["QH96RJ/SEQ#106", ""], ["SEQ#0157", ""], ["02 December 202)", ""], ["HT80 23 Nov 2026", "HT-80"], ["FS920 / 17 Desember 2026", "FS-920"], ["G607", "G607"], ["Q6333", "Q6333"], ["R1250 / 02 DESEMBER", "R1250"], ["Garuda 402, 28/12/2026", "402"],
  ["20,10,2026", ""], ["21ocr26", ""], ["23Nevember", ""], ["12 Nobember 2026", ""], ["28–12–2026", ""], ["2026 12 28", ""], ["28 Disember 2026", ""], ["28 desember tahun 2026", ""], ["28DEC26/28 Desember 2026", ""], ["di 28 Desmber 2026", ""], ["DES26", ""], ["besok pagi", ""], ["", ""],
]) assert.equal(m.nomorPenerbangan(raw), hasil, raw);
for (const [airport, judul] of [["Bandara Tanpa Kode", "[CSS Airline B2C] Bandara Tanpa Kode — 1.00"], ["", "[CSS Airline B2C] 1.00"], ["-", "[CSS Airline B2C] 1.00"], ["–", "[CSS Airline B2C] 1.00"], [" — ", "[CSS Airline B2C] 1.00"]]) {
  const satu = data([{ ...jwb("x", "2027-01-02 02:00:00", { scores: [1] }), airport }]);
  assert.equal(m.susunEmail(m.jawabanEmail(satu, "x")).judul, judul);
}

/* ---------- tanggal "Submitted at" (UTC di sheet, tampil tanggal WIB) ---------- */
assert.equal(m.tanggalWib("2026-12-28 13:47:47"), "28-Des-2026");
assert.equal(m.tanggalWib("2026-12-28 3:05:00"), "28-Des-2026", "jam satu digit");
assert.equal(m.tanggalWib("2026-12-28 17:00:00"), "29-Des-2026", "tanggal bergeser");
assert.equal(m.tanggalWib("2026-12-31 18:30:00"), "01-Jan-2027", "tahun bergeser");
for (const t of ["", "-", "besok", "28/12/2026 13:47", "2026-12-28"]) {
  assert.equal(m.tanggalWib(t), "", t);
  const h = m.susunEmail({ ...m.CONTOH, masuk: t }).html;
  assert.ok(!h.includes("<span") && !h.includes(", </p>") && !/\d{4}/.test(h.match(/<\/table><p [^>]*>(.*?)<\/p>/)[1]) && h.includes("Flight : GA-<wbr>000 |"), "tanpa tanggal, email tetap jadi: " + t);
}
assert.match(m.susunEmail({ ...m.CONTOH, airline: "", flight: "", route: "" }).html, /<\/table><p [^>]*><span [^>]*>28-Des-2026<\/span><\/p>/, "tanpa info lain: tanggal tetap tampil");
for (const o of [{}, { flight: "" }, { airline: "", flight: "" }, { route: "" }]) {
  const baris = m.susunEmail({ ...m.CONTOH, ...o }).html.match(/<\/table><p [^>]*>(.*?)<\/p>/)[1];
  assert.deepEqual(baris.match(/\d{2}-[A-Za-z]{3}-\d{4}/g), ["28-Des-2026"], "satu tanggal: " + baris);
}

/* ---------- alur Power Automate ---------- */
// Tiruan ekspresi alur (diubah pemilik alur, kompatibel salam lama dan baru):
// C = join(skip(split(B,'Yth.'),1),'Yth.'); C memuat "Station" dan "pages.dev" ? <div><p> + salam + C : B.
const P_ALUR = '<div style="font-family:\'Segoe UI\',Arial,sans-serif;font-size:11px;color:#1f2a26;line-height:1.5"><p style="margin:0;font-size:11px;text-align:left">';
const alur = (body) => {
  const c = body.split("Yth.").slice(1).join("Yth.");
  return c.includes("Station") && c.includes("pages.dev") ? P_ALUR + (body.includes("Kepada Yth.") ? "Kepada Yth." : "Yth.") + c : body;
};
const BANNER = '<table><tr><td><b>CAUTION:</b> This email originated from outside of the Gapura Angkasa organization.</td></tr></table>';
const AREA8 = Array.from({ length: 8 }, (_, i) => ({ area: `Area ${i + 1}`, nilai: 1 }));
for (const [nama, o] of Object.entries({
  komplain: { komentar: ["Toilet kotor", "Mohon diperbaiki"] },
  "rating rendah 8 area": { rendah: AREA8 },
  "tanpa teks": { komentar: [] },
  "tanpa area rendah": { rendah: [] },
  "teks penumpang berisi Yth.": { nama: "Yth. Budi", komentar: ["Yth. Manajer, antre lama. Yth. Petugas"] },
  "teks penumpang berisi HTML": { nama: "</div><b>x", komentar: ['</td></tr></table><script>alert(1)</script> Yth. <p style="display:none">'] },
  "nama kosong": { nama: "" },
})) {
  const j = { ...m.CONTOH, ...o };
  const { html } = m.susunEmail(j);
  const SALAM = "Kepada Yth.<br>Manajemen PT Gapura Angkasa</p>";
  assert.ok(html.indexOf("Yth.") === html.indexOf(">" + SALAM) + ">Kepada ".length, `${nama}: "Yth." pertama ada di salam`);
  assert.ok(!html.includes(">di Tempat<") && !html.includes("Yth. Manajemen PT"), `${nama}: sapaan lama`);
  const isiEmail = html.slice(html.indexOf("Kepada Yth."));
  for (const depan of ["", BANNER]) {
    const hasil = alur(`<html><head></head><body>${depan}${html}</body></html>`);
    assert.ok(hasil.startsWith(P_ALUR + SALAM), `${nama}: salam`);
    // Tidak ada yang hilang sesudah salam, dan pembungkus pengganti tidak menambah atau menghilangkan tag.
    assert.equal(hasil, P_ALUR + isiEmail + "</body></html>", `${nama}: isi utuh`);
    for (const tag of ["div", "p", "table"]) assert.equal(hasil.split(new RegExp(`<${tag}[ >]`)).length, hasil.split(`</${tag}>`).length, `${nama}: pasangan <${tag}>`);
    const polos = hasil.replaceAll("<wbr>", "");
    for (const t of ["Berikut kami informasikan", ">Nama Customer</th>", ">Penumpang Contoh</div>", "Maskapai Contoh Flight : GA-000, <span style=\"white-space:nowrap\">28-Des-2026</span> | Rute: CGK-DPS</p>", "Rating rendah pada pelayanan", ">Area Layanan</th>", 'href="https://css-airline-station-access-gapura-oneclick.pages.dev"']) {
      if (t === ">Penumpang Contoh</div>" && o.nama !== undefined) continue;
      assert.ok(polos.includes(t), `${nama}: ${t}`);
    }
    for (const r of j.rendah) assert.ok(hasil.includes(`>${r.area}</td>`), `${nama}: ${r.area}`);
    if (!j.rendah.length) assert.ok(hasil.includes("Tidak ada penilaian area layanan bernilai rendah"), nama);
    if (!j.komentar.length) assert.ok(hasil.includes("Tidak ada komentar tertulis"), nama);
    assert.ok(!hasil.includes("<script>") && !hasil.includes('<p style="display:none">'), `${nama}: di-escape`);
  }
}

/* ---------- endpoint ---------- */
const { POST } = await import("../src/app/api/email-eskalasi/route.ts");
const panggil = (kunci, body = {}) => POST(new Request("http://x/api/email-eskalasi", { method: "POST", headers: kunci ? { authorization: `Bearer ${kunci}` } : {}, body: JSON.stringify(body) }));
delete process.env.EMAIL_ESKALASI_KEY;
assert.equal((await panggil("apa")).status, 503);
process.env.EMAIL_ESKALASI_KEY = "k".repeat(32);
delete process.env.EMAIL_ESKALASI_AKTIF_SEJAK;
assert.equal((await panggil("")).status, 401);
assert.equal((await panggil("salah")).status, 401);
assert.deepEqual(await (await panggil("k".repeat(32))).json(), { aktif: false, ids: [] });
assert.ok((await (await panggil("k".repeat(32), { contoh: true })).json()).html.includes("data contoh"));

/* ---------- Apps Script ---------- */
const gas = readFileSync(new URL("../integrations/apps-script-email-eskalasi.gs", import.meta.url), "utf8");
function dunia(ids) {
  const w = { ids, rows: [["ID", "Status", "Tanggal WIB", "Waktu"]], maks: 1000, mail: [], info: [], gagal: "", rusak: new Set(), terkunci: false, hari: "2027-01-02", props: { EMAIL_ENDPOINT_URL: "https://x", EMAIL_ENDPOINT_KEY: "k", EMAIL_KODE: "UJI", EMAIL_LOG_ID: "log" } };
  const sheet = {
    getLastRow: () => w.rows.length,
    getMaxRows: () => w.maks,
    insertRowsAfter: (_setelah, n) => (w.maks += n),
    getRange: (r, c, n = 1, lebar = 1) => {
      if (r + n - 1 > w.maks) throw new Error("di luar batas sheet");
      const range = {
        getDisplayValues: () => w.rows.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + lebar)),
        setNumberFormat: () => range,
        setValues: (v) => (w.rows[r - 1] = [...v[0]]),
        setValue: (v) => (w.rows[r - 1][c - 1] = v),
      };
      return range;
    },
    deleteRow: (n) => {
      w.rows.splice(n - 1, 1);
      w.maks--;
    },
  };
  const ctx = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => w.props[k] ?? null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !w.terkunci, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ({ getSheets: () => [sheet] }), flush() {} },
    Utilities: { formatDate: () => w.hari },
    MailApp: { getRemainingDailyQuota: () => 1000, sendEmail: (e) => {
      if (e.to === "pemilik@example.com") return w.info.push(e);
      if (w.gagal) throw new Error(w.gagal);
      w.mail.push(e);
    } },
    Session: { getEffectiveUser: () => ({ getEmail: () => "pemilik@example.com" }) },
    console,
    UrlFetchApp: {
      fetch: (_u, o) => {
        const b = JSON.parse(o.payload);
        if (w.rusak.has(b.id)) return { getResponseCode: () => 500, getContentText: () => "" };
        const isi = b.contoh ? { judul: "Contoh", html: "h" } : b.id ? { judul: `J ${b.id}`, html: "h" } : { ids: w.ids };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(isi) };
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(gas, ctx);
  w.jalan = () => ctx.kirimEskalasi();
  w.uji = () => ctx.kirimUji();
  return w;
}

let w = dunia(["a", "b"]);
w.jalan();
w.jalan();
assert.deepEqual(w.mail.map((e) => e.subject), ["J a | CSSSINYAL UJI", "J b | CSSSINYAL UJI"], "berurutan, tidak kirim ulang");
assert.equal(w.mail[0].to, "customer.service@gapura.id");

w = dunia(["a", "b"]);
w.gagal = "Service invoked too many times for one day: email.";
assert.throws(w.jalan, /too many times/);
assert.equal(w.rows.length, 1, "pasti belum terkirim: tidak ditandai");
w.gagal = "";
w.jalan();
assert.deepEqual(w.rows.slice(1).map((r) => r.slice(0, 2)), [["a", "terkirim"], ["b", "terkirim"]]);

w = dunia(["a", "b"]);
w.rows.push(["a", "mengirim", "2027-01-01", ""]);
w.jalan();
assert.equal(w.mail.length, 1, "pengiriman yang terputus tidak diulang");
w.jalan();
assert.equal(w.info.length, 1, "pemilik diberi tahu sekali");
assert.ok(w.info[0].body.includes("- a (baris 2)") && !w.info[0].subject.includes("CSSSINYAL"));
assert.equal(w.rows[1][1], "perlu dicek");

w = dunia(["a", "b"]);
w.gagal = "Server error";
assert.throws(w.jalan, /Server error/);
w.gagal = "";
w.jalan();
assert.deepEqual(w.mail.map((e) => e.subject), ["J b | CSSSINYAL UJI"], "galat tak pasti tidak dikirim ulang");
assert.equal(w.info.length, 1);
assert.deepEqual(w.rows.slice(1).map((r) => r.slice(0, 2)), [["a", "perlu dicek"], ["b", "terkirim"]]);

// "Limit Exceeded" soal isi satu email bukan kuota: tidak diulang terus, yang lain tetap jalan.
w = dunia(["a", "b"]);
w.gagal = "Limit Exceeded: Email Body Size.";
assert.throws(w.jalan, /Body Size/);
w.gagal = "";
w.jalan();
assert.deepEqual(w.mail.map((e) => e.subject), ["J b | CSSSINYAL UJI"], "email terlalu besar tidak menahan yang lain");
assert.deepEqual(w.rows.slice(1).map((r) => r.slice(0, 2)), [["a", "perlu dicek"], ["b", "terkirim"]]);

w = dunia(["a"]);
w.gagal = "Email quota exceeded.";
assert.throws(w.jalan, /quota/);
assert.equal(w.rows.length, 1, "kuota habis: dicoba lagi nanti");

w = dunia(["a", "rusak", "c"]);
w.rusak.add("rusak");
assert.throws(w.jalan, /Gagal mengambil 1 jawaban: rusak/);
assert.deepEqual(w.mail.map((e) => e.subject), ["J a | CSSSINYAL UJI", "J c | CSSSINYAL UJI"], "satu yang rusak tidak menahan");
assert.equal(w.rows.length, 3);

w = dunia(Array.from({ length: 1200 }, (_, i) => `m${i}`));
for (let h = 1; h <= 12; h++) {
  w.hari = `2027-02-${h}`;
  w.jalan();
}
assert.equal(w.mail.length, 1200, "lewat 1.000 baris tetap jalan");
assert.equal(new Set(w.mail.map((e) => e.subject)).size, 1200);

w = dunia(Array.from({ length: 130 }, (_, i) => `n${i}`));
w.jalan();
w.jalan();
assert.equal(w.mail.length, 100, "maksimal 100 per hari");
w.hari = "2027-01-03";
w.jalan();
assert.equal(w.mail.length, 130, "sisanya besok");

w = dunia(["a"]);
w.terkunci = true;
w.jalan();
assert.equal(w.mail.length, 0, "tidak jalan ganda");
w.terkunci = false;
delete w.props.EMAIL_LOG_ID;
assert.throws(w.jalan, /EMAIL_LOG_ID/);
assert.equal(w.mail.length, 0, "tanpa catatan tidak mengirim");

w = dunia(["a | palsu"]);
w.jalan();
assert.equal(w.mail[0].subject, "J a   palsu | CSSSINYAL UJI", "subjek akhir tidak bisa memuat pemisah");

w = dunia(["a"]);
w.uji();
assert.equal(w.mail.length, 1);
assert.equal(w.mail[0].subject, "[UJI] Contoh | CSSSINYAL UJI");
assert.equal(w.rows.length, 1, "uji tidak dicatat");

console.log("uji email eskalasi lulus");

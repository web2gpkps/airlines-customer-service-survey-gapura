// Tes aturan tindak lanjut. Tanpa jaringan:
// node --experimental-strip-types --no-warnings --import ./scripts/ts-resolve.mjs scripts/uji-aturan.mjs
import { analyzeText, keluhanDiBest, layakEmail, tentukanKategori } from "../src/lib/followup/baca-teks.ts";
import { sectionFromText } from "../src/lib/followup/sections.ts";

let gagal = 0;
let total = 0;
function cek(nama, dapat, harus) {
  total++;
  if (dapat === harus) return;
  gagal++;
  console.log(`GAGAL  ${nama}: dapat ${dapat}, harus ${harus}`);
}
const baca = (t, field) => {
  const r = analyzeText(t, field);
  return r.complaint ? "keluhan" : r.kind === "masukan" ? "saran" : r.kind;
};

const KASUS = {
  keluhan: [
    // wajib (spesifikasi)
    "Sangat kotor", "Tidak baik", "Saya tidak puas", "kendalanya lama sekali",
    // temuan bacaan lama
    "Panas sekali", "Petugasnya jutek", "Bagus tapi toilet kotor",
    // imbuhan, singkatan, salah ketik, Inggris
    "toiletnya bau", "kebersihannya kurang", "keterlambatan penerbangan", "kurang ramah", "pelayanan krg cpt",
    "petugas tdk ramah", "gak puas", "ruang tunggu sempit dan panas", "lamaaa bgt antrinya", "AC nya mati", "kendla di bagasi",
    "koper saya rusak", "bagasi hilang", "tidak ada petugas di gate", "tidak ada informasi delay", "tidak bisa check in online",
    "antrian panjang sekali", "terlalu ramai", "ketidaknyamanan di ruang tunggu", "The staff was rude", "not good", "very slow service",
    "my luggage was damaged", "waited too long", "no one helped us", "I didn't feel comfortable", "kotorr sekali",
    "tidak ada kendala tapi toilet bau", "Pelayanan baik, namun antrian lama", "belum rapi", "informasinya tidak jelas",
    "Mohon AC diperbaiki, ruangannya panas",
  ],
  saran: [
    "Mohon tambah kursi di ruang tunggu", "Sebaiknya counter check in diperbanyak", "kalau bisa antrian jangan terlalu lama",
    "Perbanyak petugas agar tidak delay", "jika ada kendala mohon segera diinfokan", "Please add more staff", "could be faster",
    "semoga kedepannya lebih cepat", "Signage", "tingkatkan lagi ketepatan waktu",
    // panjang (>14 kata) tanpa kata kunci
    "menurut saya akan menarik sekali kalau ada pilihan musik daerah dan pojok baca untuk anak kecil saat menunggu",
    "saya pribadi membayangkan suatu hari nanti semua gerbang punya pojok baca kecil berisi buku cerita anak",
  ],
  apresiasi: [
    "enggak ada kendala", "tidak pernah ada kendala", "not bad", "tidak ada kendala atau masalah", "kendala tidak ada",
    "tanpa kendala", "Great, more than expected", "ga ribet", "tidak lama", "no problem at all", "Sudah baik, pertahankan",
    "Pertahankan dan tingkatkan pelayanan", "tidak ada yang perlu diperbaiki", "Tidak ada yang kurang", "keep up the good work",
    "I didn't have any issues", "Semua sudah oke", "Terima kasih, pelayanannya ramah dan cepat",
    "Pelayanan petugas sangat baik ramah dan cepat semoga selalu dipertahankan untuk ke depannya ya terima kasih",
    "Mantap", "aman",
  ],
  kosong: ["", "-", "tidak ada", "Nothing", "gak ada", "belum ada saran", "no comment", "👍"],
};
for (const [harus, list] of Object.entries(KASUS)) for (const t of list) cek(JSON.stringify(t), baca(t), harus);

// Temuan Reviewer (putaran 1): diuji di KEDUA kolom.
const DUA_KOLOM = {
  keluhan: [
    "Barang saya dicuri", "Penerbangan dibatalkan sepihak", "Penerbangan ditunda 3 jam", "Refund saya belum cair",
    "Ditolak naik pesawat padahal sudah check in", "Penumpang telantar", "Kami terlantar di bandara", "Flight cancel",
    "My flight was cancelled", "We were ignored", "The staff did not help", "did not help", "Makanan dingin",
    "Makanannya sudah dingin", "The food was cold", "petugas kurang ramah", "AC kurang dingin",
  ],
  apresiasi: [
    "Tidak ada yang perlu diperbaiki", "Nothing to improve", "Sudah tidak ada yang perlu diperbaiki", "No improvement needed",
    "AC nya dingin", "tidak ada delay", "Thanks for the help",
  ],
  saran: ["Mohon jangan dibatalkan sepihak", "jika ada pembatalan mohon diinfokan", "Ruang merokok"],
};
for (const field of ["improve", "saran"])
  for (const [harus, list] of Object.entries(DUA_KOLOM)) for (const t of list) cek(`${field} ${JSON.stringify(t)}`, baca(t, field), harus);
cek("pengecualian tetap dibaca", baca("tidak ada yang perlu diperbaiki selain toilet", "improve") === "apresiasi", false);

// Temuan Reviewer (putaran 2): kalimat persis + variasi pola, di kedua kolom (argumen kolom sudah tidak ada).
const PUTARAN2 = {
  keluhan: [
    "Antriannya panjang banget", "Dipersulit saat check in", "Gate berubah tanpa pemberitahuan", "Dompet saya raib",
    "Petugas menghina saya", "Pelayanan dingin", "Pelayanannya biasa saja, tidak istimewa", "Kecepatan check in",
    "antreannya sangat lama", "antrenya mengular", "The queue was very long", "kami dipingpong", "HP saya lenyap",
    "Staf melecehkan penumpang", "Staff insulted me", "jadwal diubah tanpa info", "kami tidak diberitahu",
    "Flight changed without any notice", "Sambutannya terasa dingin", "Nothing special", "Kebersihan toilet",
    "Keramahan petugas", "Keluhan saya tidak ditanggapi dengan baik", "Keluhan saya belum ditangani", "Barang yang hilang belum kembali",
    "tidak ada petugas yang membantu",
  ],
  apresiasi: [
    "Tidak ada barang yang hilang", "Keluhan saya ditanggapi dengan baik", "tidak ada koper saya yang rusak",
    "No bags were lost", "Kendala kami cepat diatasi dengan baik", "My complaint was handled well", "Pelayanannya istimewa",
    "Kecepatan check in sangat baik", "Keluhan cepat ditanggapi",
  ],
  kosong: ["UA123", "GA 123", "QZ-7520", "10/10", "5", "8,5"],
  saran: ["Mushola", "Colokan", "Ruang merokok", "tingkatkan kecepatan check in", "diperas"],
};
for (const [harus, list] of Object.entries(PUTARAN2))
  for (const t of list) cek(JSON.stringify(t), baca(t), harus);
for (const t of ["Budi", "Santi.", "UA123", "10/10"]) cek(`netral ${t}`, tentukanKategori({ nps: 9, lowCount: 0, suggestion: t }).kategori, null);

// Putaran 3: penyangkal di depan ungkapan keluhan.
const PUTARAN3 = {
  apresiasi: [
    "Check in cepat, tidak ada antrean panjang", "Tidak ada antrean panjang", "Tidak ada antrian yang panjang",
    "Tidak ada perubahan gate tanpa pemberitahuan", "Tidak pernah antri lama", "Tanpa antri lama", "No long queue",
    "Pelayanan tidak dingin", "Pelayanan luar biasa saja", "Keluhan saya langsung diselesaikan",
    "Barang hilang saya sudah ditemukan petugas, terima kasih", "Keluhan saya sudah ditangani",
    "tidak perlu antri lama", "there was no long queue", "Koper yang tertinggal akhirnya dikembalikan", "My lost bag was found",
    "The service was not cold",
  ],
  keluhan: [
    "tidak ada petugas", "luar biasa antreannya panjang", "Keluhan saya tidak diselesaikan", "Barang hilang saya belum ditemukan",
    "Keluhan saya belum langsung diselesaikan", "AC tidak dingin", "antrean panjang", "tidak puas antrian panjang",
    "tidak ada kendala tetapi antrian panjang", "tidak ada antrean panjang tapi bagasi lama", "gate berubah tanpa pemberitahuan",
    "tidak ada informasi dan antri lama", "Keluhan saya sudah diselesaikan dengan buruk", "my lost bag was not found",
  ],
};
for (const [harus, list] of Object.entries(PUTARAN3)) for (const t of list) cek(JSON.stringify(t), baca(t), harus);

// Urutan kategori, prioritas, tenggat
const kat = (o) => {
  const r = tentukanKategori({ nps: 9, lowCount: 0, improve: "", suggestion: "", ...o });
  return r.kategori ? `${r.kategori}|${r.prioritas}|${r.tenggatHari}` : "Apresiasi";
};
const K = "Keluhan & Kendala|Tinggi|3";
const R = "Skor Rendah ≤3|Sedang|14";
const S = "Saran Perbaikan|Rendah|30";
cek("keluhan walau nilai tinggi", kat({ nps: 10, improve: "Sangat kotor" }), K);
cek("keluhan mengalahkan skor rendah", kat({ nps: 2, lowCount: 3, suggestion: "Saya tidak puas" }), K);
cek("jawab Ya kendala", kat({ issueYes: true }), K);
cek("satu butir rendah", kat({ lowCount: 1 }), R);
cek("banyak butir rendah tetap Sedang", kat({ lowCount: 5 }), R);
cek("rekomendasi 6", kat({ nps: 6 }), R);
cek("rekomendasi 0", kat({ nps: 0 }), R);
cek("skor rendah dengan saran", kat({ lowCount: 1, improve: "Mohon tambah kursi" }), R);
cek("saran, nilai baik", kat({ nps: 7, improve: "Mohon tambah kursi" }), S);
cek("saran, rekomendasi kosong", kat({ nps: null, suggestion: "Mohon tambah kursi" }), S);
cek("index rendah tanpa butir <=3 tidak memicu", kat({ nps: 7 }), "Apresiasi");
cek("pujian", kat({ improve: "Sudah baik", suggestion: "Terima kasih" }), "Apresiasi");
cek("tanpa komentar, rekomendasi kosong", kat({ nps: null }), "Apresiasi");

// Putaran 4: pola dari jawaban survei nyata, dan aturan layak email.
const PUTARAN4 = {
  keluhan: [
    "Gate yang suka pindah pindah", "Boarding gate sering berpindah", "Counter cek in jam 7 belum dibuka", "Gate nya jauh",
    "Aturan 1 bagasi agak merepotkan", "Banyak nyamuk di ruang tunggu", "Kondisi AC yang sangat minim", "Ac Kurang diingin",
    "Suara infornasi nya tdk terdengar jelas", "Counter sangat terbatas",
  ],
  saran: [
    "Lebih ramah", "Lbh senyum", "Senyumnya ditambahi", "Lebih rapi lagi", "tingkatkan hospitality", "Perlu ditingkatkan lagi",
    "Sudah bagus, tapi perlu ditingkatkan", "Tingkatkan", "Tingkatkan pelayanan", "Terus tingkatkan", "Perlu ditingkatkan",
    "lebih utamakan lagi penanganan lansia", "Handling bagasi lebih smooth",
    "Semoga tidak ada keterlambatan lagi", "Tidak ada saran selain tambah kursi",
  ],
  apresiasi: [
    "sudah bagus tingkatkan lagi", "Pertahankan yang sudah baik kalau bisa di tingkatkan",
    "Semoga lebih baik lagi kedepannya", "Semoga makin maju", "Semoga tambah jaya", "Lebih bagus lagi",
    "Mbaknya cantik", "Semoga mas dan mbak nya sehat selalu", "Semoga citilink terbang makin jauh lagi",
    "tidak ada sangat baik", "Tidak ada saya sangat puas", "Tidak ada tolong dipertahankan", "GAK ADA BAGUS SEMUA",
    "Tidak ada all good", "Tidak perlu antri", "bandaranya tidak terlalu jauh", "Segala kendala bisa di selesaikan dengan baik",
    "Keren mba mas nya baik baik dan peduli engk galak",
  ],
  kosong: [
    "tida ada", "tidak adq", "Tdk asa", "Tak de", "Tidakada", "No saran", "No koment", "N / A", "Not yet", "Belum ad",
    "Sementara belum ada", "for this time, nothing", "gada si", "Untuk smntra tdk ada", "SEPERTINYA GA ADA", "Skip",
  ],
};
for (const [harus, list] of Object.entries(PUTARAN4))
  for (const t of list) cek(JSON.stringify(t), baca(t) === "kosong" && harus === "apresiasi" ? "apresiasi" : baca(t), harus);

cek("best: aspek saja adalah pujian", keluhanDiBest("Keramahan petugas"), false);
cek("best: lost and found adalah pujian", keluhanDiBest("Lost and found"), false);
cek("best: kendala yang dibantu", keluhanDiBest("waktu telat boarding saya dibantu petugas"), false);
cek("best: keluhan terang", keluhanDiBest("Pegawai counter jutek, gak ramah"), true);
cek("best: kurang", keluhanDiBest("counter kurang banyak"), true);
cek("keluhan di best masuk kategori", kat({ best: "counter kurang banyak" }), K);

const email = (o) => layakEmail({ csi: 5, ...o }).layak;
cek("email a: keluhan walau CSI 5", email({ improve: "Toilet kotor" }), true);
cek("email a: saran pada CSI 4,50", email({ suggestion: "Tambah kursi", csi: 4.5 }), true);
cek("email a: keluhan di best", email({ best: "counter kurang banyak" }), true);
cek("email b: tanpa tulisan CSI 2,99", email({ csi: 2.99 }), true);
cek("email b: hanya pujian CSI rendah", email({ improve: "sudah bagus", csi: 2 }), false);
cek("email c: CSI 3,00 tanpa tulisan", email({ csi: 3 }), false);
cek("email c: CSI 2,996 dibulatkan 3,00", email({ csi: 2.996 }), false);
cek("email c: CSI 4,49 tanpa tulisan", email({ improve: "-", suggestion: "tidak ada", csi: 4.49 }), false);
cek("email d: hanya pujian", email({ improve: "sudah bagus, pertahankan", best: "Keramahan petugas", csi: 4 }), false);
cek("email: CSI kosong tanpa tulisan", email({ csi: null }), false);

// Putaran 5: temuan Reviewer.
for (const t of ["Good job", "mbknya cakep bangett", "Antrian sangat teratur", "Trimakasih untuk layanan nya", "Semuanya normal",
  "Perthankan", "Hmm entahlah", "Tidak ada yang perlu diperbaiki mohon untuk dipertahankan", "Tidak ada tetap di pertahanan",
  "Tanya saran yg lain aja bang, lg lapar ga bisa mikir", "ga pake lama"]) {
  cek(`bukan masukan ${JSON.stringify(t)}`, analyzeText(t).kind === "masukan" || analyzeText(t).complaint, false);
  cek(`tidak diemail ${JSON.stringify(t)}`, email({ improve: t, csi: 5 }), false);
}
for (const t of ["Tidak ada smeoga tidak sering delay", "semoga tidak sering delay", "Tingkatkan lagi buat penerbangannya",
  "Ci online langsung, tidak perlu antri", "Semiga tidak delay lagi", "Semoga bisa tepat waktu", "semoga selalu ontime",
  "Tidal cukup baik", "qline bisa diganti yang baru", "kecepatan proses check in dan pengaturan antrean", "masih jauh dari baik",
  "saya kapok", "lebih baik naik maskapai lain", "Tingkatkan", "Tingkatkan pelayanan", "Perlu ditingkatkan"]) {
  cek(`masukan ${JSON.stringify(t)}`, analyzeText(t).kind, "masukan");
  cek(`diemail ${JSON.stringify(t)}`, email({ improve: t }), true);
}
// Putaran 6: pujian tidak menghapus "tingkatkan <hal nyata>".
for (const t of ["Pelayanan baik, tingkatkan kebersihan toilet", "Sudah bagus, tingkatkan kecepatan bagasi",
  "Petugas baik. Tingkatkan jumlah counter", "sudah bagus tapi tingkatkan kebersihan toilet", "Sudah bagus, kebersihan toilet ditingkatkan", "Tingkatkan dan pertahankan pelayanan dan keramahan"]) {
  cek(`saran ${JSON.stringify(t)}`, kat({ improve: t }), S);
  cek(`diemail ${JSON.stringify(t)}`, email({ improve: t, csi: 5 }), true);
}
for (const t of ["mohon d pertahankan", "Selalu jaya gapura pku", "garuda smakin jaya", "smga smkin jaya pelita", "antrian ga panjang", "Pelayanan bagis"]) {
  cek(`bukan masukan ${JSON.stringify(t)}`, analyzeText(t).kind === "masukan" || analyzeText(t).complaint, false);
  cek(`tidak diemail ${JSON.stringify(t)}`, email({ improve: t, csi: 1 }), false);
}
// Keputusan pemilik: keluhan soal survei dan soal maskapai lain tetap keluhan/saran dan diemail.
for (const t of ["survei terlalu panjang", "Survey is too long", "ini survey kepanjangaaaaannnn", "Pelayanan bagus, tapi survei terlalu panjang",
  "Pertanyaan survei banyak sekali", "Daftar pertanyaan seharusnya dipersingkat", "Lion air grup kecuali batik air adalah sampah",
  "Lion Air sering delay", "maskapai lain jelek", "Citilink bagus, Lion parah",
  "Khusus lion grup ..saya tidak akan naik lagi kecuali terpaksa..untuk Citilink sangat baik pelayanan nya"]) {
  cek(`masukan ${JSON.stringify(t)}`, analyzeText(t).kind, "masukan");
  cek(`diemail ${JSON.stringify(t)}`, email({ improve: t, csi: 5 }), true);
}
cek("semoga antrian tidak panjang = masukan", analyzeText("semoga antrian tidak panjang").kind, "masukan");
cek("Tingkatkan = Saran", kat({ improve: "Tingkatkan" }), S);
cek("email: Good job CSI 1", email({ improve: "Good job", csi: 1 }), false);
cek("email: pujian di best saja, CSI 1", email({ best: "Keramahan petugas", csi: 1 }), false);
cek("email: jempol saja, CSI 1", email({ suggestion: "👍", csi: 1 }), false);
cek("email: bukan jawaban, CSI 2", email({ improve: "Hmm entahlah", csi: 2 }), true);
cek("email: asal ketik, CSI 2", email({ improve: "-", suggestion: "tidak ada", csi: 2 }), true);
cek("area: timbangan rusak", sectionFromText("Timbangan bagasi masih ada yg rusak"), "Penimbangan & Pembayaran Bagasi");
cek("area: pengumuman gate", sectionFromText("Untuk suara pengumuman digate kurang keras"), "Boarding Gate");
cek("area: gatenya jauh", sectionFromText("Gatenya jauh"), "Boarding Gate");
cek("area: chek in online", sectionFromText("Chek in online lemot"), "Check-in & Dokumen");
cek("area: aman saja bukan keamanan", sectionFromText("aman, survey kepanjangan"), "Kepuasan Keseluruhan & Loyalitas");
cek("area: bagasi rusak", sectionFromText("Bagasi saya rusak"), "Lost and Found");

console.log(`${total - gagal}/${total} lulus`);
process.exitCode = gagal ? 1 : 0;

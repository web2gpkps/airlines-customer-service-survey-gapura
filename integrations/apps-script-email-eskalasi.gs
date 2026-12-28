/**
 * Email eskalasi CSS Airline: tiap 5 menit mengambil jawaban yang layak dari dashboard, lalu mengirim "email sinyal"
 * ke customer service. Flow Power Automate meneruskannya sebagai email final dari akun CS.
 * Subjek sinyal: "<subjek akhir> | CSSSINYAL <KODE>". Flow memakai bagian sebelum " | " pertama sebagai subjek akhir.
 *
 * Pemasangan (sekali):
 *  1. Buat proyek Apps Script baru (script.google.com), tempel berkas ini, simpan. Zona waktu proyek bebas.
 *  2. Pengaturan proyek > Properti skrip, isi:
 *       EMAIL_ENDPOINT_URL = https://<domain-dashboard>/api/email-eskalasi
 *       EMAIL_ENDPOINT_KEY = sama dengan EMAIL_ESKALASI_KEY di Vercel
 *       EMAIL_KODE         = kode yang dikenali flow (tanpa spasi dan tanpa "|")
 *     (EMAIL_LOG_ID dibuat otomatis: spreadsheet catatan terkirim, hanya berisi ID, status, dan waktu.)
 *  3. Jalankan kirimUji() untuk satu email berisi data contoh, periksa hasil flow.
 *  4. Di Vercel isi EMAIL_ESKALASI_AKTIF_SEJAK (mis. 2027-01-02T08:00:00+07:00), deploy, lalu jalankan pasangEmail().
 *
 * Jangan hapus spreadsheet catatan atau properti EMAIL_LOG_ID: itu satu-satunya bukti apa yang sudah terkirim.
 * Baris berstatus "mengirim" berarti skrip terputus di tengah pengiriman: tidak dikirim ulang otomatis. Cek di kotak
 * Terkirim; bila ternyata belum terkirim, hapus baris itu.
 */

var TUJUAN = 'customer.service@gapura.id';
var BATAS_HARIAN = 100;
var BATAS_JALAN_MS = 4.5 * 60 * 1000;

function pasangEmail() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('EMAIL_LOG_ID')) {
    var ss = SpreadsheetApp.create('Catatan Email Eskalasi CSS Airline');
    ss.getSheets()[0].appendRow(['ID', 'Status', 'Tanggal WIB', 'Waktu']);
    props.setProperty('EMAIL_LOG_ID', ss.getId());
  }
  hentikanEmail();
  ScriptApp.newTrigger('kirimEskalasi').timeBased().everyMinutes(5).create();
}

function hentikanEmail() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'kirimEskalasi'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

/** Satu email berisi data karangan. Tidak dicatat dan tidak menyentuh data penumpang. */
function kirimUji() {
  var k = konfigurasi_();
  var surat = ambil_(k, { contoh: true });
  if (!surat) throw new Error('Endpoint tidak memberi data contoh.');
  kirim_(k, '[UJI] ' + surat.judul, surat.html);
}

function kirimEskalasi() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // putaran sebelumnya masih berjalan
  try {
    var mulai = Date.now();
    var k = konfigurasi_();
    var logId = PropertiesService.getScriptProperties().getProperty('EMAIL_LOG_ID');
    // Tanpa catatan, tidak ada yang boleh dikirim.
    if (!logId) throw new Error('EMAIL_LOG_ID kosong: jalankan pasangEmail().');
    var log = SpreadsheetApp.openById(logId).getSheets()[0];
    var hariIni = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    var baris = log.getLastRow() > 1 ? log.getRange(2, 1, log.getLastRow() - 1, 3).getDisplayValues() : [];
    var sudah = {};
    var jumlahHariIni = 0;
    baris.forEach(function (b) {
      sudah[b[0]] = true;
      if (b[2] === hariIni) jumlahHariIni++;
    });
    if (jumlahHariIni >= BATAS_HARIAN) return;

    var daftar = ambil_(k, {});
    if (!daftar || !daftar.ids) return;
    for (var i = 0; i < daftar.ids.length; i++) {
      var id = daftar.ids[i];
      if (sudah[id]) continue;
      if (jumlahHariIni >= BATAS_HARIAN || Date.now() - mulai > BATAS_JALAN_MS || MailApp.getRemainingDailyQuota() < 1) return;
      var surat = ambil_(k, { id: id });
      if (!surat) continue; // sudah tidak layak atau sudah dihapus

      var n = log.getLastRow() + 1;
      log.getRange(n, 1, 1, 4).setNumberFormat('@').setValues([[id, 'mengirim', hariIni, new Date().toISOString()]]);
      SpreadsheetApp.flush();
      try {
        kirim_(k, surat.judul, surat.html);
      } catch (e) {
        log.deleteRow(n); // gagal terkirim: dicoba lagi putaran berikutnya, urutan tetap
        throw e;
      }
      log.getRange(n, 2).setValue('terkirim');
      SpreadsheetApp.flush();
      sudah[id] = true;
      jumlahHariIni++;
    }
  } finally {
    lock.releaseLock();
  }
}

function konfigurasi_() {
  var props = PropertiesService.getScriptProperties();
  var k = { url: props.getProperty('EMAIL_ENDPOINT_URL'), kunci: props.getProperty('EMAIL_ENDPOINT_KEY'), kode: props.getProperty('EMAIL_KODE') };
  if (!k.url || !k.kunci || !k.kode || /[|\s]/.test(k.kode)) throw new Error('Properti skrip belum lengkap atau EMAIL_KODE tidak sah.');
  return k;
}

/** null bila 404; galat lain menghentikan putaran supaya urutan tidak terlompati. */
function ambil_(k, badan) {
  var res = UrlFetchApp.fetch(k.url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + k.kunci },
    payload: JSON.stringify(badan),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404 && badan.id) return null;
  if (res.getResponseCode() !== 200) throw new Error('Endpoint menjawab ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

function kirim_(k, judul, html) {
  MailApp.sendEmail({ to: TUJUAN, subject: judul.replace(/[|\r\n]+/g, ' ') + ' | CSSSINYAL ' + k.kode, htmlBody: html });
}

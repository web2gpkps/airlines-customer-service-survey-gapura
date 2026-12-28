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
 * Baris berstatus "mengirim" berarti pengiriman terputus atau gagal tanpa kepastian: tidak dikirim ulang otomatis.
 * Pemilik skrip diberi tahu lewat email, lalu statusnya menjadi "perlu dicek". Cek di kotak Terkirim; bila ternyata
 * belum terkirim, hapus baris itu supaya dikirim lagi. Bila memperbarui skrip ini dari versi lama, jalankan
 * pasangEmail() sekali lagi dan setujui izin yang diminta.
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
    laporkanTertahan_(log, baris);
    var sudah = {};
    var jumlahHariIni = 0;
    baris.forEach(function (b) {
      sudah[b[0]] = true;
      if (b[2] === hariIni) jumlahHariIni++;
    });
    if (jumlahHariIni >= BATAS_HARIAN) return;

    var daftar = ambil_(k, {});
    if (!daftar || !daftar.ids) return;
    var gagalAmbil = [];
    for (var i = 0; i < daftar.ids.length; i++) {
      var id = daftar.ids[i];
      if (sudah[id]) continue;
      if (jumlahHariIni >= BATAS_HARIAN || Date.now() - mulai > BATAS_JALAN_MS || MailApp.getRemainingDailyQuota() < 1) break;
      var surat;
      try {
        surat = ambil_(k, { id: id });
      } catch (e) {
        gagalAmbil.push(id + ' (' + e.message + ')'); // satu jawaban bermasalah tidak menahan yang lain
        continue;
      }
      if (!surat) continue; // sudah tidak layak atau sudah dihapus

      var n = log.getLastRow() + 1;
      // Sheet baru hanya 1.000 baris.
      if (n > log.getMaxRows()) log.insertRowsAfter(log.getMaxRows(), 500);
      log.getRange(n, 1, 1, 4).setNumberFormat('@').setValues([[id, 'mengirim', hariIni, new Date().toISOString()]]);
      SpreadsheetApp.flush();
      try {
        kirim_(k, surat.judul, surat.html);
      } catch (e) {
        // Hanya dihapus (dicoba lagi) bila pasti belum terkirim; selain itu tetap tertanda untuk dicek manusia.
        if (pastiBelumTerkirim_(e)) log.deleteRow(n);
        throw e;
      }
      log.getRange(n, 2).setValue('terkirim');
      SpreadsheetApp.flush();
      sudah[id] = true;
      jumlahHariIni++;
    }
    // Dilempar di akhir supaya Google memberi tahu pemilik skrip.
    if (gagalAmbil.length) throw new Error('Gagal mengambil ' + gagalAmbil.length + ' jawaban: ' + gagalAmbil.slice(0, 10).join(', '));
  } finally {
    lock.releaseLock();
  }
}

/** Kuota habis: Google menolak sebelum mengirim. */
function pastiBelumTerkirim_(e) {
  return /too many times|quota|limit exceeded/i.test(String((e && e.message) || e));
}

/** Memberi tahu pemilik skrip soal baris "mengirim" yang tertinggal, sekali per baris. Hanya ID, tanpa data penumpang. */
function laporkanTertahan_(log, baris) {
  var tertahan = [];
  baris.forEach(function (b, i) {
    if (b[1] === 'mengirim') tertahan.push({ id: b[0], baris: i + 2 });
  });
  if (!tertahan.length) return;
  try {
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: 'Perlu dicek: ' + tertahan.length + ' email eskalasi CSS Airline belum pasti terkirim',
      body:
        'ID jawaban:\n' + tertahan.map(function (t) { return '- ' + t.id + ' (baris ' + t.baris + ')'; }).join('\n') +
        '\n\nCek kotak Terkirim. Bila belum terkirim, hapus barisnya di "Catatan Email Eskalasi CSS Airline" supaya dikirim lagi.',
    });
  } catch (e) {
    console.error('Pemberitahuan gagal, dicoba lagi: ' + e.message);
    return;
  }
  tertahan.forEach(function (t) {
    log.getRange(t.baris, 2).setValue('perlu dicek');
  });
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

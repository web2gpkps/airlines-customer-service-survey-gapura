// Uji tempel evidence (Ctrl+V) dengan berkas karangan. Tanpa jaringan, tanpa data asli: node scripts/uji-evidence.mjs
import assert from "node:assert/strict";
import JSZip from "jszip"; // sebelum hook TypeScript: Node gagal memuat CommonJS bertingkat lewat hook
import "./ts-resolve.mjs";

const { clipboardFiles, pastedName, takesPaste } = await import("../src/lib/followup/evidence-paste.ts");
const { EVIDENCE_ACCEPT, EVIDENCE_EXTS, EVIDENCE_RAW_MAX_BYTES, MISMATCH_TEXT, UNSUPPORTED_TEXT, evidenceFileRefusal, evidenceRefusal, extOf, groupOfExt } = await import("../src/lib/followup/evidence-shared.ts");
const { contentOk, validateFile } = await import("../src/lib/followup/evidence.ts");

let pass = 0;
const fails = [];
const test = async (name, fn) => {
  try { await fn(); pass++; } catch (e) { fails.push(`${name}: ${e.message.split("\n").join(" ")}`); }
};
const at = new Date(2026, 11, 30, 9, 4, 5);
const png = (name = "image.png") => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
const base = { onBox: true, typing: false, text: "", fileCount: 1 };

await test("pesan penolakan menyebut persis jenis yang diterima", () => {
  const groups = { word: ["doc", "docx"], excel: ["xls", "xlsx"], jpg: ["jpg", "jpeg"] };
  for (const text of [UNSUPPORTED_TEXT, MISMATCH_TEXT]) {
    const words = text.split("Gunakan ")[1].toLowerCase().match(/\w+/g).filter((w) => w !== "atau");
    assert.deepEqual(words.flatMap((w) => groups[w] ?? [w]).sort(), [...EVIDENCE_EXTS].sort());
  }
});
await test("gambar di atas kotak diambil", () => assert.equal(takesPaste(base), true));
await test("di luar kotak tidak diambil", () => assert.equal(takesPaste({ ...base, onBox: false }), false));
await test("teks saja tidak diambil", () => assert.equal(takesPaste({ ...base, text: "halo", fileCount: 0 }), false));
await test("sel Excel (teks dan gambar) di kolom ketik tetap menjadi teks", () => assert.equal(takesPaste({ ...base, typing: true, text: "A\tB" }), false));
await test("gambar murni saat kolom ketik fokus, kursor di atas kotak: diambil", () => assert.equal(takesPaste({ ...base, typing: true }), true));
await test("teks dan gambar di atas kotak tanpa kolom ketik: gambarnya diambil", () => assert.equal(takesPaste({ ...base, text: "A\tB" }), true));
await test("tangkapan layar diberi nama waktu", () => assert.equal(pastedName(png(), at), "tempelan-20261230-090405.png"));
await test("tempelan kedua dibedakan", () => assert.equal(pastedName(png(), at, 1), "tempelan-20261230-090405-2.png"));
await test("nama asli dipertahankan", () => assert.equal(pastedName(png("Briefing pagi.png"), at), "Briefing pagi.png"));
await test("tanpa nama memakai jenis berkas", () => assert.equal(pastedName({ name: "", type: "image/jpeg" }, at), "tempelan-20261230-090405.jpg"));
await test("jenis tidak didukung tetap ditolak pemeriksaan biasa", () => {
  for (const type of ["image/gif", "image/webp", "image/heic", "image/bmp", "image/svg+xml", "text/html", "text/plain", ""]) {
    const name = pastedName({ name: "", type }, at);
    assert.equal(evidenceRefusal({ name, size: 9 }), `${name}: ${UNSUPPORTED_TEXT}`, type);
  }
});
await test("papan klip kosong", () => assert.deepEqual(clipboardFiles(null), []));
await test("files dibaca dan isinya utuh", () => {
  const [f] = clipboardFiles({ files: [png()], items: [] }, at);
  assert.deepEqual([f.name, f.type, f.size], ["tempelan-20261230-090405.png", "image/png", 4]);
});
await test("items dipakai bila files kosong; teks dilewati", () => {
  const items = [{ kind: "string", getAsFile: () => null }, { kind: "file", getAsFile: () => png() }, { kind: "file", getAsFile: () => null }];
  assert.equal(clipboardFiles({ files: [], items }, at).length, 1);
});

// Satu kotak untuk semua jenis: jenis dikenali dari berkas, tanpa tombol pilihan.
const JENIS = { pdf: "dokumen", doc: "dokumen", docx: "dokumen", jpg: "gambar", jpeg: "gambar", png: "gambar", xls: "excel", xlsx: "excel" };
await test("semua jenis yang didukung diterima dan dikenali", () => {
  assert.deepEqual([...EVIDENCE_EXTS].sort(), Object.keys(JENIS).sort());
  assert.deepEqual(EVIDENCE_ACCEPT.split(",").sort(), Object.keys(JENIS).map((e) => `.${e}`).sort());
  for (const [ext, grup] of Object.entries(JENIS)) {
    for (const name of [`Bukti.${ext}`, `BUKTI.${ext.toUpperCase()}`]) {
      assert.equal(groupOfExt(extOf(name)), grup, name);
      assert.equal(evidenceRefusal({ name, size: 10 }), null, name);
    }
  }
});
const DITOLAK = ["html", "htm", "txt", "csv", "rtf", "odt", "gif", "webp", "heic", "ppt", "pptx"];
await test("jenis lain ditolak di browser dan server, dengan daftar yang boleh", () => {
  for (const name of ["a.exe", "b.zip", "c.docm", "d.svg", "foto.png.exe", "tanpa-ekstensi", ...DITOLAK.map((e) => `lama.${e}`)]) {
    assert.equal(evidenceRefusal({ name, size: 10 }), `${name}: ${UNSUPPORTED_TEXT}`);
    assert.equal(validateFile({ name, size: 10 }), UNSUPPORTED_TEXT, name);
  }
});
await test("berkas lama dengan jenis yang kini ditolak tetap tampil sesuai jenisnya", () => {
  for (const [ext, grup] of Object.entries({ gif: "gambar", webp: "gambar", heic: "gambar", ppt: "ppt", pptx: "ppt", csv: "excel", txt: "dokumen", rtf: "dokumen", odt: "dokumen" })) assert.equal(groupOfExt(ext), grup, ext);
});

// Isi berkas: ekstensi yang diganti nama tidak lolos.
const teks = (s) => new TextEncoder().encode(s.padEnd(64, " "));
const zip = (...names) => names.reduce((z, n) => z.file(n, "<x/>"), new JSZip()).generateAsync({ type: "uint8array" });
/** Berkas OLE terkecil: kepala, satu sektor FAT, lalu direktori sepanjang yang perlu (`putar` = rantai direktori berputar). */
const ole = (names, { shift = 9, putar = false } = {}) => {
  const size = 1 << shift, per = size / 128, all = ["Root Entry", ...names], dirs = Math.ceil(all.length / per);
  const b = new Uint8Array(size * (2 + dirs)), v = new DataView(b.buffer);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  v.setUint16(30, shift, true); v.setUint32(48, 1, true);
  for (let i = 0; i < 109; i++) v.setUint32(76 + i * 4, i ? 0xffffffff : 0, true);
  for (let i = 0; i < size / 4; i++) v.setUint32(size + i * 4, i === 0 ? 0xfffffffd : i < dirs ? i + 1 : i === dirs ? (putar ? 1 : 0xfffffffe) : 0xffffffff, true);
  all.forEach((n, i) => {
    const e = size * 2 + i * 128;
    [...n].forEach((c, k) => v.setUint16(e + k * 2, c.charCodeAt(0), true));
    v.setUint16(e + 64, (n.length + 1) * 2, true); b[e + 66] = i ? 2 : 5;
  });
  return b;
};
const CT = "[Content_Types].xml";
const ISI = {
  pdf: teks("%PDF-1.4"), png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), jpg: new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70]),
  docx: await zip(CT, "word/document.xml"), xlsx: await zip(CT, "xl/workbook.xml"), doc: ole(["1Table", "WordDocument"]), xls: ole(["Workbook"]),
};
await test("isi yang benar diterima server", async () => {
  for (const [ext, b] of Object.entries(ISI)) assert.equal(await contentOk(ext, b), true, ext);
  assert.equal(await contentOk("jpeg", ISI.jpg), true);
  assert.equal(await contentOk("xls", ole(["Book"])), true, "Excel 95");
  assert.equal(await contentOk("doc", ole(["a", "b", "c", "d", "e", "WordDocument"])), true, "direktori lebih dari satu sektor");
  assert.equal(await contentOk("doc", ole(["WordDocument"], { shift: 12 })), true, "sektor 4096");
});
await test("ekstensi yang diganti nama ditolak server", async () => {
  const palsu = {
    html: teks("<!doctype html><html>"), txt: teks("teks biasa"), csv: teks("a,b"), rtf: teks("{\\rtf1 uji}"), gif: teks("GIF89a"), webp: teks("RIFF0000WEBPVP8 "), heic: teks("\0\0\0\x18ftypheic"),
    pptx: await zip(CT, "ppt/presentation.xml"), odt: await zip("mimetype", "content.xml"), zip: await zip("a.txt"), ppt: ole(["PowerPoint Document"]), msi: ole(["Property"]), oleRusak: ISI.doc.slice(0, 600), olePutar: ole(["x"], { putar: true }),
    ...ISI, docm: await zip(CT, "word/document.xml", "word/vbaProject.bin"), xlsm: await zip(CT, "xl/workbook.xml", "xl/vbaProject.bin"),
  };
  for (const ext of EVIDENCE_EXTS) for (const [asal, b] of Object.entries(palsu)) if (asal !== ext && !(ext === "jpeg" && asal === "jpg")) assert.equal(await contentOk(ext, b), false, `${asal} dinamai .${ext}`);
});
await test("makro di .doc/.xls lama", async () => assert.equal(await contentOk("doc", ole(["WordDocument", "_VBA_PROJECT"])), true));
await test("ekstensi yang diganti nama ditolak sebelum dikecilkan", async () => {
  const f = (name, b) => evidenceFileRefusal(new File([b], name));
  for (const [ext, b] of Object.entries(ISI)) assert.equal(await f(`asli.${ext}`, b), null, ext);
  assert.equal(await f("png-bernama.jpg", ISI.png), null);
  for (const [name, b] of [["web.jpg", teks("RIFF0000WEBPVP8 ")], ["animasi.png", teks("GIF89a")], ["halaman.pdf", teks("<!doctype html>")], ["halaman.xls", teks("<html>")], ["a.docx", ISI.doc]]) assert.equal(await f(name, b), `${name}: ${MISMATCH_TEXT}`);
  assert.match(await evidenceFileRefusal({ name: "folder.pdf", size: 9, slice: () => ({ arrayBuffer: () => Promise.reject(new Error("x")) }) }), /tidak bisa dibaca/);
});
await test("berkas kosong dan terlalu besar ditolak", () => {
  assert.match(evidenceRefusal({ name: "a.pdf", size: 0 }), /berkas kosong/);
  assert.match(evidenceRefusal({ name: "a.pdf", size: EVIDENCE_RAW_MAX_BYTES + 1 }), /ukuran melebihi 25 MB/);
  assert.equal(evidenceRefusal({ name: "a.pdf", size: EVIDENCE_RAW_MAX_BYTES }), null);
});

for (const f of fails) console.error("GAGAL", f);
console.log(`${pass} lolos, ${fails.length} gagal`);
process.exit(fails.length ? 1 : 0);

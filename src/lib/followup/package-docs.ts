/**
 * PDF, Excel, dan Word untuk satu paket laporan cabang. Memuat nama, No. HP, dan email penumpang supaya cabang dapat
 * menindaklanjuti (keputusan pemilik 28 Des). Berkas ini berisi data pribadi.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { INK, INK2, LINE, MUTED, SUNKEN, loadLogo, t } from "../export/pdf";
import { formatDate } from "../format";
import { ALL_CATEGORY, COLLECTIVE_CATEGORY, isClosedStatus, packageDue, type PackageRecord } from "./package-core";
import type { Contact } from "./candidates";
import type { FollowupItem } from "./types";

const PRIORITY_RANK: Record<string, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };

export const clip = (s: string, n: number) => {
  const x = s.replace(/\s+/g, " ").trim();
  return x.length <= n ? x : `${x.slice(0, n - 1).trimEnd()}…`;
};

/** Urutan di dokumen: prioritas tertinggi dulu, lalu tanggal survei terlama. */
export function sortForDoc(items: FollowupItem[]): FollowupItem[] {
  return [...items].sort((a, b) => (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export const feedbackOf = (i: FollowupItem) => clip([i.summary, i.quote && !i.summary.includes(i.quote.slice(1, 30)) ? i.quote : ""].filter(Boolean).join(" "), 420);

/** Petunjuk memberi balasan (status dan evidence), dipakai di Excel dan Word. */
export const REPLY_GUIDE = [
  "Status: pilih Dalam proses bila masih ditangani, Selesai bila sudah tuntas, atau Tidak perlu tindak lanjut bila tidak ada yang perlu dilakukan.",
  "Tindakan: tulis singkat apa yang sudah dilakukan untuk case tersebut.",
  "Evidence: kirim foto, dokumen, atau tangkapan layar bukti tindakan bersama file ini ke pusat, dan sebutkan ID Case pada nama berkas atau pesan.",
  "Baris yang dikosongkan tidak diubah. Jangan mengubah ID Case dan jangan menambah atau menghapus baris.",
];

export const sentOn = (createdAt: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(createdAt));

type Contacts = Map<string, Contact>;

const contactText = (c: Contact | undefined) => [c?.name || "-", c?.phone || "-", c?.email || "-"].join("\n");

/** Paket gabungan tidak dipisah per kategori, jadi kategori ditulis di tiap baris. */
const rowFeedback = (pkg: PackageRecord, i: FollowupItem) =>
  `${pkg.category === ALL_CATEGORY || pkg.category === COLLECTIVE_CATEGORY ? `[${i.category}] ` : ""}${feedbackOf(i) || "Tanpa ringkasan"}`;

export function packageFileBase(pkg: PackageRecord): string {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${pkg.code}_${clean(pkg.station)}_${clean(pkg.category)}`.slice(0, 90);
}

export function buildPackagePdf(pkg: PackageRecord, items: FollowupItem[], contacts: Contacts = new Map()): Buffer {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape", compress: true });
  const W = 297;
  const M = 12;
  const logo = loadLogo();
  const rows = sortForDoc(items);
  const high = rows.filter((i) => i.priority === "Tinggi").length;
  const sent = sentOn(pkg.createdAt);

  if (logo) doc.addImage(logo, "PNG", M, M, 27, 14.6);
  const tx = M + 33;
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  doc.text("LAPORAN TINDAK LANJUT FEEDBACK PENUMPANG", tx, M + 3, { baseline: "top" });
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...INK);
  doc.text(t(`Cabang ${pkg.station}`), tx, M + 8, { baseline: "top" });
  doc.setFont("helvetica", "normal").setFontSize(10.5).setTextColor(...INK2);
  doc.text(t(pkg.category), tx, M + 16, { baseline: "top" });

  doc.setFontSize(8.5).setTextColor(...MUTED);
  const meta = [
    `Kode paket: ${pkg.code}`,
    `Survei tanggal ${formatDate(pkg.from, true)} sampai ${formatDate(pkg.to, true)}`,
    `Data dibuat pada ${formatDate(sent, true)}`,
    `${rows.length} case, ${high} prioritas tinggi, ${rows.filter((i) => isClosedStatus(i.status)).length} selesai`,
  ];
  meta.forEach((line, k) => doc.text(t(line), W - M, M + 3 + k * 4.6, { align: "right", baseline: "top" }));

  doc.setDrawColor(...LINE).setLineWidth(0.3).line(M, M + 24, W - M, M + 24);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...INK2);
  const note = "Status dan tindakan di bawah adalah data terakhir per case saat laporan ini dibuat. Status yang dipakai: Dalam proses, Selesai, Tidak perlu tindak lanjut. Bukti tindakan (evidence) disimpan oleh pusat.";
  doc.text(doc.splitTextToSize(t(note), W - M * 2) as string[], M, M + 27.5, { baseline: "top" });

  autoTable(doc, {
    startY: M + 38,
    margin: { left: M, right: M, top: 16, bottom: 14 },
    theme: "plain",
    rowPageBreak: "avoid", // nama dan No. HP satu penumpang tidak terbelah antar halaman
    styles: { font: "helvetica", fontSize: 7.8, textColor: INK, cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 }, lineColor: LINE, valign: "top", minCellHeight: 13 },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.8, minCellHeight: 7 },
    bodyStyles: { lineWidth: { bottom: 0.2 } },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 22, font: "courier" },
      2: { cellWidth: 17 },
      3: { cellWidth: 15 },
      4: { cellWidth: 33 },
      5: { cellWidth: 28 },
      6: { cellWidth: 44 },
      7: { cellWidth: 28 },
      8: { cellWidth: 18 },
      9: { cellWidth: 22, fillColor: SUNKEN },
      10: { cellWidth: 39, fillColor: SUNKEN },
    },
    head: [["No", "ID Case", "Tgl survei", "Prioritas", "Penumpang (nama, HP, email)", "Maskapai / Airline, Flight Number", "Ringkasan feedback", "Butir skor 3 atau kurang", "Batas", "Status", "Tindakan"]],
    body: rows.map((i, k) => [
      String(k + 1),
      i.id,
      formatDate(i.date),
      i.priority,
      t(contactText(contacts.get(i.id))),
      t(clip(i.airline || "-", 60) + "\n" + clip(i.flight || "-", 60)),
      t(rowFeedback(pkg, i)),
      t(clip(i.lowItems === "Tidak ada" ? "-" : i.lowItems, 170)),
      formatDate(packageDue(i, pkg.createdAt)),
      i.status === "Dalam pemantauan" ? "Belum ada balasan" : i.status,
      t(clip([i.action, i.pic ? `PIC: ${i.pic}` : "", i.done ? `Selesai ${formatDate(i.done)}` : ""].filter(Boolean).join(" · "), 220)),
    ]),
    didParseCell: (d) => {
      if (d.section === "body" && d.column.index === 3 && d.cell.raw === "Tinggi") d.cell.styles.textColor = [180, 35, 24];
      if (d.section === "body" && d.column.index === 3 && d.cell.raw === "Tinggi") d.cell.styles.fontStyle = "bold";
    },
    didDrawPage: () => {
      const p = doc.getCurrentPageInfo().pageNumber;
      doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...MUTED);
      doc.text(t(`${pkg.code} · Cabang ${pkg.station} · ${pkg.category}`), M, 210 - 8, { baseline: "top" });
      doc.text(`Halaman ${p}`, W - M, 210 - 8, { align: "right", baseline: "top" });
      if (p > 1) {
        doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...INK);
        doc.text(t(`Laporan tindak lanjut · Cabang ${pkg.station} · ${pkg.category}`), M, M, { baseline: "top" });
      }
    },
  });
  return Buffer.from(doc.output("arraybuffer"));
}

/* ---------- Excel template (berlogo) ---------- */

const FONT = "Arial";
const HEAD_FILL = "FF15191D";
const INPUT_FILL = "FFFDF1D8";
const BRAND = "FF0D7A4D";
const STATUS_OPTIONS = ["Dalam proses", "Selesai", "Tidak perlu tindak lanjut"];

export function logoBuffer(): Buffer | null {
  try {
    return readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "logo-gapura.png"));
  } catch {
    return null;
  }
}

export async function buildPackageExcel(pkg: PackageRecord, items: FollowupItem[], contacts: Contacts = new Map()): Promise<Buffer> {
  const rows = sortForDoc(items);
  const wb = new ExcelJS.Workbook();
  wb.creator = "AIRLINE CSS SURVEY DASHBOARD";
  wb.created = new Date(pkg.createdAt);
  const ws = wb.addWorksheet("Tindak Lanjut", { views: [{ state: "frozen", ySplit: 5, xSplit: 1 }], properties: { tabColor: { argb: BRAND } } });

  const widths = [16, 13, 11, 24, 18, 26, 62, 38, 22, 24, 26, 14, 24, 52, 15, 22];
  ws.columns = widths.map((width) => ({ width }));
  const font = (extra: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: FONT, size: 10, ...extra });

  const logo = logoBuffer();
  if (logo) {
    const id = wb.addImage({ buffer: logo as unknown as ExcelJS.Buffer, extension: "png" });
    // Rasio logo 1052:569. Tinggi tiga baris atas (3 x 22 pt) menjadi acuan.
    ws.addImage(id, { tl: { col: 0.15, row: 0.15 }, ext: { width: 118, height: 64 } });
  }
  [1, 2, 3].forEach((r) => (ws.getRow(r).height = 22));

  ws.mergeCells("C1:H1");
  ws.getCell("C1").value = "LAPORAN TINDAK LANJUT FEEDBACK PENUMPANG";
  ws.getCell("C1").font = font({ size: 8.5, bold: true, color: { argb: "FF646A71" } });
  ws.getCell("C1").alignment = { vertical: "middle" };
  ws.mergeCells("C2:H2");
  ws.getCell("C2").value = `Cabang ${pkg.station} · ${pkg.category}`;
  ws.getCell("C2").font = font({ size: 16, bold: true });
  ws.getCell("C2").alignment = { vertical: "middle" };
  ws.mergeCells("C3:H3");
  ws.getCell("C3").value = `Kode paket: ${pkg.code}   ·   Survei ${formatDate(pkg.from)} sampai ${formatDate(pkg.to)}   ·   Data dibuat pada ${formatDate(sentOn(pkg.createdAt))}   ·   ${rows.length} case`;
  ws.getCell("C3").font = font({ color: { argb: "FF3D434A" } });
  ws.getCell("C3").alignment = { vertical: "middle" };

  // Baris 4 sengaja kosong sebagai spasi; judul tabel di baris 5. Petunjuk lengkap ada di sheet "Petunjuk".
  ws.getRow(4).height = 8;

  const head = ["ID Case", "Tanggal Survei", "Prioritas", "Nama Penumpang", "No. HP", "Email", "Ringkasan Feedback", "Butir Skor ≤ 3", "Maskapai / Airline", "Flight Number", "Rute", "Batas Tindak Lanjut", "Status", "Tindakan Tindak Lanjut", "Tanggal Selesai", "PIC Cabang"];
  const col = (name: string) => head.indexOf(name);
  const INPUT_FROM = col("Status");
  const WRAP = [col("Ringkasan Feedback"), col("Butir Skor ≤ 3"), col("Maskapai / Airline"), col("Flight Number"), col("Tindakan Tindak Lanjut")];
  const HEAD_ROW = 5;
  const hr = ws.getRow(HEAD_ROW);
  head.forEach((h, c) => {
    const cell = hr.getCell(c + 1);
    cell.value = h;
    cell.font = font({ bold: true, color: { argb: "FFFFFFFF" } });
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c >= INPUT_FROM ? BRAND : HEAD_FILL } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  hr.height = 30;

  rows.forEach((i, k) => {
    const r = ws.getRow(HEAD_ROW + 1 + k);
    const values: string[] = [
      i.id,
      i.date,
      i.priority,
      contacts.get(i.id)?.name ?? "",
      contacts.get(i.id)?.phone ?? "",
      contacts.get(i.id)?.email ?? "",
      rowFeedback(pkg, i),
      i.lowItems === "Tidak ada" ? "" : clip(i.lowItems, 300),
      i.airline,
      i.flight,
      i.route,
      packageDue(i, pkg.createdAt),
      "",
      "",
      "",
      "",
    ];
    values.forEach((v, c) => {
      const cell = r.getCell(c + 1);
      // Teks selalu ditulis sebagai teks biasa; sel tidak pernah berisi rumus.
      cell.value = v;
      cell.font = font(c === 0 ? { name: "Consolas", size: 10 } : c === 2 && i.priority === "Tinggi" ? { bold: true, color: { argb: "FFB42318" } } : {});
      cell.alignment = { vertical: "top", wrapText: WRAP.includes(c) };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E0D8" } } };
      if (c >= INPUT_FROM) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
    });
    // Kolom tanggal selesai berformat tanggal agar Excel tidak mengubah ketikan cabang menjadi serial.
    r.getCell(col("Tanggal Selesai") + 1).numFmt = "dd mmm yyyy";
    r.getCell(col("Status") + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${STATUS_OPTIONS.join(",")}"`], showErrorMessage: true, errorTitle: "Status", error: "Pilih salah satu status dari daftar." };
    r.height = 42;
  });
  ws.autoFilter = { from: { row: HEAD_ROW, column: 1 }, to: { row: HEAD_ROW + Math.max(rows.length, 1), column: head.length } };

  const info = wb.addWorksheet("Petunjuk");
  info.columns = [{ width: 110 }];
  [
    `Kode paket: ${pkg.code}`,
    "",
    "Buka sheet \"Tindak Lanjut\". Setiap baris adalah satu case feedback penumpang. Isi kolom berwarna kuning.",
    ...REPLY_GUIDE.map((l, k) => `${k + 1}. ${l}`),
    "Kirim kembali file ini ke pusat. Satu kali unggah memperbarui semua case di paket ini.",
  ].forEach((line, k) => {
    const c = info.getCell(k + 1, 1);
    c.value = line;
    c.font = font(k === 0 ? { bold: true, size: 12 } : {});
    c.alignment = { wrapText: true };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- Word (form balasan cabang) ---------- */

const xmlEsc = (v: string) =>
  v
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

export const run = (text: string, o: { b?: boolean; size?: number; color?: string } = {}) =>
  `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}<w:sz w:val="${o.size ?? 18}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
export const para = (inner: string, after = 0) => `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}"/></w:pPr>${inner}</w:p>`;

const WORD_COLS: [string, number, boolean][] = [
  ["No", 500, false],
  ["ID Case", 1300, false],
  ["Tgl Survei", 900, false],
  ["Prioritas", 900, false],
  ["Penumpang (nama, HP, email)", 2000, false],
  ["Maskapai / Airline, Flight Number", 1500, false],
  ["Ringkasan Feedback", 2400, false],
  ["Batas", 1000, false],
  ["Status", 1300, true],
  ["Tindakan", 1800, true],
  ["Tanggal Selesai", 1100, true],
  ["Evidence (nama berkas)", 1004, true],
];

export function wCell(text: string, w: number, o: { head?: boolean; input?: boolean; b?: boolean; color?: string } = {}) {
  const fill = o.head ? "15191D" : o.input ? "FDF1D8" : null;
  const lines = text.split("\n");
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ""}</w:tcPr>` +
    lines.map((l) => para(run(l, { size: 16, b: o.head || o.b, color: o.head ? "FFFFFF" : o.color }))).join("") +
    "</w:tc>"
  );
}

export function logoParagraph(logo: Buffer | null): string {
  return logo
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="972000" cy="525600"/><wp:docPr id="1" name="Logo Gapura"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="972000" cy="525600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
    : "";
}

export async function buildPackageWord(pkg: PackageRecord, items: FollowupItem[], contacts: Contacts = new Map()): Promise<Buffer> {
  const rows = sortForDoc(items);
  const logo = logoBuffer();
  const high = rows.filter((i) => i.priority === "Tinggi").length;

  const logoXml = logoParagraph(logo);

  const header =
    logoXml +
    para(run("LAPORAN TINDAK LANJUT FEEDBACK PENUMPANG", { size: 16, color: "646A71" })) +
    para(run(`Cabang ${pkg.station} · ${pkg.category}`, { size: 32, b: true })) +
    para(
      run(
        `Kode paket: ${pkg.code}   ·   Survei ${formatDate(pkg.from)} sampai ${formatDate(pkg.to)}   ·   Data dibuat pada ${formatDate(sentOn(pkg.createdAt))}   ·   ${rows.length} case, ${high} prioritas tinggi`,
        { size: 18, color: "3D434A" },
      ),
      120,
    );

  const guide =
    para(run("Cara memberi balasan", { b: true, size: 18 })) +
    REPLY_GUIDE.map((l, k) => para(run(`${k + 1}. ${l}`, { size: 17, color: "3D434A" }))).join("") +
    para("", 120);

  const tbl =
    `<w:tbl><w:tblPr><w:tblW w:w="15704" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>` +
    ["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="D6D3CA"/>`).join("") +
    `</w:tblBorders><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${WORD_COLS.map(([, w]) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>` +
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>${WORD_COLS.map(([h, w]) => wCell(h, w, { head: true })).join("")}</w:tr>` +
    rows
      .map((i, k) => {
        const feedback = rowFeedback(pkg, i);
        const low = i.lowItems === "Tidak ada" ? "" : `\nButir skor 3 atau kurang: ${clip(i.lowItems, 200)}`;
        const cells = [
          String(k + 1),
          i.id,
          formatDate(i.date),
          i.priority,
          contactText(contacts.get(i.id)),
          `${i.airline || "-"}\n${i.flight || "-"}`,
          feedback + low,
          formatDate(packageDue(i, pkg.createdAt)),
          "",
          "",
          "",
          "",
        ];
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.map((v, c) => wCell(v, WORD_COLS[c][1], { input: WORD_COLS[c][2], b: c === 3 && i.priority === "Tinggi", color: c === 3 && i.priority === "Tinggi" ? "B42318" : undefined })).join("")}</w:tr>`;
      })
      .join("") +
    "</w:tbl>";

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<w:body>${header}${guide}${tbl}${para("")}` +
    `<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="283" w:footer="283" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  return zipDocx(document, logo);
}

/** Bungkus document.xml (dan logo bila ada) menjadi berkas .docx. */
export async function zipDocx(document: string, logo: Buffer | null): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${logo ? `<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>` : ""}</Relationships>`,
  );
  if (logo) zip.file("word/media/logo.png", logo);
  zip.file("word/document.xml", document);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

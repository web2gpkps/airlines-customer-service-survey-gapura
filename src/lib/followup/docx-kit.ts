/**
 * Perangkat bersama untuk membuat dokumen Word (.docx) tanpa pustaka tambahan: potongan XML dasar,
 * logo, dan pembungkus ZIP. Dipakai dokumen laporan per case.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";

export const clip = (s: string, n: number) => {
  const x = s.replace(/\s+/g, " ").trim();
  return x.length <= n ? x : `${x.slice(0, n - 1).trimEnd()}…`;
};


/** Petunjuk memberi balasan (status dan evidence), dipakai di Excel dan Word. */
export const REPLY_GUIDE = [
  "Status: pilih Dalam proses bila masih ditangani, Selesai bila sudah tuntas, atau Tidak perlu tindak lanjut bila tidak ada yang perlu dilakukan.",
  "Tindakan: tulis singkat apa yang sudah dilakukan untuk case tersebut.",
  "Evidence: kirim foto, dokumen, atau tangkapan layar bukti tindakan bersama file ini ke pusat, dan sebutkan ID Case pada nama berkas atau pesan.",
  "Baris yang dikosongkan tidak diubah. Jangan mengubah ID Case dan jangan menambah atau menghapus baris.",
];


export function logoBuffer(): Buffer | null {
  try {
    return readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "logo-gapura.png"));
  } catch {
    return null;
  }
}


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


export function logoParagraph(logo: Buffer | null): string {
  return logo
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="972000" cy="525600"/><wp:docPr id="1" name="Logo Gapura"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="972000" cy="525600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
    : "";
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

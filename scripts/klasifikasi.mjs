// Klasifikasi offline (tanpa jaringan).
//   node --experimental-strip-types scripts/klasifikasi.mjs --teks "Sangat kotor"
//   node --experimental-strip-types scripts/klasifikasi.mjs masukan.json > hasil.json
// masukan.json: [{ "id": "...", "nps": 9, "lowCount": 0, "issueYes": false, "improve": "...", "suggestion": "..." }]
import { readFileSync } from "node:fs";
import { tentukanKategori } from "../src/lib/followup/baca-teks.ts";

const [a, b] = process.argv.slice(2);
if (!a) {
  console.error('Pakai: klasifikasi.mjs --teks "komentar"  atau  klasifikasi.mjs masukan.json');
  process.exit(1);
}
const rows = a === "--teks" ? [{ suggestion: b ?? "" }] : JSON.parse(readFileSync(a, "utf8").replace(/^﻿/, ""));
const hasil = rows.map((r) => ({
  id: r.id,
  ...tentukanKategori({ ...r, nps: r.nps ?? null, lowCount: r.lowCount ?? 0 }),
}));
console.log(JSON.stringify(hasil, null, 2));

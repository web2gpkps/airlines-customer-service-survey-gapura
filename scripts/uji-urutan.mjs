// Uji urutan "Terbaru". Jalankan: node --experimental-strip-types --no-warnings --import ./scripts/ts-resolve.mjs scripts/uji-urutan.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

// Alias "@/" milik Next tidak dikenal Node; petakan ke src/ khusus untuk uji ini.
const src = new URL("../src/", import.meta.url).href;
register(`data:text/javascript,export const resolve = (s, c, next) => next(s.startsWith("@/") ? "${src}" + s.slice(2) + ".ts" : s, c);`);
const { byNewest } = await import("../src/components/followup/shared.ts");

const it = (id, date, row) => ({ id, date, row });
const data = [it("AIR-z", "2026-12-01", 2), it("AIR-a", "2026-12-20", 3), it("AIR-k", "", 9), it("AIR-b", "2026-12-20", 7), it("AIR-c", "2026-11-30", 8)];
const harus = ["AIR-b", "AIR-a", "AIR-z", "AIR-c", "AIR-k"];
assert.deepEqual([...data].sort(byNewest).map((i) => i.id), harus);
assert.deepEqual([...data].reverse().sort(byNewest).map((i) => i.id), harus);
console.log("uji urutan lulus");

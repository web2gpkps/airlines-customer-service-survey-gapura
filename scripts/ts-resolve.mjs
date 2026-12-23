// Supaya Node bisa memuat modul src/ yang mengimpor tanpa akhiran ".ts". Dipakai: --import ./scripts/ts-resolve.mjs
import { register } from "node:module";

const hook = `
export async function resolve(spec, context, next) {
  try {
    return await next(spec, context);
  } catch (err) {
    if (spec.startsWith(".")) return next(spec + ".ts", context);
    throw err;
  }
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);

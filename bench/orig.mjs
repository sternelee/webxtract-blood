import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { extract } from "../../webxtract/packages/dom-extractor/dist/index.js";

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error("usage: node bench/orig.mjs ITER FORMATS [URL] FILE...");
  process.exit(2);
}
const iters = Number.parseInt(args[0], 10);
const formats = args[1].split(",").filter(Boolean);
const url = args.length > 2 && args[2].startsWith("http") ? args[2] : "https://example.org/post/";
const fileStart = args.length > 2 && args[2].startsWith("http") ? 3 : 2;
const files = args.slice(fileStart);
if (!Number.isFinite(iters) || iters < 1 || files.length === 0) {
  console.error("usage: node bench/orig.mjs ITER FORMATS [URL] FILE...");
  process.exit(2);
}
const docs = files.map((f) => readFileSync(f, "utf8"));
const opts = { formats, url };

for (let warm = 0; warm < 5; warm++) {
  for (const html of docs) await extract(html, opts);
}

let checksum = 0;
const t0 = performance.now();
for (let i = 0; i < iters; i++) {
  for (const html of docs) {
    const r = await extract(html, opts);
    checksum += r.wordCount + (r.bodyBlockIds?.length ?? 0);
  }
}
const elapsedMs = performance.now() - t0;
const runs = iters * docs.length;
const perPageUs = (elapsedMs * 1000) / runs;
const pagesPerSec = runs / (elapsedMs / 1000);
console.log(
  `bench files=${docs.length} iterations=${iters} total_ms=${elapsedMs.toFixed(2)} per_page_us=${perPageUs.toFixed(2)} pages_per_sec=${Math.round(pagesPerSec)} checksum=${checksum}`,
);

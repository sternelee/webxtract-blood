// Browser/edge adapter: same row contract as ./batch, sequential (no worker_threads).
import { extract } from "./browser.js";

export async function extractMany(pages, { workers = 4, formats, frontmatter, mode } = {}) {
  if (!Array.isArray(pages) || !Number.isInteger(workers) || workers < 1 || workers > 32) {
    throw TypeError("Expected pages and 1 to 32 workers");
  }
  const out = [];
  for (const page of pages) {
    try {
      out.push({ result: await extract(page?.html, { url: page?.url, formats, frontmatter, mode }) });
    } catch (error) {
      out.push({ error: error && error.message ? error.message : String(error) });
    }
  }
  return out;
}

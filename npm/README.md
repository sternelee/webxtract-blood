# webxtract-blood

Pure-Blood HTML article extraction compiled to a single zero-import WebAssembly module. The JavaScript API is compatible with [`webxtract`](https://www.npmjs.com/package/webxtract): article metadata, plain text, Markdown, cleaned HTML, YAML frontmatter and batch extraction.

No native dependencies, no C/FFI glue, no runtime node modules. One `.wasm` artifact (≈605 KB raw / ≈231 KB gzip) runs in Node, Bun, Deno, Cloudflare Workers and browsers.

## Install

```sh
npm install webxtract-blood
```

Node ESM:

```js
import { extract, extractMany, ExtractError, modelVersion } from "webxtract-blood";

const result = await extract(html, {
  formats: ["text", "markdown", "html"],
  url: "https://example.org/blog/batched-writes",
  frontmatter: false,
});
console.log(result.title, result.authors, result.publishedAt);
```

Browser/bundler: package exports include a `browser` condition that loads `dist/webxtract.wasm` with `fetch`; Node uses `node:fs`. Both use the same API.

Batch:

```js
const batch = await extractMany([html1, html2], { formats: ["markdown"] });
for (const item of batch.results) {
  if (item.status === "ok") console.log(item.result.markdown);
  else console.warn(item.error.code, item.error.message);
}
```

`webxtract-blood/batch` exposes the ETL adapter (Node worker threads; sequential in browser builds), taking `[{ html, url? }]` rows and returning `[{ result } | { error }]`:

```js
import { extractMany as parallel } from "webxtract-blood/batch";
const rows = await parallel([{ html, url }], { workers: 4, formats: ["markdown"] });
if (rows[0].result) console.log(rows[0].result.markdown);
else console.error(rows[0].error);
```

## Options

| Option | Default | Meaning |
|---|---|---|
| `formats` | `["text"]` | Nonempty subset of `"text"`, `"markdown"`, `"html"`. Requesting Markdown or HTML enables rich extraction. |
| `frontmatter` | `false` | Prepend single-line YAML metadata to requested Markdown only. Must be boolean if present. |
| `url` | `null` | Source page URL for relative links/images, domain, favicon and frontmatter `source`. |

`mode` is rejected with `TypeError("Use formats instead of mode")`, matching webxtract.

## Results

With the default `formats: ["text"]` you get the core article fields and nothing rich:

```ts
{
  modelVersion: "webxtract-blood-0.1.0",
  isArticle, isArticleConfidence,
  title, titleConfidence,
  authors, authorConfidences, bylineConfidence, authorPresence,
  publishedAt, publishedAtRaw, publishedAtConfidence,
  bodyText, bodyConfidence, bodyBlockIds
}
```

With `markdown` / `html` requested, rich fields are added:

- `markdown`, `html` (only keys for requested formats; empty string when no body)
- `author`, `published`, `site`, `domain`, `description`, `language`, `favicon`, `image`
- `wordCount`, `parseTime`, `extractorType`
- `schemaOrgData`, `metaTags` (values may be untrusted page data)
- `images`, `embeds`, `charts` (currently empty), `equations`, `codeBlocks`, `footnotes`

`extractMany` returns `{ modelVersion, results }`; each ok result omits `modelVersion`, and failed items carry `{ status: "error", error: { code, message } }`. Invalid options wrap into an `internalError` batch item; single `extract` rejects with `TypeError`.

Input validation errors use `ExtractError` with codes:

- `invalidInput` — `html must be a string`
- `emptyInput` — `html is empty`
- `parseError` — `HTML has no usable DOM elements`
- `inputTooLarge` — `HTML exceeds 10 MB`

## TypeScript

Types are included (`dist/index.d.ts`), including format-aware overloads:

```ts
const page = await extract(html, { formats: ["text", "markdown"] as const });
// page.markdown is string; page.html is absent
```

## Build from source

The artifact is built from the Blood parent package (`../`):

```sh
# requires Blood on PATH (or BLOOD=/path/to/blood) and wasm-ld
# macOS: brew install llvm lld
BLOOD_WASM_LD=/path/to/wasm-ld npm run build
npm test
```

`build.mjs` compiles `webxtract.wasm_root` for `wasm32-unknown-unknown` with `--emit cdylib --opt z`, verifies that the compiled `modelVersion` matches `package.json`, and refreshes `schema.json`/`LICENSE`. If Blood or `wasm-ld` is unavailable (for example on a clean publish machine), `prepack` reuses the checked-in prebuilt `dist/webxtract.wasm` instead of failing; set `BLOOD` / `BLOOD_WASM_LD` to rebuild.

## Notes

- Calls share one WebAssembly instance per JS module instance; `wx_extract` is synchronous once loaded, while the public API is async for parity with webxtract.
- The Blood implementation uses deterministic readability-style scoring (no ML weights from the original package).
- Cleaned HTML and Markdown are untrusted page content; sanitize before rendering.
- `schema.json` describes the full rich result shape.

MIT licensed. Original webxtract is MIT licensed, Copyright (c) 2026 Tae Kim.

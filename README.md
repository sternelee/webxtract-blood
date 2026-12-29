# webxtract (Blood)

A pure-Blood reimplementation of [webxtract](../webxtract): extract article metadata, plain text, Markdown and cleaned HTML from raw HTML, with a native CLI and benchmark mode. No Python, no JavaScript runtime, no C/FFI and no external package dependencies — only the Blood standard library.

## Why it is faster

- One-pass tolerant HTML tree builder with early pruning of scripts, styles, SVG, navigation and footer boilerplate.
- Whitespace-only text nodes are folded into a `trail_space` flag instead of allocated.
- Text-only mode uses a lean renderer that skips Markdown/HTML construction and rich-field collection.
- Body scoring uses a compact post-order pass and a single-pass class/id keyword classifier.
- Compiled to a native binary; the release build extracts the benchmark corpus in 36–54 µs/page versus 249–535 µs/page for the original Node bundle (see [Benchmarks](#benchmarks)).

## Layout

| File | Purpose |
| --- | --- |
| `html.blood` | HTML tokenizer/tree builder, entities, implicit close rules, subtree pruning |
| `meta.blood` | title, authors, dates (ISO / month names / Ukrainian, Russian, Chinese, etc.), site, description, language, JSON-LD, meta tags, URL resolution |
| `render.blood` | body scoring, block extraction, text / Markdown / HTML rendering, images, embeds, code, equations |
| `frontmatter.blood` | YAML frontmatter emitter with safe one-line quoting |
| `extract.blood` | `ExtractOptions`, `ExtractionResult`, `extract_html`, `extract_many` |
| `jsonout.blood` | compact JSON serialization of results |
| `main.blood` | CLI, stdin/file input, batch JSON-lines, `bench` subcommand |
| `wasm.blood` | WebAssembly ABI exports (`wx_extract`, `wx_abi_version`, `wx_root`) for the npm package |
| `npm/` | Publishable npm package (`webxtract-blood`): Node/browser ESM entries, TypeScript declarations, build script, JS tests |
| `site/` | Official landing page: live browser WASM demo, pipeline/API/benchmark sections, Blood Mono font (OFL) |
| `promo/` | Intro film rendered with [Bloodshot](https://github.com/anomalyco/bloodshot): MP4, poster, Blood film source, font (OFL) |
| `tests.blood`, `html_tests.blood` | 35 Blood tests covering parsing, RCDATA/entities, metadata, dates, rich output, footnotes, base URLs, UTF-8 boundaries, frontmatter, batch, validation |
| `bench/` | Node comparison harness (`orig.mjs`) and `bench.sh` |
| `fixtures/` | benchmark fixture corpus and sample article |

## Build and test

Requires a Blood toolchain (`blood` on `PATH`; here `~/.blood/bin/blood`).

```sh
blood check
blood test
blood build webxtract.main -o /tmp/webxtract
```

## Intro film

The 26 second, 1080p60 introduction film lives in [`promo/`](promo/README.md):

- [`promo/webxtract-intro.mp4`](promo/webxtract-intro.mp4) — final video
- [`promo/poster.png`](promo/poster.png) — closing title card
- [`promo/webxtract_intro.blood`](promo/webxtract_intro.blood) — Bloodshot film source

It was built with [anomalyco/bloodshot](https://github.com/anomalyco/bloodshot), Bloodshot's code-first film studio written in Blood. All visuals, typography, timing, and the procedural soundtrack are defined in Blood.

## Website

The official landing page lives in [`site/`](site/README.md). It is a static, offline-capable page with a live browser-side WebAssembly demo using the same `webxtract.wasm` as the npm package, and bundles [Blood Mono](https://robinbraemer.github.io/blood-mono/) by Robin Braemer under the SIL Open Font License.

```sh
node site/serve.mjs          # http://127.0.0.1:4173
```

## npm package

The publishable npm package lives in [`npm/`](npm/README.md) as `webxtract-blood`:

- `extract` / `extractMany` API compatible with webxtract (format-aware fields, `ExtractError` codes, option validation)
- `webxtract-blood/batch` ETL adapter (`[{ html, url? }]` → `[{ result } | { error }]`, Node worker threads; sequential browser shim)
- Node and browser entries sharing one zero-import `webxtract.wasm` (618 KB raw / 234 KB gzip)
- TypeScript declarations (`dist/index.d.ts`, `dist/batch.d.ts`) and `schema.json`

```sh
cd npm
npm run build     # requires blood (or BLOOD=/path) and wasm-ld (or BLOOD_WASM_LD=/path)
npm test
npm pack          # webxtract-blood-0.1.1.tgz (~243 KB)
```

The build compiles `webxtract.wasm_root` for `wasm32-unknown-unknown` with `--emit cdylib --opt z`, refreshes `schema.json`/`LICENSE`, and verifies `modelVersion` matches package name + version (`webxtract-blood-0.1.1`).

## CLI

```sh
# Plain text (default)
/tmp/webxtract fixtures/article.html --url https://example.org/post/

# Markdown with YAML frontmatter
/tmp/webxtract fixtures/article.html --format markdown --frontmatter --url https://example.org/post/

# Full JSON result
/tmp/webxtract fixtures/article.html --json --url https://example.org/post/

# Multiple formats in one pass
/tmp/webxtract fixtures/pages/long-news.html --formats text,markdown,html --url https://example.org/post/

# Read HTML from stdin
cat page.html | /tmp/webxtract --format markdown --url https://example.org/post/

# Batch JSON lines (one JSON document per file)
/tmp/webxtract fixtures/pages/*.html --json --url https://example.org/post/
```

Options:

| Option | Meaning |
| --- | --- |
| `--url URL` | source URL for relative-link resolution, domain, favicon and frontmatter `source` |
| `--format F` / `--formats LIST` | `text`, `markdown`, `html` (comma-separated or repeated); default `text` |
| `--frontmatter` | prepend YAML frontmatter to Markdown output only |
| `--json` | emit the full JSON extraction result |
| `--version`, `--help` | version and usage |
| `-` as file | read stdin |

With no `--format`, the CLI prints the first requested representation: Markdown if selected, else HTML, else body text. A non-article page prints no text unless Markdown or HTML was requested, matching webxtract's text-only filter; rich formats return best-effort content even when `isArticle` is false.

## Library API

```blood
let opts = ExtractOptions.new()
opts.url = .Some("https://example.org/post/")
opts.want_text = true
opts.want_markdown = true

let r = extract_html(html, opts)?     // fails { ExtractError }
assert r.is_article
let body = r.body_text ?? ""
let md = r.markdown ?? ""

// Batch in document order
let rows = extract_many([html1, html2], opts)?
```

`ExtractError` variants: `EmptyInput`, `TooLarge` (>10 MiB), `NotHtml`, `BadOption { message }`.

### Result fields

The JSON output (and `ExtractionResult`) contains:

- Classification: `modelVersion`, `isArticle`, `isArticleConfidence`, `extractorType`
- Article: `title`, `titleConfidence`, `publishedAt`, `publishedAtRaw`, `publishedAtConfidence`, `authors`, `authorConfidences`, `authorPresence`, `bylineConfidence`, `published`, `author`
- Body: `bodyText`, `bodyBlockIds`, `bodyConfidence`, `wordCount`, `markdown`, `html`
- Page: `description`, `domain`, `favicon`, `language`, `site`, `image`, `schemaOrgData`, `metaTags`
- Rich: `images` (`{src, alt}`), `embeds` (`{src}`), `charts`, `equations` (`{latex, display}`), `codeBlocks` (`{language, code}`), `footnotes`
- `parseTime` (milliseconds)

Fields controlled by formats (`bodyText`, `markdown`, `html`) are present only when the corresponding format is requested. See [schema.json](schema.json).

## Frontmatter

`--frontmatter` only changes Markdown output and never enables Markdown/rich extraction by itself. Known keys are emitted in order, each on one line as a JSON-quoted YAML scalar, escaping control characters and Unicode line separators:

```
---
title: "..."
author: "..."
site: "..."
published: "YYYY-MM-DD"
source: "https://example.org/..."
domain: "example.org"
language: "en"
word_count: 49
---

<markdown>
```

Empty fields are omitted; invalid or credential-bearing URLs are never emitted as `source`.

## Benchmarks

Reproduce on this machine:

```sh
# default: text,markdown,html; 50 iterations
sh bench/bench.sh
# choose formats / iterations
FORMATS=text sh bench/bench.sh 300
```

Measured on macOS arm64, release Blood build vs original Node bundle (`packages/dom-extractor/dist/index.js`), warmup 5 iterations, same 9-page / 35,692-byte corpus (`fixtures/pages/*.html` + `fixtures/site-index.html`), URL `https://example.org/post/`:

| Formats | Original Node | Blood | Speedup |
| --- | ---: | ---: | ---: |
| `text` | 248.4 µs/page (4,027 pages/s) | **40 µs/page** (24,457 pages/s) | **~6.2×** |
| `markdown` | 471.5 µs/page (2,121 pages/s) | **59 µs/page** (16,929 pages/s) | **~8.0×** |
| `text,markdown,html` | 525.5 µs/page (1,903 pages/s) | **60 µs/page** (16,629 pages/s) | **~8.8×** |

Timer includes parsing, extraction and requested format rendering inside a warm process; file reads and measurement are outside the timer for both implementations.

## Scope notes

This is a clean-room Blood implementation of the extraction behavior and result shape. The ML model weights from the original package are not shipped; body selection uses a deterministic readability-style scorer. Rich output supports Markdown/HTML conversion, tables, lists, blockquotes, code fences, images/srcset/picture, common embeds (YouTube normalization), MathML `alttext` equations, footnote references/sections, `<base href>` resolution, and JSON-LD graph/multi-script date selection with JSON validation. `charts` remains a reserved empty array.

## License

MIT (see [LICENSE](LICENSE)). Original webxtract is MIT licensed, Copyright (c) 2026 Tae Kim.

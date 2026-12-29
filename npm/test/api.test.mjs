import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { extract, extractMany, ExtractError, modelVersion } from "../dist/index.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const articleHtml = readFileSync(new URL("../../fixtures/article.html", import.meta.url), "utf8");
const articleUrl = "https://example.org/post/";

test("modelVersion matches package name and version", () => {
  assert.equal(modelVersion, `${pkg.name}-${pkg.version}`);
});

test("wasm module is zero-import, ABI-complete and reasonably small", () => {
  const bytes = readFileSync(new URL("../dist/webxtract.wasm", import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  const exports = WebAssembly.Module.exports(mod).map((entry) => entry.name);
  for (const name of ["memory", "blood_alloc", "blood_free", "wx_extract", "wx_abi_version"]) {
    assert.ok(exports.includes(name), `missing export ${name}`);
  }
  assert.ok(gzipSync(bytes, { level: 9 }).length < 350_000, "wasm gzip size budget");
});

test("text-only default matches webxtract shape and extracts fixture metadata", async () => {
  const result = await extract(articleHtml, { url: articleUrl });
  assert.equal(result.modelVersion, modelVersion);
  assert.equal(result.isArticle, true);
  assert.equal(result.title, "Why we batched our writes");
  assert.deepEqual(result.authors, ["Tae Kim"]);
  assert.equal(result.publishedAt, "2026-05-04");
  assert.equal(result.publishedAtRaw, "2026-05-04T10:00:00Z");
  assert.match(result.bodyText, /batches of 100/);
  assert.ok(!result.bodyText.includes("Post on LinkedIn"));
  for (const key of [
    "html",
    "markdown",
    "wordCount",
    "parseTime",
    "schemaOrgData",
    "metaTags",
    "images",
    "embeds",
    "equations",
    "codeBlocks",
    "footnotes",
    "extractorType",
  ]) {
    assert.ok(!(key in result), `text-only result must not expose ${key}`);
  }
  assert.deepEqual(await extract(articleHtml, { url: articleUrl, formats: ["text"] }), result);
});

test("rich formats opt in and normalize empty author/published fields", async () => {
  const result = await extract(articleHtml, {
    url: articleUrl,
    formats: ["text", "markdown", "html"],
  });
  assert.equal(result.markdown.startsWith("---\n"), false);
  assert.match(result.markdown, /\[Tae Kim\]\(https:\/\/example\.org\/authors\/tae\)/);
  assert.match(result.html, /<p>By <a href="https:\/\/example\.org\/authors\/tae">Tae Kim<\/a><\/p>/);
  assert.equal(result.wordCount >= 40, true);
  assert.equal(result.domain, "example.org");
  assert.equal(result.favicon, "https://example.org/favicon.ico");
  assert.equal(typeof result.parseTime, "number");
  assert.ok(result.parseTime >= 0);
  assert.ok(Array.isArray(result.metaTags));
  for (const entry of result.metaTags) {
    assert.ok("name" in entry && "property" in entry && typeof entry.content === "string");
  }
  const empty = await extract("<html><head><title>X</title></head><body></body></html>", {
    formats: ["html"],
  });
  assert.equal(empty.author, "");
  assert.equal(empty.published, "");
  assert.equal(empty.html, "");
  assert.ok(!("markdown" in empty));
  assert.ok(!("bodyText" in empty));
});

test("frontmatter applies only to requested Markdown", async () => {
  const opts = { url: articleUrl, formats: ["markdown"], frontmatter: true };
  const withFm = await extract(articleHtml, opts);
  assert.ok(withFm.markdown.startsWith("---\n"));
  assert.match(withFm.markdown, /^title: "Why we batched our writes"$/m);
  assert.match(withFm.markdown, /^word_count: \d+$/m);
  const without = await extract(articleHtml, { ...opts, frontmatter: false });
  assert.ok(!without.markdown.startsWith("---\n"));
  const textOnly = await extract(articleHtml, { url: articleUrl, frontmatter: true });
  assert.ok(!("markdown" in textOnly));
});

test("input and option validation matches webxtract error classes and codes", async () => {
  for (const bad of [null, 123, {}, undefined]) {
    await assert.rejects(
      () => extract(bad),
      (error) => error instanceof ExtractError && error.code === "invalidInput" && error.message === "html must be a string",
    );
  }
  await assert.rejects(
    () => extract(""),
    (error) => error instanceof ExtractError && error.code === "emptyInput" && error.message === "html is empty",
  );
  await assert.rejects(
    () => extract("https://example.com"),
    (error) => error instanceof ExtractError && error.code === "parseError",
  );
  await assert.rejects(
    () => extract("<html>" + "a".repeat(10485760)),
    (error) => error instanceof ExtractError && error.code === "inputTooLarge",
  );
  await assert.rejects(extract("<p>x</p>", { mode: "article" }), /Use formats instead of mode/);
  for (const bad of ["false", 1, null, {}]) {
    await assert.rejects(extract("<p>x</p>", { frontmatter: bad }), /boolean/);
  }
  await assert.rejects(extract("<p>x</p>", { formats: [] }), /Expected a nonempty formats array/);
  await assert.rejects(extract("<p>x</p>", { formats: "text" }), /Expected a nonempty formats array/);
  await assert.rejects(extract("<p>x</p>", { formats: ["nope"] }), /Expected text, markdown or html/);
});

test("extractMany returns per-item statuses, strips modelVersion and wraps option errors", async () => {
  const batch = await extractMany(
    [
      articleHtml,
      null,
      "",
      "<p>x</p>",
      "<html>" + "a".repeat(10485760),
    ],
    { formats: ["text"], url: articleUrl },
  );
  assert.equal(batch.modelVersion, modelVersion);
  assert.equal(batch.results.length, 5);
  assert.equal(batch.results[0].status, "ok");
  assert.ok(!("modelVersion" in batch.results[0].result));
  assert.equal(batch.results[0].result.title, "Why we batched our writes");
  assert.deepEqual(batch.results.slice(1).map((item) => item.error?.code), [
    "invalidInput",
    "emptyInput",
    undefined,
    "inputTooLarge",
  ]);
  assert.equal(batch.results[3].status, "ok");
  const badOpts = await extractMany(["<p>x</p>"], { formats: [] });
  assert.equal(badOpts.results[0].status, "error");
  assert.equal(badOpts.results[0].error.code, "internalError");
  assert.match(badOpts.results[0].error.message, /formats/);
  assert.deepEqual(await extractMany([]), { modelVersion, results: [] });
});

test("browser entry loads wasm through fetch", async () => {
  const wasmPath = fileURLToPath(new URL("../dist/webxtract.wasm", import.meta.url));
  const originalFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async (url) => {
    fetched += 1;
    assert.equal(fileURLToPath(url), wasmPath);
    return new Response(readFileSync(wasmPath), {
      status: 200,
      headers: { "content-type": "application/wasm" },
    });
  };
  try {
    const browser = await import("../dist/browser.js");
    const result = await browser.extract("<article><h1>Browser</h1><p>First paragraph that is long enough to score well here.</p><p>Second paragraph that is also long enough to score well.</p></article>", { formats: ["markdown"] });
    assert.equal(result.title, "Browser");
    assert.match(result.markdown, /First paragraph/);
    assert.equal(fetched, 1);
    assert.equal(browser.modelVersion, modelVersion);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("deeply nested HTML does not overflow the wasm call stack", async () => {
  const html = "<div>".repeat(12000) + "<p>Deep content that is long enough for extraction.</p>" + "</div>".repeat(12000);
  const r = await extract(html, { formats: ["text", "markdown", "html"] });
  assert.equal(r.isArticle, false);
  assert.equal(typeof r.markdown, "string");
  assert.match(r.markdown, /Deep content/);
});

test("JSON-LD handles surrogate pairs and direct author/publisher strings", async () => {
  const html = `<script type="application/ld+json">{"@type":"NewsArticle","headline":"\ud83d\ude00 Launch","author":"A Writer","publisher":"Example Site"}</script><article><p>First paragraph that is long enough to score well here.</p><p>Second paragraph that is also long enough to score well.</p></article>`;
  const r = await extract(html, { formats: ["text", "markdown"] });
  assert.equal(r.title, "😀 Launch");
  assert.deepEqual(r.authors, ["A Writer"]);
  assert.equal(r.site, "Example Site");
});

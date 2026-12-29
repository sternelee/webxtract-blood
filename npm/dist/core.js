// Shared webxtract-blood core: WebAssembly ABI glue + webxtract-compatible API.
// No Node-only imports here; both Node and browser loaders use createApi().

export const MODEL_VERSION = "webxtract-blood-0.1.0";

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const FLAG_TEXT = 1;
const FLAG_MARKDOWN = 2;
const FLAG_HTML = 4;
const FLAG_FRONTMATTER = 8;

const RICH_ONLY_KEYS = [
  "description",
  "domain",
  "favicon",
  "language",
  "published",
  "author",
  "site",
  "schemaOrgData",
  "metaTags",
  "image",
  "wordCount",
  "extractorType",
  "images",
  "embeds",
  "charts",
  "equations",
  "codeBlocks",
  "footnotes",
  "html",
  "markdown",
  "parseTime",
];

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");
const clock = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

export class ExtractError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ExtractError";
    this.code = code;
  }
}

function validateOptions(options) {
  if (options != null && options.mode !== undefined) {
    throw new TypeError("Use formats instead of mode");
  }
  if (options != null && options.frontmatter !== undefined && typeof options.frontmatter !== "boolean") {
    throw new TypeError("frontmatter must be a boolean");
  }
  const formats = options == null ? undefined : options.formats;
  let list;
  if (formats === undefined) {
    list = ["text"];
  } else {
    if (!Array.isArray(formats) || formats.length === 0) {
      throw new TypeError("Expected a nonempty formats array");
    }
    for (const name of formats) {
      if (name !== "text" && name !== "markdown" && name !== "html") {
        throw new TypeError("Expected text, markdown or html");
      }
    }
    list = formats;
  }
  const wantText = list.includes("text");
  const wantMarkdown = list.includes("markdown");
  const wantHtml = list.includes("html");
  let flags = 0;
  if (wantText) flags |= FLAG_TEXT;
  if (wantMarkdown) flags |= FLAG_MARKDOWN;
  if (wantHtml) flags |= FLAG_HTML;
  if (options != null && options.frontmatter === true) flags |= FLAG_FRONTMATTER;
  const url = options != null && typeof options.url === "string" && options.url.length > 0 ? options.url : "";
  return {
    flags: flags >>> 0,
    rich: wantMarkdown || wantHtml,
    wantMarkdown,
    wantHtml,
    url,
  };
}

function alloc(ex, len) {
  if (len <= 0) return { ptr: 0, len: 0 };
  const ptr = ex.blood_alloc(len, 1) >>> 0;
  if (ptr === 0) throw new Error("webxtract-blood: WebAssembly allocation failed");
  return { ptr, len };
}

function writeBytes(ex, block, bytes) {
  if (bytes.length === 0) return;
  new Uint8Array(ex.memory.buffer, block.ptr, bytes.length).set(bytes);
}

function free(ex, block) {
  if (block != null && block.len > 0) {
    try {
      ex.blood_free(block.ptr, block.len);
    } catch {
      // Ignore cleanup failures after a trap; the instance remains usable.
    }
  }
}

function callWasm(ex, htmlBytes, urlBytes, flags) {
  const htmlBlock = alloc(ex, htmlBytes.length);
  const urlBlock = alloc(ex, urlBytes.length);
  writeBytes(ex, htmlBlock, htmlBytes);
  writeBytes(ex, urlBlock, urlBytes);
  let outBlock = alloc(ex, Math.max(4096, htmlBytes.length * 6 + 8192));
  let started = 0;
  try {
    started = clock();
    let needed = Number(
      BigInt.asUintN(
        64,
        ex.wx_extract(htmlBlock.ptr, htmlBlock.len, urlBlock.ptr, urlBlock.len, flags, outBlock.ptr, outBlock.len),
      ),
    );
    if (needed > outBlock.len) {
      free(ex, outBlock);
      outBlock = alloc(ex, needed);
      needed = Number(
        BigInt.asUintN(
          64,
          ex.wx_extract(htmlBlock.ptr, htmlBlock.len, urlBlock.ptr, urlBlock.len, flags, outBlock.ptr, outBlock.len),
        ),
      );
    }
    if (needed > outBlock.len) throw new Error("webxtract-blood: WebAssembly output buffer mismatch");
    const elapsed = Math.max(0, clock() - started);
    const payload = decoder.decode(new Uint8Array(ex.memory.buffer, outBlock.ptr, needed));
    return { payload, elapsed };
  } finally {
    free(ex, htmlBlock);
    free(ex, urlBlock);
    free(ex, outBlock);
  }
}

function parsePayload(payload) {
  if (payload.startsWith("ok:")) {
    return JSON.parse(payload.slice(3));
  }
  if (payload.startsWith("err:")) {
    const rest = payload.slice(4);
    const sep = rest.indexOf(":");
    const code = sep < 0 ? rest : rest.slice(0, sep);
    const message = sep < 0 ? "extraction failed" : rest.slice(sep + 1);
    throw new ExtractError(code, message);
  }
  throw new Error("webxtract-blood: malformed WebAssembly response");
}

function normalizeResult(result, options, elapsed) {
  result.modelVersion = MODEL_VERSION;
  if (options.rich) {
    result.parseTime = Math.max(0, Math.round(elapsed));
    if (result.author == null) result.author = "";
    if (result.published == null) result.published = "";
    if (options.wantMarkdown && result.markdown == null) result.markdown = "";
    if (options.wantHtml && result.html == null) result.html = "";
    return result;
  }
  for (const key of RICH_ONLY_KEYS) delete result[key];
  return result;
}

function extractCore(ex, html, options) {
  const parsed = validateOptions(options);
  if (typeof html !== "string") {
    throw new ExtractError("invalidInput", "html must be a string");
  }
  if (html.length === 0) {
    throw new ExtractError("emptyInput", "html is empty");
  }
  const htmlBytes = encoder.encode(html);
  if (htmlBytes.length > MAX_INPUT_BYTES) {
    throw new ExtractError("inputTooLarge", "HTML exceeds 10 MB");
  }
  const urlBytes = parsed.url.length > 0 ? encoder.encode(parsed.url) : new Uint8Array(0);
  const { payload, elapsed } = callWasm(ex, htmlBytes, urlBytes, parsed.flags);
  const result = parsePayload(payload);
  return normalizeResult(result, parsed, elapsed);
}

async function instantiate(loadBytes) {
  const bytes = await loadBytes();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const ex = instance.exports;
  for (const name of ["memory", "blood_alloc", "blood_free", "wx_extract", "wx_abi_version"]) {
    if (!(name in ex)) throw new Error(`webxtract-blood: WebAssembly export '${name}' is missing`);
  }
  if (ex.wx_abi_version() !== 1) {
    throw new Error(`webxtract-blood: unsupported WebAssembly ABI version ${ex.wx_abi_version()}`);
  }
  return ex;
}

/**
 * Build the public API around an async byte loader. The returned functions share one
 * WebAssembly instance per module instance; calls are synchronous once instantiated.
 */
export function createApi(loadBytes) {
  let wasmPromise;
  const getWasm = () => {
    if (!wasmPromise) wasmPromise = instantiate(loadBytes);
    return wasmPromise;
  };

  async function extract(html, options) {
    const ex = await getWasm();
    return extractCore(ex, html, options);
  }

  async function extractMany(htmls, options) {
    const ex = await getWasm();
    if (!Array.isArray(htmls)) throw new TypeError("htmls must be an array");
    const results = [];
    for (const html of htmls) {
      try {
        const result = extractCore(ex, html, options);
        delete result.modelVersion;
        results.push({ status: "ok", result });
      } catch (error) {
        if (error instanceof ExtractError) {
          results.push({ status: "error", error: { code: error.code, message: error.message } });
        } else if (error instanceof TypeError) {
          results.push({ status: "error", error: { code: "internalError", message: error.message } });
        } else {
          results.push({
            status: "error",
            error: { code: "internalError", message: String(error && error.message ? error.message : error) },
          });
        }
      }
    }
    return { modelVersion: MODEL_VERSION, results };
  }

  return { extract, extractMany, ExtractError, modelVersion: MODEL_VERSION };
}

// Build the publishable npm artifact:
//   1. compile the Blood package to a zero-import wasm32 cdylib
//   2. refresh the copied schema/license
//   3. verify the npm name/version matches the compiled modelVersion
//
// Rebuilding requires a Blood toolchain (BLOOD=/path or blood on PATH) and wasm-ld
// (BLOOD_WASM_LD=/path or wasm-ld on PATH). On macOS: `brew install llvm lld`.
// Publishing/packing without a toolchain reuses the checked-in prebuilt wasm.

import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = resolve(here, "dist");
const pkg = JSON.parse(readFileSync(resolve(here, "package.json"), "utf8"));
const expectedVersion = `${pkg.name}-${pkg.version}`;

const metaPath = resolve(root, "meta.blood");
if (existsSync(metaPath)) {
  const metaSource = readFileSync(metaPath, "utf8");
  if (!metaSource.includes(`MODEL_VERSION: str = "${expectedVersion}"`)) {
    throw new Error(
      `meta.blood MODEL_VERSION must be "${expectedVersion}" to match package.json (${pkg.name}@${pkg.version})`,
    );
  }
}
const coreSource = readFileSync(resolve(dist, "core.js"), "utf8");
if (!coreSource.includes(`MODEL_VERSION = "${expectedVersion}"`)) {
  throw new Error(`dist/core.js MODEL_VERSION must be "${expectedVersion}"`);
}

function findWasmLd() {
  if (process.env.BLOOD_WASM_LD) {
    return existsSync(process.env.BLOOD_WASM_LD) ? process.env.BLOOD_WASM_LD : null;
  }
  const which = spawnSync("which", ["wasm-ld"], { encoding: "utf8" });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  const candidates = [
    "/opt/homebrew/opt/lld/bin/wasm-ld",
    "/usr/local/opt/lld/bin/wasm-ld",
    "/usr/bin/wasm-ld",
    "/usr/lib/llvm/bin/wasm-ld",
  ];
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  // Homebrew versioned lld formulae: /opt/homebrew/Cellar/lld@22/<version>/bin/wasm-ld
  for (const cellar of ["/opt/homebrew/Cellar", "/usr/local/Cellar"]) {
    if (!existsSync(cellar)) continue;
    try {
      for (const entry of readdirSync(cellar)) {
        if (!entry.startsWith("lld")) continue;
        const base = join(cellar, entry);
        for (const version of readdirSync(base)) {
          const candidate = join(base, version, "bin", "wasm-ld");
          if (existsSync(candidate)) return candidate;
        }
      }
    } catch {
      // Keep looking for another toolchain.
    }
  }
  const brew = spawnSync("brew", ["--prefix", "lld"], { encoding: "utf8" });
  if (brew.status === 0) {
    const candidate = join(brew.stdout.trim(), "bin", "wasm-ld");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function findBlood() {
  if (process.env.BLOOD) {
    return existsSync(process.env.BLOOD) ? process.env.BLOOD : null;
  }
  const which = spawnSync("which", ["blood"], { encoding: "utf8" });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  const home = process.env.HOME || "";
  const candidates = [
    home && join(home, ".blood", "bin", "blood"),
    home && join(home, ".local", "blood", "blood"),
    home && join(home, ".local", "blood", "blood"),
    "/opt/homebrew/bin/blood",
    "/usr/local/bin/blood",
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

const wasmLd = findWasmLd();
const blood = findBlood();
const wasmOut = resolve(dist, "webxtract.wasm");
const schemaSrc = resolve(root, "schema.json");
const licenseSrc = resolve(root, "LICENSE");

if (blood && wasmLd) {
  mkdirSync(dist, { recursive: true });
  execFileSync(
    blood,
    [
      "build",
      "webxtract.wasm_root",
      "--target",
      "wasm32-unknown-unknown",
      "--emit",
      "cdylib",
      "--opt",
      "z",
      "-o",
      wasmOut,
    ],
    {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, BLOOD_WASM_LD: wasmLd },
    },
  );
} else if (existsSync(wasmOut) && statSync(wasmOut).size > 0) {
  console.log(
    `toolchain unavailable (${!blood ? "blood missing" : "wasm-ld missing"}); using existing prebuilt ${wasmOut}`,
  );
} else {
  throw new Error(
    "Blood toolchain not found and dist/webxtract.wasm is missing. " +
      "Install Blood and lld, or set BLOOD and BLOOD_WASM_LD to their paths, then run `npm run build`.",
  );
}

if (existsSync(schemaSrc)) copyFileSync(schemaSrc, resolve(here, "schema.json"));
if (existsSync(licenseSrc)) copyFileSync(licenseSrc, resolve(here, "LICENSE"));

const wasmBytes = readFileSync(wasmOut);
const gzipBytes = gzipSync(wasmBytes, { level: 9 }).length;
console.log(
  `${blood && wasmLd ? "built" : "using"} ${wasmOut}: ${wasmBytes.length} B raw, ${gzipBytes} B gzip -9 (${expectedVersion})`,
);

import { createApi } from "./core.js";

async function loadBytes() {
  const url = new URL("./webxtract.wasm", import.meta.url);
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`webxtract-blood: failed to load WebAssembly (${response.status} ${response.statusText})`);
    }
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    // Node can import this browser entry directly in tests/tools; browsers never see file:.
    if (url.protocol === "file:") {
      const { readFileSync } = await import("node:fs");
      return readFileSync(url);
    }
    throw error;
  }
}

const api = createApi(loadBytes);

export const extract = api.extract;
export const extractMany = api.extractMany;
export const ExtractError = api.ExtractError;
export const modelVersion = api.modelVersion;
